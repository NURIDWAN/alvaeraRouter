package ai

import (
	"context"
	"errors"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"

	"alvaerarouter/backend/internal/httpapi"
	"alvaerarouter/backend/internal/identity"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

type HTTP struct {
	DB             *gorm.DB
	Auth           identity.HTTP
	Mode           string
	KeyDigest      []byte
	FingerprintKey []byte
	ReplayKey      []byte
}

var (
	errConflict = errors.New("state conflict")
	errQuota    = errors.New("quota exceeded")
	errDisabled = errors.New("feature disabled")
)

func (h HTTP) MountDashboard(r *gin.RouterGroup) {
	adminRead, adminWrite := h.Auth.Admin(false), h.Auth.Admin(true)
	adminLimit := h.Auth.LimitActor("admin-catalog", 10)
	admin := r.Group("/admin")
	admin.GET("/providers", adminRead, h.providers)
	admin.POST("/providers", adminWrite, adminLimit, h.createProvider)
	admin.PATCH("/providers/:id", adminWrite, adminLimit, h.changeProvider)
	admin.GET("/models", adminRead, h.models)
	admin.POST("/models", adminWrite, adminLimit, h.createModel)
	admin.PATCH("/models/:id", adminWrite, adminLimit, h.changeModel)
	admin.GET("/models/:id/prices", adminRead, h.prices)
	admin.POST("/models/:id/prices", adminWrite, adminLimit, h.createPrice)
	customerRead, customerWrite := h.Auth.Customer(false), h.Auth.Customer(true)
	keyLimit := h.Auth.LimitActor("api-keys", 10)
	r.GET("/api-keys", customerRead, h.keys)
	r.POST("/api-keys", customerWrite, keyLimit, h.createKey)
	r.DELETE("/api-keys/:id", customerWrite, keyLimit, h.revokeKey)
	r.GET("/usage", customerRead, h.usageList)
	r.GET("/usage/:id", customerRead, h.usageDetail)
}

func (h HTTP) db(c *gin.Context) (*gorm.DB, context.CancelFunc) {
	ctx, cancel := context.WithTimeout(c.Request.Context(), 4*time.Second)
	return h.DB.WithContext(ctx), cancel
}

func respond(c *gin.Context, status int, value any, err error) {
	switch {
	case err == nil:
		c.JSON(status, gin.H{"data": value})
	case errors.Is(err, gorm.ErrRecordNotFound):
		httpapi.Error(c, 404, "not_found", "Data tidak ditemukan.")
	case errors.Is(err, errConflict):
		httpapi.Error(c, 409, "state_conflict", "Perubahan tidak sesuai dengan status atau sertifikasi saat ini.")
	case errors.Is(err, errQuota):
		httpapi.Error(c, 409, "key_quota_exceeded", "Batas lima API key aktif tercapai.")
	case errors.Is(err, errDisabled):
		httpapi.Error(c, 503, "ai_disabled", "Gateway AI belum aktif.")
	default:
		httpapi.Error(c, 503, "ai_unavailable", "Layanan AI sedang tidak tersedia.")
	}
}

func validText(value string, limit int) bool {
	return value != "" && !strings.ContainsRune(value, 0) && utf8.RuneCountInString(value) <= limit
}

func invalid(c *gin.Context) {
	httpapi.Error(c, 422, "validation_error", "Periksa data yang dikirim.")
}

func idParam(c *gin.Context) (string, bool) {
	id := c.Param("id")
	if !httpapi.ValidID(id) {
		respond(c, 0, nil, gorm.ErrRecordNotFound)
		return "", false
	}
	return id, true
}

func list[T any](c *gin.Context, query *gorm.DB, position func(T) (time.Time, string)) {
	limit, date, id, ok := httpapi.Page(c)
	if !ok {
		return
	}
	if id != "" {
		query = query.Where("(created_at, id) < (?, ?)", date, id)
	}
	rows := make([]T, 0)
	if err := query.Order("created_at DESC, id DESC").Limit(limit + 1).Find(&rows).Error; err != nil {
		respond(c, http.StatusOK, nil, err)
		return
	}
	httpapi.List(c, rows, limit, position)
}

func audit(tx *gorm.DB, actor, action, kind, id string) error {
	return tx.Exec("INSERT INTO audit_events (actor, action, target_type, target_id) VALUES (?, ?, ?, ?)",
		actor, action, kind, id).Error
}
