package payments

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"time"
)

const (
	sandboxCreateURL     = "https://api-pay-sandbox.sumopod.com/api/v1/payments"
	gatewayCreateTimeout = 8 * time.Second
)

var (
	fieldPattern        = regexp.MustCompile(`^[a-zA-Z0-9_-]{1,80}$`)
	messageIDPattern    = regexp.MustCompile(`^[a-zA-Z0-9_-]{1,128}$`)
	ErrInvalidSignature = errors.New("invalid webhook signature")
	ErrInvalidPayload   = errors.New("invalid webhook payload")
)

type SandboxConfig struct {
	APIKey             string
	SigningSecret      string
	CheckoutOrigin     string
	CreateEnvelope     string
	CreatePaymentID    string
	WebhookEventField  string
	WebhookEnvelope    string
	WebhookImplicitIDR bool
}

type SumoPod struct {
	config SandboxConfig
	client *http.Client
	secret []byte
}

func NewSumoPod(config SandboxConfig) (*SumoPod, error) {
	origin, err := url.Parse(config.CheckoutOrigin)
	if err != nil || origin.Scheme != "https" || origin.Host == "" || origin.User != nil ||
		origin.Path != "" || origin.ForceQuery || origin.RawQuery != "" || strings.Contains(config.CheckoutOrigin, "#") {
		return nil, errors.New("SUMOPOD_CHECKOUT_ORIGIN must be an HTTPS origin without a path")
	}
	if config.APIKey == "" || !validEnvelope(config.CreateEnvelope) || !validEnvelope(config.WebhookEnvelope) ||
		!fieldPattern.MatchString(config.WebhookEventField) ||
		(config.CreatePaymentID != "" && !fieldPattern.MatchString(config.CreatePaymentID)) {
		return nil, errors.New("configure SumoPod sandbox credentials and field mappings from verified fixtures")
	}
	secret, err := decodeSigningSecret(config.SigningSecret)
	if err != nil {
		return nil, err
	}
	return &SumoPod{
		config: config, secret: secret,
		client: &http.Client{
			Timeout: gatewayCreateTimeout,
			CheckRedirect: func(_ *http.Request, _ []*http.Request) error {
				return http.ErrUseLastResponse
			},
		},
	}, nil
}

func validEnvelope(value string) bool {
	return value == "." || fieldPattern.MatchString(value)
}

func (g *SumoPod) Create(ctx context.Context, order Topup) (_ Checkout, failure error) {
	started := time.Now()
	defer func() {
		if failure != nil {
			log.Printf("sumopod create failed order_id=%s duration_ms=%d reason=%s", order.ID, time.Since(started).Milliseconds(), failure)
		}
	}()

	// Hanya endpoint dan field request yang dipublikasikan di panduan SumoPod.
	payload, err := json.Marshal(struct {
		OrderID  string `json:"order_id"`
		Amount   int64  `json:"amount"`
		Currency string `json:"currency"`
		Method   string `json:"payment_method_type_code"`
	}{OrderID: order.ID, Amount: order.AmountIDR, Currency: "IDR", Method: "QRIS"})
	if err != nil {
		return Checkout{}, errors.New("request encoding failed")
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, sandboxCreateURL, bytes.NewReader(payload))
	if err != nil {
		return Checkout{}, errors.New("request setup failed")
	}
	req.Header.Set("X-Api-Key", g.config.APIKey)
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json")
	res, err := g.client.Do(req)
	if err != nil {
		if errors.Is(err, context.DeadlineExceeded) {
			return Checkout{}, errors.New("upstream request timed out")
		}
		return Checkout{}, errors.New("upstream connection failed")
	}
	defer res.Body.Close()
	if res.StatusCode < 200 || res.StatusCode >= 300 {
		// Tanpa kontrak rejection, status create tetap ambigu dan tidak diulang.
		return Checkout{}, fmt.Errorf("upstream returned HTTP %d", res.StatusCode)
	}
	const limit = 64 << 10
	raw, err := io.ReadAll(io.LimitReader(res.Body, limit+1))
	if err != nil {
		if errors.Is(err, context.DeadlineExceeded) {
			return Checkout{}, errors.New("upstream response body timed out")
		}
		return Checkout{}, errors.New("upstream response body read failed")
	}
	if len(raw) > limit {
		return Checkout{}, fmt.Errorf("%w: checkout response exceeds limit", ErrInvalidPayload)
	}
	return g.parseCheckout(raw)
}

func (g *SumoPod) parseCheckout(raw []byte) (Checkout, error) {
	root, err := object(raw)
	if err != nil {
		return Checkout{}, fmt.Errorf("%w: checkout response is not a JSON object", ErrInvalidPayload)
	}
	fields, err := envelope(root, g.config.CreateEnvelope)
	if err != nil {
		return Checkout{}, fmt.Errorf("%w: checkout response envelope is missing or invalid", ErrInvalidPayload)
	}
	link := fieldString(fields, "payment_link_url", 2048)
	if link == "" {
		return Checkout{}, fmt.Errorf("%w: payment_link_url is missing or invalid", ErrInvalidPayload)
	}
	u, err := url.Parse(link)
	if err != nil || u.User != nil || u.Scheme != "https" || u.Host == "" ||
		u.Scheme+"://"+strings.ToLower(u.Host) != strings.ToLower(g.config.CheckoutOrigin) {
		return Checkout{}, fmt.Errorf("%w: checkout URL does not match the configured HTTPS origin", ErrInvalidPayload)
	}
	result := Checkout{URL: &link}
	if g.config.CreatePaymentID != "" {
		id := fieldString(fields, g.config.CreatePaymentID, 128)
		if !validPaymentID(id) {
			return Checkout{}, fmt.Errorf("%w: configured payment ID field is missing or invalid", ErrInvalidPayload)
		}
		result.PaymentID = &id
	}
	return result, nil
}

func (g *SumoPod) Webhook(body []byte, headers http.Header, now time.Time) (Event, error) {
	messageID, err := verifySvix(g.secret, body, headers, now)
	if err != nil {
		return Event{}, err
	}
	root, err := object(body)
	if err != nil {
		return Event{}, err
	}
	event := Event{MessageID: messageID, Digest: sha256.Sum256(body), Type: fieldString(root, g.config.WebhookEventField, 80)}
	if event.Type == "" {
		return Event{}, ErrInvalidPayload
	}
	if eventTarget(event.Type) == "" {
		return event, nil
	}
	data, err := envelope(root, g.config.WebhookEnvelope)
	if err != nil {
		return Event{}, err
	}
	event.OrderID = fieldString(data, "order_id", 128)
	event.PaymentID = fieldString(data, "payment_id", 128)
	event.Status = fieldString(data, "status", 32)
	event.Currency = fieldString(data, "currency", 8)
	if _, present := data["currency"]; !present && g.config.WebhookImplicitIDR {
		event.Currency = "IDR"
	}
	var amount *int64
	if json.Unmarshal(data["amount"], &amount) == nil {
		event.AmountIDR = amount
	}
	return event, nil
}

func object(raw []byte) (map[string]json.RawMessage, error) {
	var fields map[string]json.RawMessage
	if json.Unmarshal(raw, &fields) != nil || fields == nil {
		return nil, ErrInvalidPayload
	}
	return fields, nil
}

func envelope(fields map[string]json.RawMessage, key string) (map[string]json.RawMessage, error) {
	if key == "." {
		return fields, nil
	}
	return object(fields[key])
}

func fieldString(fields map[string]json.RawMessage, key string, max int) string {
	var value string
	if json.Unmarshal(fields[key], &value) != nil || len(value) > max || strings.ContainsRune(value, 0) {
		return ""
	}
	return value
}

func validPaymentID(id string) bool {
	if id == "" || len(id) > 128 {
		return false
	}
	for _, char := range id {
		if char < '!' || char > '~' {
			return false
		}
	}
	return true
}

func decodeSigningSecret(value string) ([]byte, error) {
	raw, prefixed := strings.CutPrefix(value, "whsec_")
	key, err := base64.StdEncoding.DecodeString(raw)
	if err != nil {
		key, err = base64.RawStdEncoding.DecodeString(raw)
	}
	if !prefixed || err != nil || len(key) < 16 {
		return nil, errors.New("SUMOPOD_WEBHOOK_SECRET must contain a Svix signing secret")
	}
	return key, nil
}

func verifySvix(secret, body []byte, headers http.Header, now time.Time) (string, error) {
	id := headers.Get("Svix-Id")
	timestamp := headers.Get("Svix-Timestamp")
	signature := headers.Get("Svix-Signature")
	seconds, err := strconv.ParseInt(timestamp, 10, 64)
	// Bandingkan batas dalam detik tanpa operasi yang dapat overflow dari input.
	if err != nil || seconds < now.Unix()-300 || seconds > now.Unix()+300 || !messageIDPattern.MatchString(id) || len(signature) > 4096 {
		return "", ErrInvalidSignature
	}
	mac := hmac.New(sha256.New, secret)
	mac.Write([]byte(id + "." + timestamp + "."))
	mac.Write(body) // HMAC memakai byte mentah sebelum JSON didekode.
	want := mac.Sum(nil)
	for _, item := range strings.Fields(signature) {
		value, ok := strings.CutPrefix(item, "v1,")
		if !ok {
			continue
		}
		candidate, err := base64.StdEncoding.DecodeString(value)
		if err == nil && hmac.Equal(want, candidate) {
			return id, nil
		}
	}
	return "", ErrInvalidSignature
}
