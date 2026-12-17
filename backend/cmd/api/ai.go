package main

import (
	"context"
	"encoding/hex"
	"errors"
	"log"
	"net"
	"net/url"
	"os"
	"time"

	"alvaerarouter/backend/internal/ai"
	"alvaerarouter/backend/internal/identity"

	"gorm.io/gorm"
)

func configuredAI(db *gorm.DB, auth identity.HTTP, origin, addr string) (ai.HTTP, error) {
	h := ai.HTTP{DB: db, Auth: auth, Mode: envOr("AI_MODE", "disabled")}
	switch h.Mode {
	case "disabled":
		return h, nil
	case "stub":
		if err := requireLocalStub(origin, addr); err != nil {
			return h, err
		}
	default:
		return h, errors.New("AI_MODE accepts disabled or stub")
	}
	keys := []struct {
		name  string
		value *[]byte
	}{
		{"AI_KEY_DIGEST_KEY", &h.KeyDigest},
		{"AI_FINGERPRINT_KEY", &h.FingerprintKey},
		{"AI_REPLAY_KEY", &h.ReplayKey},
	}
	used := map[string]bool{}
	csrf, _ := hex.DecodeString(os.Getenv("AUTH_CSRF_KEY"))
	used[string(csrf)] = true
	for _, entry := range keys {
		value, err := hex.DecodeString(os.Getenv(entry.name))
		if err != nil || len(value) != 32 || used[string(value)] {
			return h, errors.New(entry.name + " must be a distinct 32-byte key encoded in hex")
		}
		used[string(value)] = true
		*entry.value = value
	}
	return h, nil
}

func requireLocalStub(origin, addr string) error {
	site, err := url.Parse(origin)
	host, _, addrErr := net.SplitHostPort(addr)
	if err != nil || addrErr != nil || !isLoopback(host) || !isLoopback(site.Hostname()) {
		return errors.New("simulation requires loopback browser origin and listen address")
	}
	return nil
}

func runMaintenance(ctx context.Context, name string, action func(context.Context) error) {
	ticker := time.NewTicker(15 * time.Second)
	defer ticker.Stop()
	for {
		work, cancel := context.WithTimeout(ctx, 5*time.Second)
		err := action(work)
		cancel()
		if err != nil && ctx.Err() == nil {
			log.Printf("%s maintenance failed", name)
		}
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}
