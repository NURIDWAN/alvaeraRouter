package httpapi

import (
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"
)

func BrowserCORS(origin string) gin.HandlerFunc {
	return func(c *gin.Context) {
		path := c.Request.URL.Path
		dashboard := strings.HasPrefix(path, "/api/v1/") && !strings.HasPrefix(path, "/api/v1/webhooks/")
		gateway := strings.HasPrefix(path, "/v1/")
		if !dashboard && !gateway && path != "/readyz" {
			c.Next()
			return
		}

		c.Writer.Header().Add("Vary", "Origin")
		preflight := c.Request.Method == http.MethodOptions && c.GetHeader("Access-Control-Request-Method") != ""
		if origin == "" || c.GetHeader("Origin") != origin {
			if preflight {
				c.AbortWithStatus(http.StatusForbidden)
				return
			}
			c.Next()
			return
		}

		c.Header("Access-Control-Allow-Origin", origin)
		if dashboard {
			c.Header("Access-Control-Allow-Credentials", "true")
		}
		if gateway {
			c.Header("Access-Control-Expose-Headers", "X-Alvaera-AI-Mode")
		}
		if preflight {
			c.Header("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE")
			c.Header("Access-Control-Allow-Headers", "Authorization, Content-Type, Idempotency-Key, X-CSRF-Token")
			c.AbortWithStatus(http.StatusNoContent)
			return
		}
		c.Next()
	}
}
