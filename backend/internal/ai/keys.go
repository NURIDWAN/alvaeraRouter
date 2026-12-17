package ai

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"strings"
	"time"

	"alvaerarouter/backend/internal/httpapi"
	"alvaerarouter/backend/internal/identity"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

type credential struct {
	ID           string     `json:"id"`
	UserID       string     `json:"-"`
	Name         string     `json:"name"`
	Prefix       string     `json:"prefix"`
	SecretDigest []byte     `json:"-"`
	CreatedAt    time.Time  `json:"created_at"`
	LastUsedAt   *time.Time `json:"last_used_at"`
	RevokedAt    *time.Time `json:"revoked_at"`
}

func digest(key, value []byte) []byte {
	mac := hmac.New(sha256.New, key)
	mac.Write(value)
	return mac.Sum(nil)
}

func (h HTTP) keys(c *gin.Context) {
	db, cancel := h.db(c)
	defer cancel()
	query := db.Table("api_keys").Select("id, name, prefix, created_at, last_used_at, revoked_at").
		Where("user_id = ?", identity.ActorID(c))
	list(c, query, func(row credential) (time.Time, string) { return row.CreatedAt, row.ID })
}

func (h HTTP) createKey(c *gin.Context) {
	if len(h.KeyDigest) == 0 {
		respond(c, 0, nil, errDisabled)
		return
	}
	var input struct {
		Name string `json:"name"`
	}
	if !httpapi.DecodeJSON(c, &input) {
		return
	}
	name := strings.TrimSpace(input.Name)
	if !validText(name, 100) {
		invalid(c)
		return
	}
	db, cancel := h.db(c)
	defer cancel()
	raw, prefixBytes := make([]byte, 32), make([]byte, 12)
	rand.Read(raw)
	rand.Read(prefixBytes)
	prefix := "alv_" + base64.RawURLEncoding.EncodeToString(prefixBytes)
	secret := prefix + "." + base64.RawURLEncoding.EncodeToString(raw)
	owner := identity.ActorID(c)
	var row credential
	err := db.Transaction(func(tx *gorm.DB) error {
		var user string
		if err := tx.Raw("SELECT id FROM users WHERE id = ? FOR UPDATE", owner).Scan(&user).Error; err != nil {
			return err
		}
		var active int64
		if err := tx.Table("api_keys").Where("user_id = ? AND revoked_at IS NULL", owner).Count(&active).Error; err != nil {
			return err
		}
		if active >= 5 {
			return errQuota
		}
		return tx.Raw(`INSERT INTO api_keys (user_id, name, prefix, secret_digest)
			VALUES (?, ?, ?, ?) RETURNING id, name, prefix, created_at`, owner, name, prefix, digest(h.KeyDigest, []byte(secret))).Scan(&row).Error
	})
	respond(c, 201, struct {
		credential
		Secret string `json:"secret"`
	}{row, secret}, err)
}

func (h HTTP) revokeKey(c *gin.Context) {
	id, ok := idParam(c)
	if !ok {
		return
	}
	db, cancel := h.db(c)
	defer cancel()
	result := db.Exec("UPDATE api_keys SET revoked_at = COALESCE(revoked_at, now()) WHERE id = ? AND user_id = ?", id, identity.ActorID(c))
	if result.Error != nil {
		respond(c, 0, nil, result.Error)
		return
	}
	if result.RowsAffected == 0 {
		respond(c, 0, nil, gorm.ErrRecordNotFound)
		return
	}
	c.Status(204)
}
