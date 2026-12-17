package httpapi

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
)

func TestBrowserCORS(t *testing.T) {
	const frontend = "https://www.alvaerarouter.biz.id"
	router := gin.New()
	router.Use(BrowserCORS(frontend))
	router.GET("/api/v1/me", func(c *gin.Context) { c.Status(http.StatusUnauthorized) })
	router.GET("/readyz", func(c *gin.Context) { c.Status(http.StatusOK) })
	router.GET("/v1/models", func(c *gin.Context) { c.Status(http.StatusUnauthorized) })
	router.POST("/api/v1/webhooks/sumopod", func(c *gin.Context) { c.Status(http.StatusUnauthorized) })

	for _, tc := range []struct {
		name, method, path, origin, preflightMethod string
		status                                      int
		allowOrigin, credentials, exposeAIHeader    bool
	}{
		{"session response", "GET", "/api/v1/me", frontend, "", 401, true, true, false},
		{"login preflight", "OPTIONS", "/api/v1/auth/login", frontend, "POST", 204, true, true, false},
		{"untrusted preflight", "OPTIONS", "/api/v1/auth/login", frontend + ".example.com", "POST", 403, false, false, false},
		{"untrusted session read", "GET", "/api/v1/me", "https://other.example.com", "", 401, false, false, false},
		{"request without origin", "GET", "/api/v1/me", "", "", 401, false, false, false},
		{"readiness", "GET", "/readyz", frontend, "", 200, true, false, false},
		{"gateway", "GET", "/v1/models", frontend, "", 401, true, false, true},
		{"webhook", "POST", "/api/v1/webhooks/sumopod", frontend, "", 401, false, false, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			req := httptest.NewRequest(tc.method, tc.path, nil)
			req.Header.Set("Origin", tc.origin)
			if tc.preflightMethod != "" {
				req.Header.Set("Access-Control-Request-Method", tc.preflightMethod)
				req.Header.Set("Access-Control-Request-Headers", "content-type,x-csrf-token")
			}
			res := httptest.NewRecorder()
			router.ServeHTTP(res, req)
			headers := res.Header()
			wantOrigin := ""
			if tc.allowOrigin {
				wantOrigin = frontend
			}
			if res.Code != tc.status || headers.Get("Access-Control-Allow-Origin") != wantOrigin ||
				(headers.Get("Access-Control-Allow-Credentials") == "true") != tc.credentials ||
				(headers.Get("Access-Control-Expose-Headers") == "X-Alvaera-AI-Mode") != tc.exposeAIHeader {
				t.Fatalf("got status %d and headers %v", res.Code, headers)
			}
			if tc.status == http.StatusNoContent {
				if !strings.Contains(headers.Get("Access-Control-Allow-Methods"), tc.preflightMethod) ||
					!strings.Contains(headers.Get("Access-Control-Allow-Headers"), "X-CSRF-Token") {
					t.Fatalf("missing preflight permissions in %v", headers)
				}
			}
		})
	}
}
