package wallet

import (
	"context"
	"errors"
	"math"
	"strconv"
	"time"

	"gorm.io/gorm"
)

const MicroidrPerIDR int64 = 1_000_000

type Balance struct {
	Currency          string `json:"currency"`
	BalanceMicroidr   int64  `json:"balance_microidr,string"`
	ReservedMicroidr  int64  `json:"reserved_microidr,string"`
	AvailableMicroidr int64  `json:"available_microidr,string"`
}

type Entry struct {
	ID                   string    `json:"id"`
	Kind                 string    `json:"kind"`
	DeltaMicroidr        int64     `json:"delta_microidr,string"`
	BalanceAfterMicroidr int64     `json:"balance_after_microidr,string"`
	TopupID              *string   `json:"topup_id"`
	UsageID              *string   `json:"usage_id"`
	CreatedAt            time.Time `json:"created_at"`
}

type Store struct {
	DB *gorm.DB
}

func (s Store) Balance(ctx context.Context, owner string) (Balance, error) {
	var balance Balance
	err := s.DB.WithContext(ctx).Table("wallets").
		Select("currency, balance_microidr, reserved_microidr").
		Where("user_id = ?", owner).Take(&balance).Error
	balance.AvailableMicroidr = balance.BalanceMicroidr - balance.ReservedMicroidr
	return balance, err
}

func (s Store) Entries(ctx context.Context, owner string, before time.Time, beforeID string, limit int) ([]Entry, error) {
	entries := make([]Entry, 0)
	query := s.DB.WithContext(ctx).Table("wallet_entries").Where("user_id = ?", owner)
	if beforeID != "" {
		query = query.Where("(created_at, id) < (?, ?)", before, beforeID)
	}
	err := query.Order("created_at DESC, id DESC").Limit(limit).Find(&entries).Error
	for i := range entries {
		entries[i].CreatedAt = entries[i].CreatedAt.UTC()
	}
	return entries, err
}

// CreditTopup menerima transaksi yang memegang lock order. UPDATE mengunci
// wallet dan membaca saldo terbaru, lalu ledger ditulis dalam transaksi yang sama.
func CreditTopup(tx *gorm.DB, owner, orderID string, amountIDR int64) error {
	if amountIDR <= 0 || amountIDR > math.MaxInt64/MicroidrPerIDR {
		return errors.New("invalid topup amount")
	}
	delta := amountIDR * MicroidrPerIDR
	var balance int64
	result := tx.Raw(`UPDATE wallets SET balance_microidr = balance_microidr + ?, updated_at = now()
		WHERE user_id = ? AND balance_microidr <= ? RETURNING balance_microidr`,
		delta, owner, math.MaxInt64-delta).Scan(&balance)
	if result.Error != nil {
		return result.Error
	}
	if result.RowsAffected != 1 {
		return errors.New("wallet unavailable or balance exceeds bigint")
	}
	return tx.Exec(`INSERT INTO wallet_entries (user_id, kind, delta_microidr, balance_after_microidr, topup_id)
		VALUES (?, 'topup_credit', ?, ?, ?)`, owner, delta, balance, orderID).Error
}

func ParseAmount(value string, minimum, maximum int64) (int64, bool) {
	amount, err := strconv.ParseInt(value, 10, 64)
	return amount, err == nil && strconv.FormatInt(amount, 10) == value && amount >= minimum && amount <= maximum
}

// CheckInvariants compares ledger and active holds with the materialized wallet.
func CheckInvariants(ctx context.Context, db *gorm.DB) error {
	var mismatch int64
	err := db.WithContext(ctx).Raw(`SELECT count(*) FROM wallets w WHERE
		w.balance_microidr <> COALESCE((SELECT SUM(delta_microidr) FROM wallet_entries WHERE user_id=w.user_id),0)
		OR w.reserved_microidr <> COALESCE((SELECT SUM(amount_microidr) FROM wallet_holds WHERE user_id=w.user_id AND state='active'),0)`).
		Scan(&mismatch).Error
	if err != nil {
		return errors.New("could not verify wallet invariants")
	}
	if mismatch != 0 {
		return errors.New(strconv.FormatInt(mismatch, 10) + " wallet(s) need reconciliation")
	}
	return nil
}
