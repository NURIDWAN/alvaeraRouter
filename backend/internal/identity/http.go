package identity

import (
	"crypto/rand"
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net/http"
	"net/mail"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/gin-gonic/gin"
)

const cookieName = "alvaera_session"

type HTTP struct {
	Service      *Service
	Limiter      RateLimiter
	Origin       string
	SecureCookie bool
}

type credentials struct {
	Email    string `json:"email"`
	Password string `json:"password"`
}

func (h HTTP) Mount(routes *gin.RouterGroup) {
	routes.Use(func(c *gin.Context) {
		// Buat ID sendiri agar input klien tidak menentukan identitas log/request.
		c.Header("X-Request-Id", rand.Text())
		c.Header("Cache-Control", "no-store")
		c.Next()
	})
	routes.POST("/auth/register", h.requireOrigin, h.register)
	routes.POST("/auth/login", h.requireOrigin, h.login)
	routes.POST("/auth/logout", h.requireOrigin, h.logout)
	routes.GET("/me", h.me)
}

func (h HTTP) requireOrigin(c *gin.Context) {
	if c.GetHeader("Origin") != h.Origin {
		apiError(c, http.StatusForbidden, "invalid_origin", "Asal permintaan tidak diizinkan.")
		return
	}
	c.Next()
}

func (h HTTP) register(c *gin.Context) {
	if !h.allow(c, "register-ip", c.ClientIP(), 5) {
		return
	}
	var input struct {
		credentials
		Name string `json:"name"`
	}
	if !decodeJSON(c, &input) {
		return
	}
	input.Name = strings.TrimSpace(input.Name)
	input.Email = normalizeEmail(input.Email)
	if input.Name == "" || !utf8.ValidString(input.Name) || utf8.RuneCountInString(input.Name) > 100 || strings.ContainsRune(input.Name, 0) {
		apiError(c, http.StatusUnprocessableEntity, "validation_error", "Nama harus berisi 1–100 karakter.")
		return
	}
	if !validEmail(input.Email) {
		apiError(c, http.StatusUnprocessableEntity, "validation_error", "Alamat email tidak valid.")
		return
	}
	if !validPassword(input.Password) {
		apiError(c, http.StatusUnprocessableEntity, "validation_error", "Kata sandi harus berisi 15–128 karakter, maksimal 512 byte.")
		return
	}
	profile, err := h.Service.Register(c.Request.Context(), input.Name, input.Email, input.Password)
	if err != nil {
		handleServiceError(c, err)
		return
	}
	c.JSON(http.StatusCreated, gin.H{"data": profile})
}

func (h HTTP) login(c *gin.Context) {
	if !h.allow(c, "login-ip", c.ClientIP(), 10) {
		return
	}
	var input credentials
	if !decodeJSON(c, &input) {
		return
	}
	input.Email = normalizeEmail(input.Email)
	if !validEmail(input.Email) || !validPassword(input.Password) {
		handleServiceError(c, ErrUnauthorized)
		return
	}
	if !h.allow(c, "login-email", input.Email, 5) {
		return
	}
	previous, _ := c.Cookie(cookieName)
	profile, token, err := h.Service.Login(c.Request.Context(), input.Email, input.Password, previous)
	if err != nil {
		handleServiceError(c, err)
		return
	}
	h.setCookie(c, token, int(SessionLifetime.Seconds()))
	c.JSON(http.StatusOK, gin.H{"data": profile})
}

func (h HTTP) me(c *gin.Context) {
	session, err := h.session(c)
	if err != nil {
		handleServiceError(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"data": h.Service.sessionProfile(session)})
}

func (h HTTP) logout(c *gin.Context) {
	session, err := h.session(c)
	if err != nil {
		handleServiceError(c, err)
		return
	}
	if err := h.Service.Logout(c.Request.Context(), session, c.GetHeader("X-CSRF-Token")); err != nil {
		handleServiceError(c, err)
		return
	}
	h.setCookie(c, "", -1)
	c.Status(http.StatusNoContent)
}

func (h HTTP) session(c *gin.Context) (activeSession, error) {
	token, _ := c.Cookie(cookieName)
	return h.Service.Authenticate(c.Request.Context(), token)
}

func (h HTTP) setCookie(c *gin.Context, token string, maxAge int) {
	// JavaScript tidak perlu membaca cookie. Browser menyertakannya pada request same-origin.
	http.SetCookie(c.Writer, &http.Cookie{
		Name: cookieName, Value: token, Path: "/", MaxAge: maxAge,
		HttpOnly: true, Secure: h.SecureCookie, SameSite: http.SameSiteLaxMode,
	})
}

func (h HTTP) allow(c *gin.Context, scope, value string, limit int) bool {
	retry, err := h.Limiter.RetryAfter(c.Request.Context(), scope, value, limit)
	if err != nil {
		apiError(c, http.StatusServiceUnavailable, "rate_limiter_unavailable", "Layanan autentikasi sedang tidak tersedia.")
		return false
	}
	if retry > 0 {
		c.Header("Retry-After", strconv.Itoa(retry))
		apiError(c, http.StatusTooManyRequests, "rate_limited", "Terlalu banyak percobaan. Coba lagi sebentar.")
		return false
	}
	return true
}

func decodeJSON(c *gin.Context, target any) bool {
	mediaType, _, err := mime.ParseMediaType(c.GetHeader("Content-Type"))
	if err != nil || mediaType != "application/json" {
		apiError(c, http.StatusUnsupportedMediaType, "unsupported_media_type", "Gunakan application/json.")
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
		apiError(c, http.StatusRequestEntityTooLarge, "payload_too_large", "Ukuran permintaan terlalu besar.")
	} else {
		apiError(c, http.StatusBadRequest, "invalid_json", "Format JSON tidak valid atau berisi field asing.")
	}
	return false
}

func normalizeEmail(email string) string {
	return strings.ToLower(strings.TrimSpace(email))
}

func validEmail(email string) bool {
	if len(email) > 254 {
		return false
	}
	parsed, err := mail.ParseAddress(email)
	return err == nil && parsed.Name == "" && parsed.Address == email
}

func validPassword(password string) bool {
	count := utf8.RuneCountInString(password)
	return utf8.ValidString(password) && count >= 15 && count <= 128 && len(password) <= 512
}

func handleServiceError(c *gin.Context, err error) {
	switch {
	case errors.Is(err, ErrEmailTaken):
		apiError(c, http.StatusConflict, "email_taken", "Email sudah terdaftar.")
	case errors.Is(err, ErrUnauthorized):
		apiError(c, http.StatusUnauthorized, "unauthorized", "Kredensial atau sesi tidak valid.")
	case errors.Is(err, ErrInvalidCSRF):
		apiError(c, http.StatusForbidden, "invalid_csrf", "Token keamanan sesi tidak valid.")
	case errors.Is(err, ErrBusy):
		apiError(c, http.StatusServiceUnavailable, "auth_busy", "Layanan autentikasi sedang sibuk.")
	default:
		apiError(c, http.StatusServiceUnavailable, "auth_unavailable", "Layanan autentikasi sedang tidak tersedia.")
	}
}

func apiError(c *gin.Context, status int, code, message string) {
	c.AbortWithStatusJSON(status, gin.H{"error": gin.H{
		"code": code, "message": message, "request_id": c.Writer.Header().Get("X-Request-Id"),
	}})
}
