package identity

import (
	"bytes"
	"context"
	"encoding/base64"
	"errors"
	"testing"
)

func TestPasswordHashUsesUniqueSalt(t *testing.T) {
	const password = "a unique test password"
	first, second := hashPassword(password), hashPassword(password)
	if first == second || !verifyPassword(password, first) || !verifyPassword(password, second) {
		t.Fatal("expected distinct hashes that both verify")
	}
	if verifyPassword("incorrect password", first) || verifyPassword(password, "$argon2id$malformed") {
		t.Fatal("unexpected acceptance of invalid password or hash")
	}
}

func TestSessionTokenStoredAsDigest(t *testing.T) {
	raw := bytes.Repeat([]byte{5}, 32)
	token := base64.RawURLEncoding.EncodeToString(raw)
	digest := tokenDigest(token)
	if len(digest) != 32 || bytes.Equal(digest, raw) || !bytes.Equal(digest, tokenDigest(token)) {
		t.Fatal("expected a stable 32-byte digest distinct from the token")
	}
	if tokenDigest("bad-token") != nil {
		t.Fatal("malformed token should be rejected")
	}
}

type revokeStore struct {
	Store
	revokedID string
}

func (s *revokeStore) RevokeSession(_ context.Context, id string) error {
	s.revokedID = id
	return nil
}

func TestLogoutRequiresCSRFForCurrentSession(t *testing.T) {
	store := &revokeStore{}
	svc := &Service{store: store, csrfKey: bytes.Repeat([]byte{7}, 32)}
	session := activeSession{ID: "current"}

	err := svc.Logout(t.Context(), session, svc.csrfToken("old"))
	if !errors.Is(err, ErrInvalidCSRF) || store.revokedID != "" {
		t.Fatal("token dari sesi lain tidak boleh mencabut sesi aktif")
	}
	if err := svc.Logout(t.Context(), session, svc.csrfToken(session.ID)); err != nil || store.revokedID != session.ID {
		t.Fatalf("expected current session to be revoked, got %v", err)
	}
}
