package ai

import (
	"context"
	"errors"
	"strings"

	"alvaerarouter/backend/internal/httpapi"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// ResolveUsage uses the same hold and ledger transaction as normal settlement.
func ResolveUsage(ctx context.Context, db *gorm.DB, id, actor, reason string, input, output *int) error {
	actor, reason = strings.TrimSpace(actor), strings.TrimSpace(reason)
	if !httpapi.ValidID(id) || !validText(actor, 100) || !validText(reason, 300) || (input == nil) != (output == nil) {
		return errors.New("usage id, operator identity, reason and paired token counts are required")
	}
	return db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var row struct {
			Status                          string
			InputRate, OutputRate           int64
			MaxInputTokens, MaxOutputTokens int
		}
		if err := tx.Table("ai_usage").Clauses(clause.Locking{Strength: "UPDATE"}).Take(&row, "id = ?", id).Error; err != nil {
			return err
		}
		if row.Status != "needs_review" {
			return errors.New("usage is not awaiting review")
		}
		action := "release_usage"
		if input == nil {
			if err := completeUsage(tx, id, "needs_review", "failed", "operator_released", 0, 0, 0, nil); err != nil {
				return err
			}
		} else {
			if *input < 0 || *input > row.MaxInputTokens || *output < 0 || *output > row.MaxOutputTokens {
				return errors.New("token counts exceed the recorded request limits")
			}
			actual, ok := cost(*input, *output, row.InputRate, row.OutputRate)
			if !ok {
				return errors.New("cost exceeds the supported range")
			}
			if err := completeUsage(tx, id, "needs_review", "succeeded", "", *input, *output, actual, nil); err != nil {
				return err
			}
			action = "settle_usage"
		}
		return tx.Exec(`INSERT INTO audit_events (actor,action,target_type,target_id,reason)
			VALUES (?,?,'usage',?,?)`, actor, action, id, reason).Error
	})
}
