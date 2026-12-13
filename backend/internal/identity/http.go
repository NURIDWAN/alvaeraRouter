package identity

import (
	"errors"
	"net/http"
	"net/mail"
	"strconv"
	"strings"
	"unicode/utf8"

	"alvaerarouter/backend/internal/httpapi"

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
	routes.POST("/auth/register", h.requireOrigin, h.register)
	routes.POST("/auth/login", h.requireOrigin, h.login)
	routes.POST("/auth/logout", h.requireOrigin, h.logout)
	routes.GET("/me", h.me)
}

func (h HTTP) requireOrigin(c *gin.Context) {
	if c.GetHeader("Origin") != h.Origin {
		httpapi.Error(c, http.StatusForbidden, "invalid_origin", "Asal permintaan tidak diizinkan.")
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
	if !httpapi.DecodeJSON(c, &input) {
		return
	}
	input.Name = strings.TrimSpace(input.Name)
	input.Email = normalizeEmail(input.Email)
	if input.Name == "" || !utf8.ValidString(input.Name) || utf8.RuneCountInString(input.Name) > 100 || strings.ContainsRune(input.Name, 0) {
		httpapi.Error(c, http.StatusUnprocessableEntity, "validation_error", "Nama harus berisi 1–100 karakter.")
		return
	}
	if !validEmail(input.Email) {
		httpapi.Error(c, http.StatusUnprocessableEntity, "validation_error", "Alamat email tidak valid.")
		return
	}
	if !validPassword(input.Password) {
		httpapi.Error(c, http.StatusUnprocessableEntity, "validation_error", "Kata sandi harus berisi 15–128 karakter, maksimal 512 byte.")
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
	if !httpapi.DecodeJSON(c, &input) {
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
		httpapi.Error(c, http.StatusServiceUnavailable, "rate_limiter_unavailable", "Layanan autentikasi sedang tidak tersedia.")
		return false
	}
	if retry > 0 {
		c.Header("Retry-After", strconv.Itoa(retry))
		httpapi.Error(c, http.StatusTooManyRequests, "rate_limited", "Terlalu banyak percobaan. Coba lagi sebentar.")
		return false
	}
	return true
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
		httpapi.Error(c, http.StatusConflict, "email_taken", "Email sudah terdaftar.")
	case errors.Is(err, ErrUnauthorized):
		httpapi.Error(c, http.StatusUnauthorized, "unauthorized", "Kredensial atau sesi tidak valid.")
	case errors.Is(err, ErrInvalidCSRF):
		httpapi.Error(c, http.StatusForbidden, "invalid_csrf", "Token keamanan sesi tidak valid.")
	case errors.Is(err, ErrBusy):
		httpapi.Error(c, http.StatusServiceUnavailable, "auth_busy", "Layanan autentikasi sedang sibuk.")
	default:
		httpapi.Error(c, http.StatusServiceUnavailable, "auth_unavailable", "Layanan autentikasi sedang tidak tersedia.")
	}
}

// Customer memakai sesi yang sama dengan login untuk semua rute produk.
func (h HTTP) Customer(write bool) gin.HandlerFunc {
	return h.requireRole("customer", write)
}

func (h HTTP) Admin(write bool) gin.HandlerFunc {
	return h.requireRole("admin", write)
}

func (h HTTP) requireRole(role string, write bool) gin.HandlerFunc {
	return func(c *gin.Context) {
		if write && c.GetHeader("Origin") != h.Origin {
			httpapi.Error(c, http.StatusForbidden, "invalid_origin", "Asal permintaan tidak diizinkan.")
			return
		}
		session, err := h.session(c)
		if err != nil {
			handleServiceError(c, err)
			return
		}
		if session.Profile.Role != role {
			httpapi.Error(c, http.StatusForbidden, "forbidden", "Peran akun tidak memiliki akses.")
			return
		}
		if write && !h.Service.validCSRF(session.ID, c.GetHeader("X-CSRF-Token")) {
			handleServiceError(c, ErrInvalidCSRF)
			return
		}
		c.Set(actorKey, session.Profile.ID)
		c.Next()
	}
}

const actorKey = "identity.actor_id"

// CustomerID dibaca setelah middleware Customer menyelesaikan autentikasi.
func CustomerID(c *gin.Context) string {
	return ActorID(c)
}

func ActorID(c *gin.Context) string {
	return c.GetString(actorKey)
}

func (h HTTP) LimitActor(scope string, limit int) gin.HandlerFunc {
	return func(c *gin.Context) {
		if h.allow(c, scope, ActorID(c), limit) {
			c.Next()
		}
	}
}
