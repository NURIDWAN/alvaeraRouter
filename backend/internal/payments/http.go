package payments

import (
	"context"
	"encoding/base64"
	"errors"
	"io"
	"log"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"

	"alvaerarouter/backend/internal/httpapi"
	"alvaerarouter/backend/internal/identity"
	"alvaerarouter/backend/internal/wallet"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

var idempotencyPattern = regexp.MustCompile(`^[a-zA-Z0-9._-]{1,128}$`)

type HTTP struct {
	Service      Service
	Wallet       wallet.Store
	Auth         identity.HTTP
	SumoPod      *SumoPod
	WebhookProbe gin.HandlerFunc
}

func (h HTTP) Mount(routes *gin.RouterGroup) {
	read := h.Auth.Customer(false)
	write := h.Auth.Customer(true)
	routes.GET("/wallet", read, h.balance)
	routes.GET("/wallet/transactions", read, h.history)
	routes.GET("/payment-config", read, h.config)
	routes.GET("/topups", read, h.list)
	routes.GET("/topups/:id", read, h.detail)
	routes.POST("/topups", write, h.rateLimit("topup"), h.create)
	if h.Service.Mode == Stub {
		routes.POST("/topups/:id/simulate", write, h.rateLimit("topup-stub"), h.simulate)
	}
	const webhookPath = "/webhooks/sumopod"
	switch {
	case h.SumoPod != nil:
		routes.POST(webhookPath, h.webhook)
	case h.Service.Mode == Disabled && h.WebhookProbe != nil:
		routes.POST(webhookPath, h.WebhookProbe)
	default:
		routes.POST(webhookPath, func(c *gin.Context) {
			httpapi.Error(c, http.StatusServiceUnavailable, "webhook_not_configured", "Webhook belum dikonfigurasi pada proses Go ini.")
		})
	}
	routes.GET(webhookPath, func(c *gin.Context) {
		c.Header("Allow", "POST")
		httpapi.Error(c, http.StatusMethodNotAllowed, "webhook_requires_post", "Webhook menerima request POST dari SumoPod.")
	})
}

func (h HTTP) config(c *gin.Context) {
	c.JSON(http.StatusOK, gin.H{"data": gin.H{
		"mode": h.Service.Mode, "minimum_idr": strconv.FormatInt(h.Service.MinimumIDR, 10),
		"maximum_idr": strconv.FormatInt(h.Service.MaximumIDR, 10),
	}})
}

func (h HTTP) balance(c *gin.Context) {
	balance, err := h.Wallet.Balance(c.Request.Context(), identity.CustomerID(c))
	if err != nil {
		billingError(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"data": balance})
}

func (h HTTP) create(c *gin.Context) {
	key := c.GetHeader("Idempotency-Key")
	var input struct {
		Amount string `json:"amount_idr"`
	}
	if !idempotencyPattern.MatchString(key) {
		httpapi.Error(c, http.StatusUnprocessableEntity, "invalid_idempotency_key", "Sertakan Idempotency-Key yang valid.")
		return
	}
	if !httpapi.DecodeJSON(c, &input) {
		return
	}
	amount, ok := wallet.ParseAmount(input.Amount, h.Service.MinimumIDR, h.Service.MaximumIDR)
	if !ok {
		httpapi.Error(c, http.StatusUnprocessableEntity, "invalid_amount", "Nominal harus berupa bilangan rupiah dalam batas top up.")
		return
	}
	order, created, err := h.Service.Create(c.Request.Context(), identity.CustomerID(c), key, amount)
	if err != nil {
		billingError(c, err)
		return
	}
	status := http.StatusOK
	switch {
	case order.Status == Creating || order.Status == Unknown:
		status = http.StatusAccepted
	case created:
		status = http.StatusCreated
	}
	c.Header("Location", "/api/v1/topups/"+order.ID)
	c.JSON(status, gin.H{"data": order})
}

func (h HTTP) detail(c *gin.Context) {
	id := c.Param("id")
	if !uuidPattern.MatchString(id) {
		billingError(c, gorm.ErrRecordNotFound)
		return
	}
	order, err := h.Service.Topup(c.Request.Context(), identity.CustomerID(c), id)
	if err != nil {
		billingError(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"data": order})
}

func (h HTTP) list(c *gin.Context) {
	limit, before, beforeID, ok := page(c)
	if !ok {
		return
	}
	orders, err := h.Service.Topups(c.Request.Context(), identity.CustomerID(c), before, beforeID, limit+1)
	if err != nil {
		billingError(c, err)
		return
	}
	var next *string
	if len(orders) > limit {
		orders = orders[:limit]
		key := cursor(orders[limit-1].CreatedAt, orders[limit-1].ID)
		next = &key
	}
	c.JSON(http.StatusOK, gin.H{"data": orders, "next_cursor": next})
}

func (h HTTP) history(c *gin.Context) {
	limit, before, beforeID, ok := page(c)
	if !ok {
		return
	}
	entries, err := h.Wallet.Entries(c.Request.Context(), identity.CustomerID(c), before, beforeID, limit+1)
	if err != nil {
		billingError(c, err)
		return
	}
	var next *string
	if len(entries) > limit {
		entries = entries[:limit]
		key := cursor(entries[limit-1].CreatedAt, entries[limit-1].ID)
		next = &key
	}
	c.JSON(http.StatusOK, gin.H{"data": entries, "next_cursor": next})
}

func (h HTTP) simulate(c *gin.Context) {
	id := c.Param("id")
	if !uuidPattern.MatchString(id) {
		billingError(c, gorm.ErrRecordNotFound)
		return
	}
	if err := h.Service.Simulate(c.Request.Context(), identity.CustomerID(c), id); err != nil {
		billingError(c, err)
		return
	}
	c.Status(http.StatusNoContent)
}

// NewWebhookProbe memungkinkan uji delivery bertanda tangan ketika pembayaran
// dimatikan. Handler ini hanya mengonfirmasi pengiriman dan tidak memakai DB.
func NewWebhookProbe(signingSecret string) (gin.HandlerFunc, error) {
	secret, err := decodeSigningSecret(signingSecret)
	if err != nil {
		return nil, err
	}
	return func(c *gin.Context) {
		body, ok := readWebhookBody(c)
		if !ok {
			return
		}
		id, err := verifySvix(secret, body, c.Request.Header, time.Now())
		if err != nil {
			httpapi.Error(c, http.StatusUnauthorized, "invalid_signature", "Signature webhook tidak valid.")
			return
		}
		log.Printf("payment webhook delivery verified in disabled mode: message_id=%s", id)
		c.Status(http.StatusNoContent)
	}, nil
}

func readWebhookBody(c *gin.Context) ([]byte, bool) {
	body, err := io.ReadAll(http.MaxBytesReader(c.Writer, c.Request.Body, 64<<10))
	if err != nil {
		var tooLarge *http.MaxBytesError
		if errors.As(err, &tooLarge) {
			httpapi.Error(c, http.StatusRequestEntityTooLarge, "payload_too_large", "Ukuran webhook terlalu besar.")
		} else {
			httpapi.Error(c, http.StatusBadRequest, "invalid_payload", "Payload webhook tidak dapat dibaca.")
		}
		return nil, false
	}
	return body, true
}

func (h HTTP) webhook(c *gin.Context) {
	body, ok := readWebhookBody(c)
	if !ok {
		return
	}
	event, err := h.SumoPod.Webhook(body, c.Request.Header, time.Now())
	if errors.Is(err, ErrInvalidSignature) {
		httpapi.Error(c, http.StatusUnauthorized, "invalid_signature", "Signature webhook tidak valid.")
		return
	}
	if err != nil {
		httpapi.Error(c, http.StatusBadRequest, "invalid_payload", "Format webhook tidak valid.")
		return
	}
	ctx, cancel := context.WithTimeout(c.Request.Context(), 5*time.Second)
	defer cancel()
	if err := h.Service.ProcessEvent(ctx, event); errors.Is(err, ErrDigestChanged) {
		log.Printf("payment webhook message digest changed: message_id=%s", event.MessageID)
	} else if err != nil {
		billingError(c, err)
		return
	}
	// Balas sukses hanya setelah PostgreSQL menyimpan hasil event.
	c.Status(http.StatusNoContent)
}

func (h HTTP) rateLimit(scope string) gin.HandlerFunc {
	return func(c *gin.Context) {
		retry, err := h.Auth.Limiter.RetryAfter(c.Request.Context(), scope, identity.CustomerID(c), 5)
		if err != nil {
			billingError(c, err)
			return
		}
		if retry > 0 {
			c.Header("Retry-After", strconv.Itoa(retry))
			httpapi.Error(c, http.StatusTooManyRequests, "rate_limited", "Terlalu banyak percobaan top up.")
			return
		}
		c.Next()
	}
}

func page(c *gin.Context) (int, time.Time, string, bool) {
	var zero time.Time
	limit, err := strconv.Atoi(c.DefaultQuery("limit", "20"))
	if err != nil || limit < 1 || limit > 100 {
		httpapi.Error(c, http.StatusBadRequest, "invalid_limit", "Limit harus antara 1 dan 100.")
		return 0, zero, "", false
	}
	value, present := c.GetQuery("cursor")
	if !present {
		return limit, zero, "", true
	}
	if len(value) <= 128 {
		raw, err := base64.RawURLEncoding.DecodeString(value)
		date, id, ok := strings.Cut(string(raw), "|")
		if err == nil && ok && uuidPattern.MatchString(id) {
			before, err := time.Parse(time.RFC3339Nano, date)
			if err == nil {
				return limit, before, id, true
			}
		}
	}
	httpapi.Error(c, http.StatusBadRequest, "invalid_cursor", "Cursor tidak valid.")
	return 0, zero, "", false
}

func cursor(date time.Time, id string) string {
	return base64.RawURLEncoding.EncodeToString([]byte(date.UTC().Format(time.RFC3339Nano) + "|" + id))
}

func billingError(c *gin.Context, err error) {
	switch {
	case errors.Is(err, gorm.ErrRecordNotFound):
		httpapi.Error(c, http.StatusNotFound, "not_found", "Data tidak ditemukan.")
	case errors.Is(err, ErrDisabled):
		httpapi.Error(c, http.StatusServiceUnavailable, "payment_disabled", "Top up belum diaktifkan.")
	case errors.Is(err, ErrModeConflict):
		httpapi.Error(c, http.StatusConflict, "payment_mode_conflict", "Database memakai mode pembayaran yang berbeda.")
	case errors.Is(err, ErrConflict):
		httpapi.Error(c, http.StatusConflict, "idempotency_conflict", "Kunci top up sudah dipakai dengan nominal yang berbeda.")
	case errors.Is(err, ErrQuota):
		httpapi.Error(c, http.StatusConflict, "topup_quota_exceeded", "Sudah ada tiga top up yang belum selesai.")
	case errors.Is(err, ErrState):
		httpapi.Error(c, http.StatusConflict, "invalid_topup_state", "Status top up tidak mengizinkan aksi ini.")
	default:
		httpapi.Error(c, http.StatusServiceUnavailable, "billing_unavailable", "Layanan wallet sedang tidak tersedia.")
	}
}
