package payments

import (
	"bytes"
	"context"
	"errors"

	"alvaerarouter/backend/internal/wallet"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

type Event struct {
	MessageID string
	Digest    [32]byte
	Type      string
	Status    string
	OrderID   string
	PaymentID string
	Currency  string
	AmountIDR *int64
}

func (s Service) ProcessEvent(ctx context.Context, event Event) error {
	changed := false
	err := s.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		incoming := tx.Exec(`INSERT INTO payment_events
			(mode, message_id, body_digest, event_type, order_ref, payment_ref, currency, amount_idr, outcome)
			VALUES (?, ?, ?, ?, NULLIF(?, ''), NULLIF(?, ''), NULLIF(?, ''), ?, 'received')
			ON CONFLICT (mode, message_id) DO NOTHING`,
			s.Mode, event.MessageID, event.Digest[:], event.Type, event.OrderID, event.PaymentID, event.Currency, event.AmountIDR)
		if incoming.Error != nil {
			return incoming.Error
		}
		eventRow := tx.Table("payment_events").Where("mode = ? AND message_id = ?", s.Mode, event.MessageID)
		if incoming.RowsAffected == 0 {
			var stored struct{ BodyDigest []byte }
			if err := eventRow.Select("body_digest").Take(&stored).Error; err != nil {
				return err
			}
			changed = !bytes.Equal(stored.BodyDigest, event.Digest[:])
			return nil
		}

		orderID, outcome, reason, err := s.applyEvent(tx, event)
		if err != nil {
			return err
		}
		return eventRow.Updates(map[string]any{
			"topup_id": orderID, "outcome": outcome, "reason_code": reason,
		}).Error
	})
	if err == nil && changed {
		return ErrDigestChanged
	}
	return err
}

func (s Service) applyEvent(tx *gorm.DB, event Event) (*string, string, string, error) {
	target := eventTarget(event.Type)
	if target == "" {
		return nil, "ignored", "unsupported_event", nil
	}
	if !uuidPattern.MatchString(event.OrderID) || !validPaymentID(event.PaymentID) {
		return nil, "needs_review", "invalid_reference", nil
	}
	if err := lockProviderID(tx, s.Mode, event.PaymentID); err != nil {
		return nil, "", "", err
	}
	var order Topup
	err := tx.Table("topups").Where("id = ? AND mode = ?", event.OrderID, s.Mode).
		Clauses(clause.Locking{Strength: "UPDATE"}).Take(&order).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, "needs_review", "order_not_found", nil
	}
	if err != nil {
		return nil, "", "", err
	}
	if event.Currency != order.Currency || event.AmountIDR == nil || *event.AmountIDR != order.AmountIDR || event.Status != target {
		return &order.ID, "needs_review", "details_mismatch", nil
	}
	mismatch, err := conflictingProviderID(tx, order, event.PaymentID)
	if err != nil {
		return nil, "", "", err
	}
	if mismatch {
		return &order.ID, "needs_review", "provider_id_mismatch", nil
	}
	outcome, reason := transition(order.Status, target)
	if outcome != "applied" {
		return &order.ID, outcome, reason, nil
	}
	if target == Completed {
		// Lock order dan unique topup_id menjaga satu pembayaran menghasilkan satu kredit.
		if err := wallet.CreditTopup(tx, order.UserID, order.ID, order.AmountIDR); err != nil {
			return nil, "", "", err
		}
	}
	err = tx.Table("topups").Where("id = ?", order.ID).Updates(map[string]any{
		"status": target, "provider_payment_id": event.PaymentID, "updated_at": gorm.Expr("now()"),
	}).Error
	return &order.ID, "applied", "", err
}

func eventTarget(eventType string) string {
	switch eventType {
	case "payment.completed":
		return Completed
	case "payment.failed":
		return Failed
	case "payment.expired":
		return Expired
	default:
		return ""
	}
}

func transition(current, target string) (string, string) {
	switch {
	case current == Completed || current == target:
		return "ignored", "already_final"
	case current == Failed || current == Expired:
		// Belum ada bukti sandbox bahwa completion setelah status final boleh auto-credit.
		return "needs_review", "out_of_order"
	default:
		return "applied", ""
	}
}

func lockProviderID(tx *gorm.DB, mode, paymentID string) error {
	// Serialisasi binding payment ID lintas order tanpa membuat transaksi gagal
	// pada unique violation. Ini juga menyisakan catatan event yang bermasalah.
	return tx.Exec("SELECT pg_advisory_xact_lock(hashtextextended(?, 0))", "payment:"+mode+":"+paymentID).Error
}

func conflictingProviderID(tx *gorm.DB, order Topup, id string) (bool, error) {
	if order.ProviderPaymentID != nil {
		return *order.ProviderPaymentID != id, nil
	}
	var used bool
	err := tx.Raw("SELECT EXISTS (SELECT 1 FROM topups WHERE mode = ? AND provider_payment_id = ? AND id <> ?)",
		order.Mode, id, order.ID).Scan(&used).Error
	return used, err
}
