package payments

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strings"
	"testing"
	"time"
)

func TestSvixReferenceSignature(t *testing.T) {
	// Contoh v1 dari dokumen Svix dengan waktu tetap agar bisa diulang.
	key, err := decodeSigningSecret("whsec_plJ3nmyCDGBKInavdOK15jsl")
	if err != nil {
		t.Fatal(err)
	}
	body := []byte(`{"event_type":"ping","data":{"success":true}}`)
	at := time.Unix(1731705121, 0)
	headers := http.Header{}
	headers.Set("Svix-Id", "msg_loFOjxBNrRLzqYUf")
	headers.Set("Svix-Timestamp", "1731705121")
	headers.Set("Svix-Signature", "v1,invalid v1,rAvfW3dJ/X/qxhsaXPOyyCGmRKsaKWcsNccKXlIktD0=")
	if id, err := verifySvix(key, body, headers, at); err != nil || id != headers.Get("Svix-Id") {
		t.Fatalf("known signature rejected: %s %v", id, err)
	}
	if _, err := verifySvix(key, append([]byte(" "), body...), headers, at); !errors.Is(err, ErrInvalidSignature) {
		t.Fatal("modified raw body was accepted")
	}
	if _, err := verifySvix(key, body, headers, at.Add(301*time.Second)); !errors.Is(err, ErrInvalidSignature) {
		t.Fatal("stale signature was accepted")
	}
}

type transportFunc func(*http.Request) (*http.Response, error)

func (f transportFunc) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

func TestSandboxCreateUsesPublishedRequestContract(t *testing.T) {
	// Bentuk respons di sini fixture sintetis yang dikonfigurasi untuk menguji adapter.
	const checkout = "https://payments.example.invalid/checkout/test"
	gateway, err := NewSumoPod(SandboxConfig{
		APIKey: "test-key", SigningSecret: "whsec_plJ3nmyCDGBKInavdOK15jsl",
		CheckoutOrigin: "https://payments.example.invalid", CreateEnvelope: "test_result",
		CreatePaymentID: "test_id", WebhookEventField: "test_type", WebhookEnvelope: "test_data",
	})
	if err != nil {
		t.Fatal(err)
	}
	calls := 0
	gateway.client.Transport = transportFunc(func(req *http.Request) (*http.Response, error) {
		calls++
		var body map[string]any
		if err := json.NewDecoder(req.Body).Decode(&body); err != nil {
			t.Fatal(err)
		}
		if req.URL.String() != sandboxCreateURL || req.Method != http.MethodPost || req.Header.Get("X-Api-Key") != "test-key" ||
			len(body) != 4 || body["amount"] != float64(10000) || body["order_id"] != "order" ||
			body["currency"] != "IDR" || body["payment_method_type_code"] != "QRIS" {
			t.Fatalf("unexpected sandbox request: %v", body)
		}
		return &http.Response{StatusCode: http.StatusCreated, Body: io.NopCloser(strings.NewReader(
			`{"test_result":{"test_id":"pay_test","payment_link_url":"` + checkout + `"}}`))}, nil
	})
	got, err := gateway.Create(context.Background(), Topup{ID: "order", AmountIDR: 10000})
	if err != nil || got.URL == nil || *got.URL != checkout || got.PaymentID == nil || *got.PaymentID != "pay_test" || calls != 1 {
		t.Fatalf("unexpected checkout: %+v %v, calls=%d", got, err, calls)
	}
	for _, untrusted := range []string{
		"http://payments.example.invalid/checkout", "https://payments.example.invalid.evil.invalid/",
		"https://payments.example.invalid@evil.invalid/",
	} {
		raw := []byte(`{"test_result":{"test_id":"pay_test","payment_link_url":"` + untrusted + `"}}`)
		if _, err := gateway.parseCheckout(raw); !errors.Is(err, ErrInvalidPayload) {
			t.Fatalf("untrusted checkout origin accepted: %s", untrusted)
		}
	}
}

func TestSandboxCreateAcceptsDelayedCheckout(t *testing.T) {
	t.Parallel()
	const checkout = "https://sumo.sandbox.pymnt.global/checkout/synthetic"
	gateway, err := NewSumoPod(SandboxConfig{
		APIKey: "test-key", SigningSecret: "whsec_plJ3nmyCDGBKInavdOK15jsl",
		CheckoutOrigin: "https://sumo.sandbox.pymnt.global", CreateEnvelope: ".",
		CreatePaymentID: "payment_id", WebhookEventField: "event_type", WebhookEnvelope: "data",
	})
	if err != nil {
		t.Fatal(err)
	}
	gateway.client.Transport = transportFunc(func(req *http.Request) (*http.Response, error) {
		timer := time.NewTimer(4100 * time.Millisecond)
		defer timer.Stop()
		select {
		case <-req.Context().Done():
			return nil, req.Context().Err()
		case <-timer.C:
			return &http.Response{StatusCode: http.StatusCreated, Body: io.NopCloser(strings.NewReader(
				`{"payment_id":"pay_synthetic","payment_link_url":"` + checkout + `"}`))}, nil
		}
	})
	got, err := gateway.Create(t.Context(), Topup{ID: "order", AmountIDR: 10000})
	if err != nil || got.URL == nil || *got.URL != checkout || got.PaymentID == nil || *got.PaymentID != "pay_synthetic" {
		t.Fatalf("delayed checkout rejected: %+v %v", got, err)
	}
}

func TestPaymentTransitions(t *testing.T) {
	for _, test := range []struct{ start, target, outcome string }{
		{Creating, Completed, "applied"},
		{Unknown, Completed, "applied"},
		{Pending, Completed, "applied"},
		{Completed, Failed, "ignored"},
		{Completed, Completed, "ignored"},
		{Failed, Completed, "needs_review"},
		{Expired, Completed, "needs_review"},
	} {
		if result, _ := transition(test.start, test.target); result != test.outcome {
			t.Errorf("%s → %s: got %q, want %q", test.start, test.target, result, test.outcome)
		}
	}
}
