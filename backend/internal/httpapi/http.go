package httpapi

import (
	"crypto/rand"
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net/http"

	"github.com/gin-gonic/gin"
)

func RequestHeaders(c *gin.Context) {
	// Buat ID sendiri agar klien tidak menentukan identitas request internal.
	c.Header("X-Request-Id", rand.Text())
	c.Header("Cache-Control", "no-store")
	c.Next()
}

func DecodeJSON(c *gin.Context, target any) bool {
	mediaType, _, err := mime.ParseMediaType(c.GetHeader("Content-Type"))
	if err != nil || mediaType != "application/json" {
		Error(c, http.StatusUnsupportedMediaType, "unsupported_media_type", "Gunakan application/json.")
		return false
	}
	// Batasi body dan tolak field asing seperti role pada DTO registrasi.
	decoder := json.NewDecoder(http.MaxBytesReader(c.Writer, c.Request.Body, 16<<10))
	decoder.DisallowUnknownFields()
	err = decoder.Decode(target)
	if err == nil {
		if tail := decoder.Decode(new(any)); tail == io.EOF {
			return true
		} else if tail != nil {
			err = tail
		}
	}
	var tooLarge *http.MaxBytesError
	if errors.As(err, &tooLarge) {
		Error(c, http.StatusRequestEntityTooLarge, "payload_too_large", "Ukuran permintaan terlalu besar.")
	} else {
		Error(c, http.StatusBadRequest, "invalid_json", "Format JSON tidak valid atau berisi field asing.")
	}
	return false
}

func Error(c *gin.Context, status int, code, message string) {
	c.AbortWithStatusJSON(status, gin.H{"error": gin.H{
		"code": code, "message": message, "request_id": c.Writer.Header().Get("X-Request-Id"),
	}})
}

func SecurityHeaders(c *gin.Context) {
	c.Header("X-Content-Type-Options", "nosniff")
	c.Header("X-Frame-Options", "DENY")
	c.Header("Content-Security-Policy", "default-src 'self'; base-uri 'self'; frame-ancestors 'none'; object-src 'none'; form-action 'self'")
	c.Next()
}
