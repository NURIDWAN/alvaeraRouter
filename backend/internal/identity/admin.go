package identity

import (
	"context"
	"errors"
	"strings"
	"unicode/utf8"
)

func (s PostgresStore) CreateAdmin(ctx context.Context, name, email, password string) error {
	name, email = strings.TrimSpace(name), normalizeEmail(email)
	if name == "" || !utf8.ValidString(name) || utf8.RuneCountInString(name) > 100 || strings.ContainsRune(name, 0) {
		return errors.New("admin name must contain 1–100 characters")
	}
	if !validEmail(email) || !validPassword(password) {
		return errors.New("invalid admin email or password")
	}
	_, err := s.createUser(ctx, name, email, hashPassword(password), "admin")
	return err
}
