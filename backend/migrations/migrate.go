package migrations

import (
	"context"
	"embed"
	"fmt"

	"gorm.io/gorm"
)

//go:embed *.sql
var files embed.FS

// Apply mencatat versi dalam transaksi yang sama dengan perubahan skema.
// Advisory lock mencegah dua proses migrasi memilih versi yang sama.
func Apply(ctx context.Context, db *gorm.DB) error {
	return db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := tx.Exec("SELECT pg_advisory_xact_lock(853427001)").Error; err != nil {
			return err
		}
		if err := tx.Exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
			version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now()
		)`).Error; err != nil {
			return err
		}

		entries, err := files.ReadDir(".")
		if err != nil {
			return err
		}
		for _, entry := range entries {
			version := entry.Name()
			var applied bool
			if err := tx.Raw("SELECT EXISTS (SELECT 1 FROM schema_migrations WHERE version = ?)", version).Scan(&applied).Error; err != nil {
				return err
			}
			if applied {
				continue
			}
			sql, err := files.ReadFile(version)
			if err != nil {
				return err
			}
			// Jalankan file sebagai satu batch SQL tepercaya tanpa parameter.
			if err := tx.Exec(string(sql)).Error; err != nil {
				return fmt.Errorf("migration %s: %w", version, err)
			}
			if err := tx.Exec("INSERT INTO schema_migrations (version) VALUES (?)", version).Error; err != nil {
				return err
			}
		}
		return nil
	})
}

func Ready(ctx context.Context, db *gorm.DB) bool {
	entries, err := files.ReadDir(".")
	if err != nil {
		return false
	}
	for _, entry := range entries {
		var applied bool
		if db.WithContext(ctx).Raw("SELECT EXISTS (SELECT 1 FROM schema_migrations WHERE version = ?)", entry.Name()).Scan(&applied).Error != nil || !applied {
			return false
		}
	}
	return true
}
