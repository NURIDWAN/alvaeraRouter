package dashboard

import (
	"context"
	"time"

	"alvaerarouter/backend/internal/httpapi"
	"alvaerarouter/backend/internal/identity"
	"alvaerarouter/backend/internal/wallet"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

type HTTP struct {
	DB   *gorm.DB
	Auth identity.HTTP
}

type stateCount struct {
	State string `json:"state"`
	Count int    `json:"count"`
}

type usageSummary struct {
	Requests     int64  `json:"requests"`
	InputTokens  int64  `json:"input_tokens"`
	OutputTokens int64  `json:"output_tokens"`
	CostMicroidr string `json:"cost_microidr"`
}

func (h HTTP) Mount(r *gin.RouterGroup) {
	r.GET("/dashboard", h.Auth.Customer(false), h.summary)
}

func (h HTTP) summary(c *gin.Context) {
	ctx, cancel := context.WithTimeout(c.Request.Context(), 4*time.Second)
	defer cancel()
	owner := identity.ActorID(c)
	store := wallet.Store{DB: h.DB}
	balance, err := store.Balance(ctx, owner)
	if err != nil {
		unavailable(c)
		return
	}
	entries, err := store.Entries(ctx, owner, time.Time{}, "", 5)
	if err != nil {
		unavailable(c)
		return
	}
	counts := make([]stateCount, 0)
	db := h.DB.WithContext(ctx)
	if err := db.Table("containers").Select("state,count(*)").Where("user_id=? AND state<>'deleted'", owner).Group("state").Order("state").Scan(&counts).Error; err != nil {
		unavailable(c)
		return
	}
	var usage usageSummary
	now := time.Now().UTC()
	from := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, time.UTC).AddDate(0, 0, -6)
	if err := db.Table("ai_usage").Select(`count(*) AS requests, COALESCE(sum(input_tokens),0) AS input_tokens,
		COALESCE(sum(output_tokens),0) AS output_tokens, COALESCE(sum(cost_microidr),0)::text AS cost_microidr`).
		Where("user_id=? AND created_at>=?", owner, from).Scan(&usage).Error; err != nil {
		unavailable(c)
		return
	}
	c.JSON(200, gin.H{"data": gin.H{"wallet": balance, "containers": counts, "usage_7d": usage, "recent_transactions": entries}})
}

func unavailable(c *gin.Context) {
	httpapi.Error(c, 503, "dashboard_unavailable", "Ringkasan akun sedang tidak tersedia.")
}
