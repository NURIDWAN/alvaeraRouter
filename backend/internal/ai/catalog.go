package ai

import (
	"errors"
	"strings"
	"time"

	"alvaerarouter/backend/internal/httpapi"
	"alvaerarouter/backend/internal/identity"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

const stubModel = "demo-text"
const stubInputLimit = 4096
const stubOutputLimit = 256

type provider struct {
	ID        string    `json:"id"`
	Name      string    `json:"name"`
	Adapter   string    `json:"adapter"`
	Enabled   bool      `json:"enabled"`
	CreatedAt time.Time `json:"-"`
}
type model struct {
	ID               string    `json:"id"`
	ProviderID       string    `json:"provider_id"`
	Alias            string    `json:"alias"`
	UpstreamModel    string    `json:"upstream_model"`
	Enabled          bool      `json:"enabled"`
	CertificationRef *string   `json:"certification_ref"`
	MaxInputTokens   *int      `json:"max_input_tokens"`
	MaxOutputTokens  *int      `json:"max_output_tokens"`
	ActivePriceID    *string   `json:"active_price_id"`
	CreatedAt        time.Time `json:"-"`
}
type price struct {
	ID                             string    `json:"id"`
	ModelID                        string    `json:"model_id"`
	Version                        int       `json:"version"`
	InputMicroidrPerMillionTokens  int64     `json:"input_microidr_per_million_tokens,string"`
	OutputMicroidrPerMillionTokens int64     `json:"output_microidr_per_million_tokens,string"`
	CreatedAt                      time.Time `json:"created_at"`
}
type rates struct {
	InputMicroidrPerMillionTokens  int64 `json:"input_microidr_per_million_tokens,string"`
	OutputMicroidrPerMillionTokens int64 `json:"output_microidr_per_million_tokens,string"`
}

func (h HTTP) providers(c *gin.Context) {
	db, cancel := h.db(c)
	defer cancel()
	list(c, db.Table("ai_providers"), func(row provider) (time.Time, string) { return row.CreatedAt, row.ID })
}
func (h HTTP) models(c *gin.Context) {
	db, cancel := h.db(c)
	defer cancel()
	list(c, db.Table("ai_models"), func(row model) (time.Time, string) { return row.CreatedAt, row.ID })
}
func (h HTTP) prices(c *gin.Context) {
	id, ok := idParam(c)
	if !ok {
		return
	}
	db, cancel := h.db(c)
	defer cancel()
	var existing model
	if err := db.Table("ai_models").Select("id").Take(&existing, "id = ?", id).Error; err != nil {
		respond(c, 0, nil, err)
		return
	}
	list(c, db.Table("ai_model_prices").Where("model_id = ?", id), func(row price) (time.Time, string) { return row.CreatedAt, row.ID })
}

func (h HTTP) createProvider(c *gin.Context) {
	var input struct {
		Name    string `json:"name"`
		Adapter string `json:"adapter"`
		Enabled bool   `json:"enabled"`
	}
	if !httpapi.DecodeJSON(c, &input) {
		return
	}
	input.Name = strings.TrimSpace(input.Name)
	if !validText(input.Name, 100) || input.Adapter != "sumopod_ai" {
		invalid(c)
		return
	}
	db, cancel := h.db(c)
	defer cancel()
	var row provider
	err := db.Transaction(func(tx *gorm.DB) error {
		if err := tx.Raw(`INSERT INTO ai_providers (name, adapter, enabled) VALUES (?, ?, ?)
			RETURNING *`, input.Name, input.Adapter, input.Enabled).Scan(&row).Error; err != nil {
			return err
		}
		return audit(tx, identity.ActorID(c), "create", "provider", row.ID)
	})
	respond(c, 201, row, err)
}

func (h HTTP) changeProvider(c *gin.Context) {
	id, ok := idParam(c)
	if !ok {
		return
	}
	var input struct {
		Name    *string `json:"name"`
		Enabled *bool   `json:"enabled"`
	}
	if !httpapi.DecodeJSON(c, &input) {
		return
	}
	if input.Name == nil && input.Enabled == nil {
		invalid(c)
		return
	}
	if input.Name != nil {
		*input.Name = strings.TrimSpace(*input.Name)
		if !validText(*input.Name, 100) {
			invalid(c)
			return
		}
	}
	db, cancel := h.db(c)
	defer cancel()
	var row provider
	err := db.Transaction(func(tx *gorm.DB) error {
		result := tx.Raw(`UPDATE ai_providers SET name = COALESCE(?,name), enabled = COALESCE(?,enabled)
			WHERE id = ? RETURNING *`, input.Name, input.Enabled, id).Scan(&row)
		if result.Error != nil {
			return result.Error
		}
		if result.RowsAffected == 0 {
			return gorm.ErrRecordNotFound
		}
		return audit(tx, identity.ActorID(c), "update", "provider", id)
	})
	respond(c, 200, row, err)
}

func (h HTTP) createModel(c *gin.Context) {
	var input struct {
		ProviderID    string `json:"provider_id"`
		Alias         string `json:"alias"`
		UpstreamModel string `json:"upstream_model"`
	}
	if !httpapi.DecodeJSON(c, &input) {
		return
	}
	input.UpstreamModel = strings.TrimSpace(input.UpstreamModel)
	if !httpapi.ValidID(input.ProviderID) || !httpapi.ValidRetryKey(input.Alias) || !validText(input.UpstreamModel, 128) {
		invalid(c)
		return
	}
	db, cancel := h.db(c)
	defer cancel()
	var row model
	err := db.Transaction(func(tx *gorm.DB) error {
		var parent provider
		if err := tx.Table("ai_providers").Take(&parent, "id = ?", input.ProviderID).Error; err != nil {
			return err
		}
		result := tx.Raw(`INSERT INTO ai_models (provider_id, alias, upstream_model)
			VALUES (?, ?, ?) ON CONFLICT (alias) DO NOTHING RETURNING *`, input.ProviderID, input.Alias, input.UpstreamModel).Scan(&row)
		if result.Error != nil {
			return result.Error
		}
		if result.RowsAffected == 0 {
			return errConflict
		}
		return audit(tx, identity.ActorID(c), "create", "model", row.ID)
	})
	respond(c, 201, row, err)
}

func (h HTTP) changeModel(c *gin.Context) {
	id, ok := idParam(c)
	if !ok {
		return
	}
	var input struct {
		ProviderID    *string `json:"provider_id"`
		UpstreamModel *string `json:"upstream_model"`
		Enabled       *bool   `json:"enabled"`
	}
	if !httpapi.DecodeJSON(c, &input) {
		return
	}
	if input.ProviderID == nil && input.UpstreamModel == nil && input.Enabled == nil {
		invalid(c)
		return
	}
	if (input.ProviderID != nil && !httpapi.ValidID(*input.ProviderID)) ||
		(input.UpstreamModel != nil && !validText(strings.TrimSpace(*input.UpstreamModel), 128)) {
		invalid(c)
		return
	}
	db, cancel := h.db(c)
	defer cancel()
	var row model
	err := db.Transaction(func(tx *gorm.DB) error {
		if err := tx.Table("ai_models").Clauses(clause.Locking{Strength: "UPDATE"}).Take(&row, "id = ?", id).Error; err != nil {
			return err
		}
		mappingChanged := input.ProviderID != nil || input.UpstreamModel != nil
		if row.Enabled && mappingChanged {
			return errConflict
		}
		if input.ProviderID != nil {
			var parent provider
			if err := tx.Table("ai_providers").Take(&parent, "id = ?", *input.ProviderID).Error; err != nil {
				return err
			}
			row.ProviderID = *input.ProviderID
		}
		if input.UpstreamModel != nil {
			row.UpstreamModel = strings.TrimSpace(*input.UpstreamModel)
		}
		if mappingChanged {
			row.CertificationRef, row.MaxInputTokens, row.MaxOutputTokens = nil, nil, nil
		}
		if input.Enabled != nil {
			row.Enabled = *input.Enabled
			if row.Enabled {
				if h.Mode != "stub" || row.UpstreamModel != stubModel || row.ActivePriceID == nil {
					return errConflict
				}
				ref, in, out := "stub:demo-text:v1", stubInputLimit, stubOutputLimit
				row.CertificationRef, row.MaxInputTokens, row.MaxOutputTokens = &ref, &in, &out
			}
		}
		if err := tx.Exec(`UPDATE ai_models SET provider_id=?, upstream_model=?, enabled=?, certification_ref=?,
			max_input_tokens=?, max_output_tokens=? WHERE id=?`, row.ProviderID, row.UpstreamModel, row.Enabled,
			row.CertificationRef, row.MaxInputTokens, row.MaxOutputTokens, id).Error; err != nil {
			return err
		}
		return audit(tx, identity.ActorID(c), "update", "model", id)
	})
	respond(c, 200, row, err)
}

func (h HTTP) createPrice(c *gin.Context) {
	id, ok := idParam(c)
	if !ok {
		return
	}
	var input rates
	if !httpapi.DecodeJSON(c, &input) {
		return
	}
	in, out := input.InputMicroidrPerMillionTokens, input.OutputMicroidrPerMillionTokens
	if in < 0 || out < 0 || (in == 0 && out == 0) {
		invalid(c)
		return
	}
	db, cancel := h.db(c)
	defer cancel()
	var row price
	err := db.Transaction(func(tx *gorm.DB) error {
		var parent model
		if err := tx.Table("ai_models").Clauses(clause.Locking{Strength: "UPDATE"}).Take(&parent, "id = ?", id).Error; err != nil {
			return err
		}
		actor := identity.ActorID(c)
		if err := tx.Raw(`INSERT INTO ai_model_prices (model_id, version, input_microidr_per_million_tokens,
			output_microidr_per_million_tokens, admin_id)
			SELECT ?, COALESCE(MAX(version),0)+1, ?, ?, ? FROM ai_model_prices WHERE model_id = ? RETURNING *`,
			id, in, out, actor, id).Scan(&row).Error; err != nil {
			return err
		}
		if row.ID == "" {
			return errors.New("price insert returned no row")
		}
		if err := tx.Exec("UPDATE ai_models SET active_price_id=? WHERE id=?", row.ID, id).Error; err != nil {
			return err
		}
		return audit(tx, actor, "activate_price", "price", row.ID)
	})
	respond(c, 201, row, err)
}
