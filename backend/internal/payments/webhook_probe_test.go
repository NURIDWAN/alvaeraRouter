package payments

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
)

func TestDisabledWebhookVerifiesDeliveryWithoutDatabase(t *testing.T) {
	key := []byte("local-test-only-signing-key")
	probe, err := NewWebhookProbe("whsec_" + base64.StdEncoding.EncodeToString(key))
	if err != nil {
		t.Fatal(err)
	}
	router := gin.New()
	HTTP{Service: Service{Mode: Disabled}, WebhookProbe: probe}.Mount(router.Group("/api/v1"))

	const path = "/api/v1/webhooks/sumopod"
	const body = `{"event_type":"ping","data":{"success":true}}`
	const id = "msg_test_probe"

	unsigned := httptest.NewRecorder()
	router.ServeHTTP(unsigned, httptest.NewRequest(http.MethodPost, path, strings.NewReader(body)))
	if unsigned.Code != http.StatusUnauthorized {
		t.Fatalf("unsigned payload got %d, want 401", unsigned.Code)
	}

	req := httptest.NewRequest(http.MethodPost, path, strings.NewReader(body))
	timestamp := strconv.FormatInt(time.Now().Unix(), 10)
	mac := hmac.New(sha256.New, key)
	mac.Write([]byte(id + "." + timestamp + "." + body))
	req.Header.Set("Svix-Id", id)
	req.Header.Set("Svix-Timestamp", timestamp)
	req.Header.Set("Svix-Signature", "v1,"+base64.StdEncoding.EncodeToString(mac.Sum(nil)))

	signed := httptest.NewRecorder()
	router.ServeHTTP(signed, req)
	if signed.Code != http.StatusNoContent {
		t.Fatalf("signed payload got %d, want 204", signed.Code)
	}
}

func TestWebhookRouteReportsUnavailableOrWrongMethod(t *testing.T) {
	router := gin.New()
	HTTP{Service: Service{Mode: Disabled}}.Mount(router.Group("/api/v1"))

	const path = "/api/v1/webhooks/sumopod"
	post := httptest.NewRecorder()
	router.ServeHTTP(post, httptest.NewRequest(http.MethodPost, path, nil))
	if post.Code != http.StatusServiceUnavailable || !strings.Contains(post.Body.String(), "webhook_not_configured") {
		t.Fatalf("unconfigured route got %d %s", post.Code, post.Body.String())
	}

	get := httptest.NewRecorder()
	router.ServeHTTP(get, httptest.NewRequest(http.MethodGet, path, nil))
	if get.Code != http.StatusMethodNotAllowed || get.Header().Get("Allow") != "POST" {
		t.Fatalf("GET got %d with Allow %q", get.Code, get.Header().Get("Allow"))
	}
}
