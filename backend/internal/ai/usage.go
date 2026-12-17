package ai

import (
	"context"
	"crypto/hmac"
	"errors"
	"math/big"
	"time"

	"alvaerarouter/backend/internal/identity"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

type usageView struct {
	ID           string    `json:"id"`
	Model        string    `json:"model"`
	Status       string    `json:"status"`
	InputTokens  *int      `json:"input_tokens"`
	OutputTokens *int      `json:"output_tokens"`
	CostMicroidr *int64    `json:"cost_microidr,string"`
	ErrorCode    *string   `json:"error_code"`
	CreatedAt    time.Time `json:"created_at"`
}

const usageFields = "id, alias AS model, status, input_tokens, output_tokens, cost_microidr, error_code, created_at"

func (h HTTP) usageList(c *gin.Context) {
	db, cancel := h.db(c)
	defer cancel()
	list(c, db.Table("ai_usage").Select(usageFields).Where("user_id = ?", identity.ActorID(c)),
		func(row usageView) (time.Time, string) { return row.CreatedAt, row.ID })
}

func (h HTTP) usageDetail(c *gin.Context) {
	id, ok := idParam(c)
	if !ok {
		return
	}
	db, cancel := h.db(c)
	defer cancel()
	var row usageView
	err := db.Table("ai_usage").Select(usageFields).Take(&row, "user_id = ? AND id = ?", identity.ActorID(c), id).Error
	respond(c, 200, row, err)
}

type modelSnapshot struct {
	ModelID, PriceID, Alias, UpstreamModel, Adapter string
	InputRate, OutputRate                           int64
	MaxInputTokens, MaxOutputTokens                 int
}

type receipt struct {
	ID, Status                             string
	RequestFingerprint, ResponseCiphertext []byte
	ReplayExpiresAt                        *time.Time
	ErrorCode                              *string
	ErrorStatus                            *int
}

type usageReservation struct {
	receipt
	modelSnapshot
	Hold   int64
	Replay bool
}

var errFunds = errors.New("insufficient funds")
var errModel = errors.New("model not found")
var errTokens = errors.New("token limit exceeded")

func cost(input, output int, inputRate, outputRate int64) (int64, bool) {
	first := new(big.Int).Mul(big.NewInt(int64(input)), big.NewInt(inputRate))
	second := new(big.Int).Mul(big.NewInt(int64(output)), big.NewInt(outputRate))
	first.Add(first, second)
	first.Add(first, big.NewInt(999_999))
	first.Quo(first, big.NewInt(1_000_000))
	return first.Int64(), first.IsInt64()
}

func (h HTTP) reserve(ctx context.Context, key credential, retryKey string, fingerprint []byte, request chatInput, inputTokens int) (usageReservation, error) {
	var pending usageReservation
	err := h.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		// Serialize requests with the same receipt before inspecting the current catalog.
		if retryKey != "" {
			if err := tx.Exec("SELECT pg_advisory_xact_lock(hashtextextended(?, 418792327))", key.ID+":"+retryKey).Error; err != nil {
				return err
			}
			err := tx.Table("ai_usage").Take(&pending.receipt, "api_key_id = ? AND idempotency_key = ?", key.ID, retryKey).Error
			if err == nil {
				if !hmac.Equal(pending.RequestFingerprint, fingerprint) {
					return errConflict
				}
				pending.Replay = true
				return nil
			}
			if !errors.Is(err, gorm.ErrRecordNotFound) {
				return err
			}
		}
		result := tx.Raw(`SELECT m.id AS model_id, m.active_price_id AS price_id, m.alias, m.upstream_model, a.adapter,
			m.max_input_tokens, m.max_output_tokens
			FROM ai_models m JOIN ai_providers a ON a.id=m.provider_id
			WHERE m.alias=? AND m.enabled AND a.enabled AND m.certification_ref='stub:demo-text:v1'
			AND m.upstream_model='demo-text' FOR SHARE OF m,a`, request.Model).Scan(&pending.modelSnapshot)
		if result.Error != nil {
			return result.Error
		}
		if result.RowsAffected == 0 {
			return errModel
		}
		var tariff price
		if err := tx.Table("ai_model_prices").Take(&tariff, "id = ? AND model_id = ?", pending.PriceID, pending.ModelID).Error; err != nil {
			return err
		}
		pending.InputRate = tariff.InputMicroidrPerMillionTokens
		pending.OutputRate = tariff.OutputMicroidrPerMillionTokens
		if request.OutputLimit() > pending.MaxOutputTokens || inputTokens > pending.MaxInputTokens {
			return errTokens
		}
		if request.OutputLimit() != 0 {
			pending.MaxOutputTokens = request.OutputLimit()
		}
		hold, ok := cost(pending.MaxInputTokens, pending.MaxOutputTokens, pending.InputRate, pending.OutputRate)
		if !ok || hold <= 0 {
			return errTokens
		}
		pending.Hold = hold
		var nullableKey *string
		if retryKey != "" {
			nullableKey = &retryKey
		}
		if err := tx.Raw(`INSERT INTO ai_usage (user_id,api_key_id,model_id,price_id,alias,upstream_model,adapter,input_rate,output_rate,
			max_input_tokens,max_output_tokens,idempotency_key,request_fingerprint,status)
			VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,'reserved') RETURNING id`, key.UserID, key.ID, pending.ModelID, pending.PriceID,
			pending.Alias, pending.UpstreamModel, pending.Adapter, pending.InputRate, pending.OutputRate, pending.MaxInputTokens,
			pending.MaxOutputTokens, nullableKey, fingerprint).Scan(&pending.ID).Error; err != nil {
			return err
		}
		var wallet struct{ BalanceMicroidr, ReservedMicroidr int64 }
		if err := tx.Table("wallets").Clauses(clause.Locking{Strength: "UPDATE"}).Take(&wallet, "user_id = ?", key.UserID).Error; err != nil {
			return err
		}
		if wallet.BalanceMicroidr-wallet.ReservedMicroidr < hold {
			return errFunds
		}
		var active int64
		if err := tx.Table("wallet_holds").Where("user_id=? AND state='active'", key.UserID).Count(&active).Error; err != nil {
			return err
		}
		if active >= 2 {
			return errQuota
		}
		if err := tx.Exec("INSERT INTO wallet_holds (usage_id,user_id,amount_microidr,state) VALUES (?,?,?,'active')", pending.ID, key.UserID, hold).Error; err != nil {
			return err
		}
		return tx.Exec("UPDATE wallets SET reserved_microidr=reserved_microidr+?, updated_at=now() WHERE user_id=?", hold, key.UserID).Error
	})
	return pending, err
}

func finish(ctx context.Context, db *gorm.DB, id string, input, output int, actual int64, ciphertext []byte, finalState, code string) error {
	expected := "dispatched"
	if finalState == "failed" {
		expected = "reserved"
	}
	return db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		return completeUsage(tx, id, expected, finalState, code, input, output, actual, ciphertext)
	})
}

func completeUsage(tx *gorm.DB, id, expectedState, finalState, code string, input, output int, actual int64, ciphertext []byte) error {
	var row struct{ UserID, Status string }
	if err := tx.Table("ai_usage").Clauses(clause.Locking{Strength: "UPDATE"}).Take(&row, "id = ?", id).Error; err != nil {
		return err
	}
	if row.Status != expectedState {
		return errConflict
	}
	var hold int64
	result := tx.Raw("SELECT amount_microidr FROM wallet_holds WHERE usage_id=? AND state='active'", id).Scan(&hold)
	if result.Error != nil {
		return result.Error
	}
	if result.RowsAffected != 1 || actual < 0 || actual > hold {
		return errConflict
	}
	var balance int64
	result = tx.Raw(`UPDATE wallets SET reserved_microidr=reserved_microidr-?,balance_microidr=balance_microidr-?,updated_at=now()
		WHERE user_id=? RETURNING balance_microidr`, hold, actual, row.UserID).Scan(&balance)
	if result.Error != nil {
		return result.Error
	}
	if result.RowsAffected != 1 {
		return errConflict
	}
	if actual > 0 {
		if err := tx.Exec(`INSERT INTO wallet_entries (user_id,kind,delta_microidr,balance_after_microidr,usage_id)
			VALUES (?,'ai_debit',?,?,?)`, row.UserID, -actual, balance, id).Error; err != nil {
			return err
		}
	}
	holdState := "settled"
	if finalState == "failed" {
		holdState = "released"
	}
	if err := tx.Exec("UPDATE wallet_holds SET state=?, updated_at=now() WHERE usage_id=?", holdState, id).Error; err != nil {
		return err
	}
	if finalState == "failed" {
		return tx.Exec("UPDATE ai_usage SET status='failed', error_code=?, error_status=503, finished_at=now() WHERE id=?", code, id).Error
	}
	var expires *time.Time
	if len(ciphertext) > 0 {
		value := time.Now().UTC().Add(24 * time.Hour)
		expires = &value
	}
	return tx.Exec(`UPDATE ai_usage SET status='succeeded', input_tokens=?, output_tokens=?, cost_microidr=?, error_code=NULL, error_status=NULL,
		response_ciphertext=?, replay_expires_at=?, finished_at=now() WHERE id=?`, input, output, actual, ciphertext, expires, id).Error
}

func (h HTTP) markForReview(ctx context.Context, id, reason string) {
	_ = h.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var modelID string
		if err := tx.Raw(`UPDATE ai_usage SET status='needs_review', error_code=?, finished_at=now()
			WHERE id=? AND status='dispatched' RETURNING model_id`, reason, id).Scan(&modelID).Error; err != nil {
			return err
		}
		if reason == "usage_above_hold" && modelID != "" {
			if err := tx.Exec("UPDATE ai_models SET enabled=false WHERE id=?", modelID).Error; err != nil {
				return err
			}
			return audit(tx, "system", "disable_after_usage_limit", "model", modelID)
		}
		return nil
	})
}

func (h HTTP) Sweep(ctx context.Context) error {
	db := h.DB.WithContext(ctx)
	var reserved []string
	if err := db.Table("ai_usage").Where("status='reserved' AND created_at<now()-interval '1 minute'").Limit(100).Pluck("id", &reserved).Error; err != nil {
		return err
	}
	for _, id := range reserved {
		if err := finish(ctx, h.DB, id, 0, 0, 0, nil, "failed", "dispatch_expired"); err != nil && !errors.Is(err, errConflict) {
			return err
		}
	}
	if err := db.Exec(`UPDATE ai_usage SET status='needs_review',error_code='dispatch_outcome_unknown',finished_at=now()
		WHERE status='dispatched' AND dispatched_at<now()-interval '1 minute'`).Error; err != nil {
		return err
	}
	return db.Exec("UPDATE ai_usage SET response_ciphertext=NULL WHERE response_ciphertext IS NOT NULL AND replay_expires_at<=now()").Error
}
