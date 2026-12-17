package main

import (
	"bufio"
	"context"
	"errors"
	"io"
	"os"
	"strings"
	"time"

	"alvaerarouter/backend/internal/identity"

	"gorm.io/gorm"
)

func createAdmin(db *gorm.DB) error {
	// Password is supplied by stdin so it does not appear in process arguments.
	info, err := os.Stdin.Stat()
	if err != nil {
		return err
	}
	if info.Mode()&os.ModeCharDevice != 0 {
		return errors.New("supply the admin password through redirected stdin")
	}
	line, err := bufio.NewReader(io.LimitReader(os.Stdin, 515)).ReadString('\n')
	if err != nil && !errors.Is(err, io.EOF) {
		return errors.New("failed to read admin password")
	}
	password := strings.TrimSuffix(strings.TrimSuffix(line, "\n"), "\r")
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	err = (identity.PostgresStore{DB: db}).CreateAdmin(ctx, os.Getenv("ADMIN_NAME"), os.Getenv("ADMIN_EMAIL"), password)
	if errors.Is(err, identity.ErrEmailTaken) {
		return errors.New("admin email is already registered")
	}
	return err
}
