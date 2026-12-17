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

func trustedProxies() ([]string, error) {
	configured := os.Getenv("TRUSTED_PROXY_CIDRS")
	if configured == "" {
		return nil, nil
	}
	var proxies []string
	for _, item := range strings.Split(configured, ",") {
		_, network, err := net.ParseCIDR(strings.TrimSpace(item))
		if err != nil {
			return nil, errors.New("TRUSTED_PROXY_CIDRS requires comma-separated CIDRs")
		}
		ones, _ := network.Mask.Size()
		if ones == 0 {
			return nil, errors.New("TRUSTED_PROXY_CIDRS must not trust all addresses")
		}
		proxies = append(proxies, network.String())
	}
	return proxies, nil
}
