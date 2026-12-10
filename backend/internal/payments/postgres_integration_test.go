package payments_test

import (
	"crypto/rand"
	"crypto/sha256"
	"errors"
	"fmt"
	"net/url"
	"os"
	"strings"
	"sync"
	"testing"

	"alvaerarouter/backend/internal/payments"
	"alvaerarouter/backend/internal/wallet"
	"alvaerarouter/backend/migrations"

	"gorm.io/driver/postgres"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
)

func integrationDB(t *testing.T) *gorm.DB {
	t.Helper()
	dsn := os.Getenv("PAYMENT_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("set PAYMENT_TEST_DATABASE_URL to run concurrent PostgreSQL payment tests")
	}
	root, err := gorm.Open(postgres.Open(dsn), &gorm.Config{Logger: logger.Default.LogMode(logger.Silent)})
	if err != nil {
		t.Fatal("test PostgreSQL connection failed")
	}
	rootPool, err := root.DB()
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { rootPool.Close() })

	// Buat skema unik agar tes tidak mengubah akun atau saldo aplikasi.
	schema := "wallet_test_" + strings.ToLower(rand.Text())
	if err := root.Exec("CREATE SCHEMA " + schema).Error; err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if err := root.Exec("DROP SCHEMA " + schema + " CASCADE").Error; err != nil {
			t.Error(err)
		}
	})
	u, err := url.Parse(dsn)
	if err != nil || u.Host == "" {
		t.Fatal("test connection must use a PostgreSQL URL with host")
	}
	query := u.Query()
	query.Set("search_path", schema)
	u.RawQuery = query.Encode()
	db, err := gorm.Open(postgres.Open(u.String()), &gorm.Config{Logger: logger.Default.LogMode(logger.Silent)})
	if err != nil {
		t.Fatal("test schema connection failed")
	}
	pool, err := db.DB()
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { pool.Close() })
	if err := migrations.Apply(t.Context(), db); err != nil {
		t.Fatal(err)
	}
	return db
}

func TestPostgresConcurrentPaymentCreditsOnce(t *testing.T) {
	db := integrationDB(t)
	const owner = "dcac0d5a-f992-4223-a2fc-9fa661ddc2b7"
	const other = "c7ab408b-6a39-45dc-ae63-ae2697851e12"
	for index, id := range []string{owner, other} {
		if err := db.Exec(`INSERT INTO users (id, name, email_normalized, password_hash, role)
			VALUES (?, 'Test', ?, 'fixture', 'customer')`, id, fmt.Sprintf("test%d@example.invalid", index)).Error; err != nil {
			t.Fatal(err)
		}
		if err := db.Exec("INSERT INTO wallets (user_id) VALUES (?)", id).Error; err != nil {
			t.Fatal(err)
		}
	}
	service := payments.Service{DB: db, Mode: payments.Stub, Gateway: payments.StubGateway{}}
	first, created, err := service.Create(t.Context(), owner, "create-one", 50_000)
	if err != nil || !created || first.Status != payments.Pending || first.ProviderPaymentID == nil {
		t.Fatalf("create failed: %+v %v", first, err)
	}
	replay, created, err := service.Create(t.Context(), owner, "create-one", 50_000)
	if err != nil || created || replay.ID != first.ID {
		t.Fatalf("create replay did not reuse order: %+v %v", replay, err)
	}
	if _, _, err := service.Create(t.Context(), owner, "create-one", 55_000); !errors.Is(err, payments.ErrConflict) {
		t.Fatalf("expected idempotency conflict, got %v", err)
	}
	if _, err := service.Topup(t.Context(), other, first.ID); !errors.Is(err, gorm.ErrRecordNotFound) {
		t.Fatalf("owner mismatch did not return not found: %v", err)
	}

	var group sync.WaitGroup
	for i := range 12 {
		group.Go(func() {
			id := fmt.Sprintf("test_%d", i%6)
			err := service.ProcessEvent(t.Context(), payments.Event{
				MessageID: id, Digest: sha256.Sum256([]byte(id)), Type: "payment.completed",
				OrderID: first.ID, PaymentID: *first.ProviderPaymentID,
				Status: payments.Completed, AmountIDR: &first.AmountIDR, Currency: "IDR",
			})
			if err != nil {
				t.Errorf("delivery failed: %v", err)
			}
		})
	}
	group.Wait()

	store := wallet.Store{DB: db}
	balance, err := store.Balance(t.Context(), owner)
	if err != nil || balance.BalanceMicroidr != 50_000*wallet.MicroidrPerIDR {
		t.Fatalf("wallet should be credited once: %+v %v", balance, err)
	}
	var count int64
	if err := db.Table("wallet_entries").Where("topup_id = ?", first.ID).Count(&count).Error; err != nil || count != 1 {
		t.Fatalf("expected one ledger row, got %d (%v)", count, err)
	}
	var eventCount int64
	if err := db.Table("payment_events").Count(&eventCount).Error; err != nil || eventCount != 6 {
		t.Fatalf("expected six unique messages, got %d (%v)", eventCount, err)
	}
}
