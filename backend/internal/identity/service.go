package identity

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"errors"
	"time"
)

const SessionLifetime = 24 * time.Hour

var (
	ErrEmailTaken   = errors.New("email already registered")
	ErrUnauthorized = errors.New("invalid credentials or session")
	ErrBusy         = errors.New("password worker capacity reached")
	ErrInvalidCSRF  = errors.New("invalid csrf token")
)

type Profile struct {
	ID    string `json:"id"`
	Name  string `json:"name"`
	Email string `json:"email"`
	Role  string `json:"role"`
}

type SessionProfile struct {
	Profile
	CSRFToken string `json:"csrf_token"`
}

type activeSession struct {
	ID      string
	Profile Profile
}

type Store interface {
	CreateCustomer(ctx context.Context, name, email, hash string) (Profile, error)
	FindCredentials(ctx context.Context, email string) (userID, hash string, err error)
	RotateSession(ctx context.Context, userID string, previousDigest, digest []byte, expiresAt time.Time) (activeSession, error)
	FindSession(ctx context.Context, digest []byte) (activeSession, error)
	RevokeSession(ctx context.Context, id string) error
}

type Service struct {
	store     Store
	csrfKey   []byte
	dummyHash string
	hashSlots chan struct{}
}

func NewService(store Store, csrfKey []byte) *Service {
	return &Service{
		store:     store,
		csrfKey:   csrfKey,
		dummyHash: hashPassword(rand.Text()),
		hashSlots: make(chan struct{}, 4),
	}
}

func (s *Service) Register(ctx context.Context, name, email, password string) (Profile, error) {
	select {
	case s.hashSlots <- struct{}{}:
	default:
		return Profile{}, ErrBusy
	}
	hash := hashPassword(password)
	<-s.hashSlots
	return s.store.CreateCustomer(ctx, name, email, hash)
}

func (s *Service) Login(ctx context.Context, email, password, previousToken string) (SessionProfile, string, error) {
	userID, hash, err := s.store.FindCredentials(ctx, email)
	missing := errors.Is(err, ErrUnauthorized)
	if err != nil && !missing {
		return SessionProfile{}, "", err
	}
	if missing {
		// Tetap kerjakan Argon2 untuk email yang tidak terdaftar agar pola waktunya mirip.
		hash = s.dummyHash
	}
	select {
	case s.hashSlots <- struct{}{}:
	default:
		return SessionProfile{}, "", ErrBusy
	}
	passwordOK := verifyPassword(password, hash)
	<-s.hashSlots
	if missing || !passwordOK {
		return SessionProfile{}, "", ErrUnauthorized
	}

	raw := make([]byte, 32)
	rand.Read(raw)
	token := base64.RawURLEncoding.EncodeToString(raw)
	session, err := s.store.RotateSession(ctx, userID, tokenDigest(previousToken), tokenDigest(token), time.Now().UTC().Add(SessionLifetime))
	if err != nil {
		return SessionProfile{}, "", err
	}
	return s.sessionProfile(session), token, nil
}

func (s *Service) Authenticate(ctx context.Context, token string) (activeSession, error) {
	digest := tokenDigest(token)
	if digest == nil {
		return activeSession{}, ErrUnauthorized
	}
	return s.store.FindSession(ctx, digest)
}

func (s *Service) Logout(ctx context.Context, session activeSession, csrfToken string) error {
	if !s.validCSRF(session.ID, csrfToken) {
		return ErrInvalidCSRF
	}
	return s.store.RevokeSession(ctx, session.ID)
}

func (s *Service) sessionProfile(session activeSession) SessionProfile {
	return SessionProfile{Profile: session.Profile, CSRFToken: s.csrfToken(session.ID)}
}

func (s *Service) validCSRF(sessionID, token string) bool {
	return subtle.ConstantTimeCompare([]byte(token), []byte(s.csrfToken(sessionID))) == 1
}

func (s *Service) csrfToken(sessionID string) string {
	// Token CSRF terikat pada sesi sehingga bisa dikirim lagi oleh /me setelah refresh.
	mac := hmac.New(sha256.New, s.csrfKey)
	mac.Write([]byte(sessionID))
	return base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
}

func tokenDigest(token string) []byte {
	if len(token) != base64.RawURLEncoding.EncodedLen(32) {
		return nil
	}
	raw, err := base64.RawURLEncoding.Strict().DecodeString(token)
	if err != nil || len(raw) != 32 {
		return nil
	}
	// Database hanya menyimpan digest, sementara cookie menyimpan token acak mentah.
	digest := sha256.Sum256(raw)
	return digest[:]
}
