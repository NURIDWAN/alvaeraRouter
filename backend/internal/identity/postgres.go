package identity

import (
	"context"
	"errors"
	"time"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

type PostgresStore struct {
	DB *gorm.DB
}

type userRow struct {
	ID              string `gorm:"type:uuid;default:gen_random_uuid()"`
	Name            string
	EmailNormalized string
	PasswordHash    string
	Role            string
}

type sessionRow struct {
	ID          string `gorm:"type:uuid;default:gen_random_uuid()"`
	UserID      string
	TokenDigest []byte
	ExpiresAt   time.Time
	RevokedAt   *time.Time
}

type walletRow struct {
	UserID string
}

func (s PostgresStore) CreateCustomer(ctx context.Context, name, email, hash string) (Profile, error) {
	return s.createUser(ctx, name, email, hash, "customer")
}

func (s PostgresStore) createUser(ctx context.Context, name, email, hash, role string) (Profile, error) {
	user := userRow{Name: name, EmailNormalized: email, PasswordHash: hash, Role: role}

	// Jika pembuatan wallet gagal, transaksi membatalkan pembuatan akun juga.
	err := s.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		result := tx.Table("users").Clauses(clause.OnConflict{
			Columns: []clause.Column{{Name: "email_normalized"}}, DoNothing: true,
		}).Create(&user)
		if result.Error != nil {
			return result.Error
		}
		if result.RowsAffected == 0 {
			return ErrEmailTaken
		}
		if role == "customer" {
			return tx.Table("wallets").Create(&walletRow{UserID: user.ID}).Error
		}
		return nil
	})
	if err != nil {
		return Profile{}, err
	}
	return user.profile(), nil
}

func (s PostgresStore) FindCredentials(ctx context.Context, email string) (string, string, error) {
	var user userRow
	err := s.DB.WithContext(ctx).Table("users").Select("id, password_hash").Where("email_normalized = ?", email).Take(&user).Error
	return user.ID, user.PasswordHash, sessionLookupError(err)
}

func (s PostgresStore) RotateSession(ctx context.Context, userID string, previousDigest, digest []byte, expiresAt time.Time) (activeSession, error) {
	session := sessionRow{UserID: userID, TokenDigest: digest, ExpiresAt: expiresAt}
	var user userRow
	err := s.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := tx.Table("users").Select("id, name, email_normalized, role").Where("id = ?", userID).Take(&user).Error; err != nil {
			return sessionLookupError(err)
		}
		// Ganti token browser setelah login dan cabut sesi sebelumnya dalam commit yang sama.
		if len(previousDigest) > 0 {
			if err := tx.Table("sessions").Where("token_digest = ? AND revoked_at IS NULL", previousDigest).Update("revoked_at", gorm.Expr("now()")).Error; err != nil {
				return err
			}
		}
		return tx.Table("sessions").Create(&session).Error
	})
	return activeSession{ID: session.ID, Profile: user.profile()}, err
}

func (s PostgresStore) FindSession(ctx context.Context, digest []byte) (activeSession, error) {
	var result struct {
		SessionID       string
		ID              string
		Name            string
		EmailNormalized string
		Role            string
	}
	err := s.DB.WithContext(ctx).Table("sessions").
		Select("sessions.id AS session_id, users.id, users.name, users.email_normalized, users.role").
		Joins("JOIN users ON users.id = sessions.user_id").
		Where("sessions.token_digest = ? AND sessions.revoked_at IS NULL AND sessions.expires_at > now()", digest).
		Take(&result).Error
	return activeSession{ID: result.SessionID, Profile: Profile{ID: result.ID, Name: result.Name, Email: result.EmailNormalized, Role: result.Role}}, sessionLookupError(err)
}

func (s PostgresStore) RevokeSession(ctx context.Context, id string) error {
	return s.DB.WithContext(ctx).Table("sessions").Where("id = ? AND revoked_at IS NULL", id).
		Update("revoked_at", gorm.Expr("now()")).Error
}

func (u userRow) profile() Profile {
	return Profile{ID: u.ID, Name: u.Name, Email: u.EmailNormalized, Role: u.Role}
}

func sessionLookupError(err error) error {
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return ErrUnauthorized
	}
	return err
}
