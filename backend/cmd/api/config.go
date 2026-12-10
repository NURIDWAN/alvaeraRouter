package main

import (
	"encoding/hex"
	"errors"
	"net"
	"net/url"
	"os"
	"strings"
)

func postgresURL() (string, error) {
	if configured := os.Getenv("DATABASE_URL"); configured != "" {
		return configured, nil
	}
	password := os.Getenv("POSTGRES_PASSWORD")
	if password == "" {
		return "", errors.New("set POSTGRES_PASSWORD or DATABASE_URL")
	}
	// Bangun URL dengan net/url agar karakter khusus pada password di-escape.
	dsn := url.URL{
		Scheme:   "postgres",
		User:     url.UserPassword(envOr("POSTGRES_USER", "alvaerarouter"), password),
		Host:     net.JoinHostPort("127.0.0.1", envOr("POSTGRES_HOST_PORT", "5432")),
		Path:     "/" + envOr("POSTGRES_DB", "alvaerarouter"),
		RawQuery: "sslmode=disable&connect_timeout=3",
	}
	return dsn.String(), nil
}

func browserConfig() (origin string, csrfKey []byte, secure bool, err error) {
	origin = envOr("AUTH_ORIGIN", "http://127.0.0.1:5173")
	parsed, parseErr := url.Parse(origin)
	if parseErr != nil || parsed.Hostname() == "" || parsed.User != nil || parsed.Path != "" || parsed.ForceQuery || parsed.RawQuery != "" || strings.Contains(origin, "#") {
		return "", nil, false, errors.New("AUTH_ORIGIN must be a browser origin without trailing slash")
	}
	secure = parsed.Scheme == "https"
	if !secure && (parsed.Scheme != "http" || !isLoopback(parsed.Hostname())) {
		return "", nil, false, errors.New("AUTH_ORIGIN requires HTTPS outside loopback")
	}
	csrfKey, err = hex.DecodeString(os.Getenv("AUTH_CSRF_KEY"))
	if err != nil || len(csrfKey) != 32 {
		return "", nil, false, errors.New("AUTH_CSRF_KEY must be 32 random bytes encoded as 64 hex characters")
	}
	return origin, csrfKey, secure, nil
}

func isLoopback(host string) bool {
	ip := net.ParseIP(host)
	return host == "localhost" || (ip != nil && ip.IsLoopback())
}

func envOr(key, fallback string) string {
	if value := os.Getenv(key); value != "" {
		return value
	}
	return fallback
}
