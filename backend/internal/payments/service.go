package payments

import (
	"context"
	"crypto/sha256"
	"errors"
	"regexp"
	"time"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

const (
	Disabled = "disabled"
	Stub     = "stub"
	Sandbox  = "sandbox"

	Creating  = "creating"
	Unknown   = "create_unknown"
	Pending   = "pending"
	Completed = "completed"
	Failed    = "failed"
	Expired   = "expired"
)

var (
	ErrDisabled      = errors.New("payments disabled")
	ErrModeConflict  = errors.New("database contains a different payment mode")
	ErrConflict      = errors.New("idempotency key already used with a different amount")
	ErrQuota         = errors.New("unresolved topup quota exceeded")
	ErrState         = errors.New("topup cannot be completed in its current state")
	ErrDigestChanged = errors.New("duplicate message id with a different body")
)

var uuidPattern = regexp.MustCompile(`^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`)

type Topup struct {
	ID                string    `json:"id" gorm:"type:uuid;default:gen_random_uuid()"`
	UserID            string    `json:"-"`
	Mode              string    `json:"-"`
	IdempotencyKey    string    `json:"-"`
	AmountIDR         int64     `json:"amount_idr,string" gorm:"column:amount_idr"`
	Currency          string    `json:"currency"`
	Status            string    `json:"status"`
	ProviderPaymentID *string   `json:"-"`
	CheckoutURL       *string   `json:"checkout_url"`
	CreatedAt         time.Time `json:"created_at"`
	UpdatedAt         time.Time `json:"updated_at"`
}

func (t Topup) visible(now time.Time) Topup {
	t.CreatedAt = t.CreatedAt.UTC()
	t.UpdatedAt = t.UpdatedAt.UTC()
	// Jika proses mati sebelum menyimpan hasil create, tampilkan status ambigu.
	// Kunci yang sama tetap merujuk order lama dan tidak memicu POST kedua.
	if t.Status == Creating && now.Sub(t.UpdatedAt) > 30*time.Second {
		t.Status = Unknown
	}
	if t.Status != Pending {
		t.CheckoutURL = nil
	}
	return t
}

type Checkout struct {
	PaymentID *string
	URL       *string
}

type Gateway interface {
	Create(context.Context, Topup) (Checkout, error)
}

type Service struct {
	DB         *gorm.DB
	Mode       string
	MinimumIDR int64
	MaximumIDR int64
	Gateway    Gateway
}

func (s Service) Create(ctx context.Context, owner, key string, amount int64) (Topup, bool, error) {
	if s.Gateway == nil {
		return Topup{}, false, ErrDisabled
	}
	claimCtx, cancelClaim := context.WithTimeout(ctx, 2*time.Second)
	order, created, err := s.claim(claimCtx, owner, key, amount)
	cancelClaim()
	if err != nil || !created {
		return order.visible(time.Now()), false, err
	}

	// Order sudah tercatat sebelum call eksternal. Simpan hasil walau browser putus.
	callCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), gatewayCreateTimeout)
	checkout, gatewayErr := s.Gateway.Create(callCtx, order)
	cancel()

	saveCtx, stop := context.WithTimeout(context.WithoutCancel(ctx), 4*time.Second)
	defer stop()
	saved, err := s.finishCreate(saveCtx, order.ID, checkout, gatewayErr != nil)
	return saved.visible(time.Now()), true, err
}

func (s Service) claim(ctx context.Context, owner, key string, amount int64) (Topup, bool, error) {
	var order Topup
	created := false
	err := s.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := s.ensureMode(tx); err != nil {
			return err
		}
		// Kunci akun sebelum menghitung kuota sehingga create paralel tidak melewatinya.
		var account struct{ ID string }
		if err := tx.Table("users").Select("id").Where("id = ?", owner).
			Clauses(clause.Locking{Strength: "UPDATE"}).Take(&account).Error; err != nil {
			return err
		}
		err := tx.Table("topups").Where("user_id = ? AND idempotency_key = ?", owner, key).Take(&order).Error
		if err == nil {
			if order.AmountIDR != amount {
				return ErrConflict
			}
			return nil
		}
		if !errors.Is(err, gorm.ErrRecordNotFound) {
			return err
		}
		var open int64
		if err := tx.Table("topups").Where("user_id = ? AND status IN ?", owner, []string{Creating, Unknown, Pending}).Count(&open).Error; err != nil {
			return err
		}
		if open >= 3 {
			return ErrQuota
		}
		order = Topup{
			UserID: owner, Mode: s.Mode, IdempotencyKey: key,
			AmountIDR: amount, Currency: "IDR", Status: Creating,
		}
		created = true
		return tx.Table("topups").Create(&order).Error
	})
	return order, created, err
}

func (s Service) BindMode(ctx context.Context) error {
	return s.DB.WithContext(ctx).Transaction(s.ensureMode)
}

func (s Service) ensureMode(tx *gorm.DB) error {
	var env struct{ Mode string }
	err := tx.Table("payment_environment").Take(&env).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		// Simulasi dan sandbox harus memakai database berbeda agar saldo tidak tercampur.
		if err := tx.Exec("INSERT INTO payment_environment (mode) VALUES (?) ON CONFLICT DO NOTHING", s.Mode).Error; err != nil {
			return err
		}
		err = tx.Table("payment_environment").Take(&env).Error
	}
	if err != nil {
		return err
	}
	if env.Mode != s.Mode {
		return ErrModeConflict
	}
	return nil
}

func (s Service) finishCreate(ctx context.Context, id string, checkout Checkout, ambiguous bool) (Topup, error) {
	var order Topup
	err := s.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if checkout.PaymentID != nil {
			if err := lockProviderID(tx, s.Mode, *checkout.PaymentID); err != nil {
				return err
			}
		}
		if err := tx.Table("topups").Where("id = ? AND mode = ?", id, s.Mode).
			Clauses(clause.Locking{Strength: "UPDATE"}).Take(&order).Error; err != nil {
			return err
		}
		if checkout.PaymentID != nil {
			mismatch, err := conflictingProviderID(tx, order, *checkout.PaymentID)
			if err != nil {
				return err
			}
			ambiguous = ambiguous || mismatch
		}

		// Webhook dapat datang sebelum respons create. Jangan ubah state terminal.
		fields := map[string]any{}
		if ambiguous {
			if order.Status == Creating {
				order.Status = Unknown
				fields["status"] = order.Status
			}
		} else {
			if checkout.PaymentID != nil && order.ProviderPaymentID == nil {
				order.ProviderPaymentID = checkout.PaymentID
				fields["provider_payment_id"] = checkout.PaymentID
			}
			if order.Status == Creating || order.Status == Unknown {
				order.Status = Pending
				fields["status"] = Pending
			}
			if order.Status == Pending && checkout.URL != nil {
				order.CheckoutURL = checkout.URL
				fields["checkout_url"] = checkout.URL
			}
		}
		if len(fields) == 0 {
			return nil
		}
		order.UpdatedAt = time.Now().UTC()
		fields["updated_at"] = order.UpdatedAt
		return tx.Table("topups").Where("id = ?", id).Updates(fields).Error
	})
	return order, err
}

func (s Service) Topup(ctx context.Context, owner, id string) (Topup, error) {
	var order Topup
	err := s.DB.WithContext(ctx).Table("topups").Where("user_id = ? AND id = ?", owner, id).Take(&order).Error
	return order.visible(time.Now()), err
}

func (s Service) Topups(ctx context.Context, owner string, before time.Time, beforeID string, limit int) ([]Topup, error) {
	orders := make([]Topup, 0)
	query := s.DB.WithContext(ctx).Table("topups").Where("user_id = ?", owner)
	if beforeID != "" {
		query = query.Where("(created_at, id) < (?, ?)", before, beforeID)
	}
	err := query.Order("created_at DESC, id DESC").Limit(limit).Find(&orders).Error
	now := time.Now()
	for i := range orders {
		orders[i] = orders[i].visible(now)
	}
	return orders, err
}

func (s Service) Simulate(ctx context.Context, owner, id string) error {
	if s.Mode != Stub {
		return gorm.ErrRecordNotFound
	}
	order, err := s.Topup(ctx, owner, id)
	if err != nil {
		return err
	}
	if order.Mode != Stub || (order.Status != Pending && order.Status != Completed) || order.ProviderPaymentID == nil {
		return ErrState
	}
	messageID := "stub_" + order.ID
	return s.ProcessEvent(ctx, Event{
		MessageID: messageID, Digest: sha256.Sum256([]byte(messageID)),
		Type: "payment.completed", Status: Completed, OrderID: order.ID,
		PaymentID: *order.ProviderPaymentID, Currency: "IDR", AmountIDR: &order.AmountIDR,
	})
}

type StubGateway struct{}

func (StubGateway) Create(_ context.Context, order Topup) (Checkout, error) {
	id := "stub_" + order.ID
	return Checkout{PaymentID: &id}, nil
}
