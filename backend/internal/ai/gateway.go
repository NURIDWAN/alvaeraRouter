package ai

import (
	"context"
	"crypto/aes"
	"crypto/cipher"
	"crypto/hmac"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net/http"
	"strconv"
	"strings"
	"time"

	"alvaerarouter/backend/internal/httpapi"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

type message struct {
	Role    string `json:"role"`
	Content string `json:"content"`
}

type chatInput struct {
	Model               string    `json:"model"`
	Messages            []message `json:"messages"`
	Stream              bool      `json:"stream,omitempty"`
	MaxCompletionTokens *int      `json:"max_completion_tokens,omitempty"`
	MaxTokens           *int      `json:"max_tokens,omitempty"`
}

func (r chatInput) OutputLimit() int {
	if r.MaxCompletionTokens != nil {
		return *r.MaxCompletionTokens
	}
	if r.MaxTokens != nil {
		return *r.MaxTokens
	}
	return 0
}

func (r chatInput) validate() (int, bool) {
	if !validText(r.Model, 128) || r.Stream || len(r.Messages) == 0 || len(r.Messages) > 32 ||
		(r.MaxCompletionTokens != nil && r.MaxTokens != nil) ||
		((r.MaxCompletionTokens != nil || r.MaxTokens != nil) && r.OutputLimit() < 1) {
		return 0, false
	}
	count := 0
	for _, item := range r.Messages {
		if (item.Role != "system" && item.Role != "user" && item.Role != "assistant") || !validText(item.Content, stubInputLimit) {
			return 0, false
		}
		count += len(item.Content) + len(item.Role)
	}
	return count, true
}

func (h HTTP) MountGateway(r *gin.RouterGroup) {
	r.GET("/models", h.publicModels)
	r.POST("/chat/completions", h.chat)
}

func gatewayError(c *gin.Context, status int, code string) {
	c.JSON(status, gin.H{"error": gin.H{"message": strings.ReplaceAll(code, "_", " "), "type": "invalid_request_error", "param": nil, "code": code}})
}

func (h HTTP) authGateway(c *gin.Context, ctx context.Context) (credential, bool) {
	var key credential
	if h.Mode != "stub" {
		gatewayError(c, 503, "ai_disabled")
		return key, false
	}
	scheme, token, _ := strings.Cut(c.GetHeader("Authorization"), " ")
	prefix, secret, hasSecret := strings.Cut(token, ".")
	raw, err := base64.RawURLEncoding.Strict().DecodeString(secret)
	if !strings.EqualFold(scheme, "Bearer") || !hasSecret || len(prefix) != 20 || len(secret) != 43 || err != nil || len(raw) != 32 || !strings.HasPrefix(prefix, "alv_") {
		gatewayError(c, 401, "invalid_api_key")
		return key, false
	}
	err = h.DB.WithContext(ctx).Table("api_keys").Take(&key, "prefix=? AND revoked_at IS NULL", prefix).Error
	if err != nil && !errors.Is(err, gorm.ErrRecordNotFound) {
		gatewayError(c, 503, "ai_unavailable")
		return key, false
	}
	if err != nil || !hmac.Equal(key.SecretDigest, digest(h.KeyDigest, []byte(token))) {
		gatewayError(c, 401, "invalid_api_key")
		return key, false
	}
	for _, limit := range []struct {
		scope, id string
		count     int
	}{{"ai-key", key.ID, 20}, {"ai-account", key.UserID, 40}} {
		retry, err := h.Auth.Limiter.RetryAfter(ctx, limit.scope, limit.id, limit.count)
		if err != nil {
			gatewayError(c, 503, "rate_limiter_unavailable")
			return key, false
		}
		if retry > 0 {
			c.Header("Retry-After", strconv.Itoa(retry))
			gatewayError(c, 429, "rate_limited")
			return key, false
		}
	}
	if err := h.DB.WithContext(ctx).Exec("UPDATE api_keys SET last_used_at=now() WHERE id=? AND revoked_at IS NULL", key.ID); err.Error != nil {
		gatewayError(c, 503, "ai_unavailable")
		return key, false
	} else if err.RowsAffected == 0 {
		gatewayError(c, 401, "invalid_api_key")
		return key, false
	}
	return key, true
}

func (h HTTP) publicModels(c *gin.Context) {
	ctx, cancel := context.WithTimeout(c.Request.Context(), 4*time.Second)
	defer cancel()
	if _, ok := h.authGateway(c, ctx); !ok {
		return
	}
	rows := make([]struct {
		Alias     string
		CreatedAt time.Time
	}, 0)
	err := h.DB.WithContext(ctx).Raw(`SELECT m.alias,m.created_at FROM ai_models m JOIN ai_providers p ON p.id=m.provider_id
		WHERE m.enabled AND p.enabled AND m.active_price_id IS NOT NULL AND m.certification_ref='stub:demo-text:v1'
		AND m.upstream_model='demo-text' ORDER BY m.alias`).Scan(&rows).Error
	if err != nil {
		gatewayError(c, 503, "ai_unavailable")
		return
	}
	data := make([]gin.H, 0, len(rows))
	for _, row := range rows {
		data = append(data, gin.H{"id": row.Alias, "object": "model", "created": row.CreatedAt.Unix(), "owned_by": "alvaerarouter"})
	}
	c.Header("X-Alvaera-AI-Mode", "stub")
	c.JSON(200, gin.H{"object": "list", "data": data})
}

func decodeChat(c *gin.Context, input *chatInput) bool {
	mediaType, _, err := mime.ParseMediaType(c.GetHeader("Content-Type"))
	if err != nil || mediaType != "application/json" {
		gatewayError(c, 415, "unsupported_media_type")
		return false
	}
	decoder := json.NewDecoder(http.MaxBytesReader(c.Writer, c.Request.Body, 64<<10))
	decoder.DisallowUnknownFields()
	err = decoder.Decode(input)
	if err == nil {
		if tail := decoder.Decode(new(any)); tail == io.EOF {
			return true
		} else {
			err = tail
		}
	}
	var tooLarge *http.MaxBytesError
	if errors.As(err, &tooLarge) {
		gatewayError(c, 413, "payload_too_large")
		return false
	}
	gatewayError(c, 400, "unsupported_parameter")
	return false
}

func (h HTTP) chat(c *gin.Context) {
	ctx, cancel := context.WithTimeout(c.Request.Context(), 4*time.Second)
	defer cancel()
	key, ok := h.authGateway(c, ctx)
	if !ok {
		return
	}
	var input chatInput
	if !decodeChat(c, &input) {
		return
	}
	retryKey := c.GetHeader("Idempotency-Key")
	tokenCount, valid := input.validate()
	if !valid || (retryKey != "" && !httpapi.ValidRetryKey(retryKey)) {
		gatewayError(c, 400, "unsupported_parameter")
		return
	}
	var fingerprint []byte
	if retryKey != "" {
		canonical := struct {
			Model       string
			Messages    []message
			OutputLimit int
		}{input.Model, input.Messages, input.OutputLimit()}
		body, _ := json.Marshal(canonical)
		fingerprint = digest(h.FingerprintKey, body)
	}
	reservation, err := h.reserve(ctx, key, retryKey, fingerprint, input, tokenCount)
	if err != nil {
		switch {
		case errors.Is(err, errFunds):
			gatewayError(c, 402, "insufficient_funds")
		case errors.Is(err, errModel):
			gatewayError(c, 404, "model_not_found")
		case errors.Is(err, errTokens):
			gatewayError(c, 400, "token_limit_exceeded")
		case errors.Is(err, errConflict):
			gatewayError(c, 409, "idempotency_conflict")
		case errors.Is(err, errQuota):
			gatewayError(c, 409, "active_hold_limit")
		default:
			gatewayError(c, 503, "ai_unavailable")
		}
		return
	}
	c.Header("X-Usage-Id", reservation.ID)
	c.Header("X-Alvaera-AI-Mode", "stub")
	if reservation.Replay {
		h.reply(c, reservation.receipt)
		return
	}
	completionCtx, done := context.WithTimeout(context.WithoutCancel(c.Request.Context()), 5*time.Second)
	defer done()
	dispatched := h.DB.WithContext(completionCtx).Exec("UPDATE ai_usage SET status='dispatched', dispatched_at=now() WHERE id=? AND status='reserved'", reservation.ID)
	if dispatched.Error != nil || dispatched.RowsAffected != 1 {
		gatewayError(c, 503, "dispatch_unavailable")
		return
	}
	const sample = "AlvaeraRouter simulated response."
	content := sample[:min(len(sample), reservation.MaxOutputTokens)]
	finishReason := "stop"
	if len(content) < len(sample) {
		finishReason = "length"
	}
	body, _ := json.Marshal(gin.H{"id": "chatcmpl-" + reservation.ID, "object": "chat.completion", "created": time.Now().Unix(), "model": reservation.Alias,
		"choices": []gin.H{{"index": 0, "message": message{Role: "assistant", Content: content}, "finish_reason": finishReason}},
		"usage":   gin.H{"prompt_tokens": tokenCount, "completion_tokens": len(content), "total_tokens": tokenCount + len(content)}})
	actual, ok := cost(tokenCount, len(content), reservation.InputRate, reservation.OutputRate)
	if !ok || actual > reservation.Hold {
		h.markForReview(completionCtx, reservation.ID, "usage_above_hold")
		gatewayError(c, 409, "needs_review")
		return
	}
	var ciphertext []byte
	if retryKey != "" {
		aead, err := h.replayCipher()
		if err != nil {
			h.markForReview(completionCtx, reservation.ID, "replay_encryption_failed")
			gatewayError(c, 409, "needs_review")
			return
		}
		ciphertext = append([]byte{1}, aead.Seal(nil, nil, body, []byte(reservation.ID))...)
	}
	if err := finish(completionCtx, h.DB, reservation.ID, tokenCount, len(content), actual, ciphertext, "succeeded", ""); err != nil {
		h.markForReview(completionCtx, reservation.ID, "settlement_unconfirmed")
		gatewayError(c, 409, "needs_review")
		return
	}
	c.Data(http.StatusOK, "application/json", body)
}

func (h HTTP) replayCipher() (cipher.AEAD, error) {
	block, err := aes.NewCipher(h.ReplayKey)
	if err != nil {
		return nil, err
	}
	return cipher.NewGCMWithRandomNonce(block)
}

func (h HTTP) reply(c *gin.Context, row receipt) {
	switch row.Status {
	case "succeeded":
		if row.ReplayExpiresAt != nil && time.Now().Before(*row.ReplayExpiresAt) && len(row.ResponseCiphertext) > 1 && row.ResponseCiphertext[0] == 1 {
			if aead, err := h.replayCipher(); err == nil {
				if body, err := aead.Open(nil, nil, row.ResponseCiphertext[1:], []byte(row.ID)); err == nil {
					c.Data(200, "application/json", body)
					return
				}
			}
		}
		gatewayError(c, 409, "replay_unavailable")
	case "failed":
		if row.ErrorStatus != nil && row.ErrorCode != nil {
			gatewayError(c, *row.ErrorStatus, *row.ErrorCode)
			return
		}
		gatewayError(c, 409, "replay_unavailable")
	case "needs_review":
		gatewayError(c, 409, "needs_review")
	default:
		gatewayError(c, 409, "request_in_progress")
	}
}
