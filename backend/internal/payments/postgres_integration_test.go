package payments_test

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	"alvaerarouter/backend/internal/payments"
	"alvaerarouter/backend/internal/wallet"
	"alvaerarouter/backend/migrations"

	"github.com/gin-gonic/gin"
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

func TestPostgresSignedSandboxQRISCreditsGrossOnce(t *testing.T) {
	db := integrationDB(t)
	const owner = "6a03ac80-d958-4f1c-9c3c-6a0732680b28"
	const order = "15c9428b-6c9b-4b09-98a2-a85d5e329282"
	const payment = "sandbox-payment-fixture"
	for _, statement := range []struct {
		sql  string
		args []any
	}{
		{"INSERT INTO users (id, name, email_normalized, password_hash, role) VALUES (?, 'Test', 'qris@example.invalid', 'fixture', 'customer')", []any{owner}},
		{"INSERT INTO wallets (user_id) VALUES (?)", []any{owner}},
		{"INSERT INTO topups (id, user_id, mode, idempotency_key, amount_idr, status, provider_payment_id) VALUES (?, ?, 'sandbox', 'test-qris', 10000, 'pending', ?)", []any{order, owner, payment}},
	} {
		if err := db.Exec(statement.sql, statement.args...).Error; err != nil {
			t.Fatal(err)
		}
	}

	key := []byte("local-test-only-signing-key")
	gateway, err := payments.NewSumoPod(payments.SandboxConfig{
		APIKey: "fixture", SigningSecret: "whsec_" + base64.StdEncoding.EncodeToString(key),
		CheckoutOrigin: "https://sumo.sandbox.pymnt.global", CreateEnvelope: ".", CreatePaymentID: "payment_id",
		WebhookEventField: "event_type", WebhookEnvelope: "data", WebhookImplicitIDR: true,
	})
	if err != nil {
		t.Fatal(err)
	}
	router := gin.New()
	service := payments.Service{DB: db, Mode: payments.Sandbox}
	payments.HTTP{Service: service, SumoPod: gateway}.Mount(router.Group("/api/v1"))
	body := fmt.Sprintf(`{"event_type":"payment.completed","data":{"order_id":%q,"payment_id":%q,"amount":10000,"fee":370,"net_amount":9630,"status":"completed","payment_method":"qris"}}`, order, payment)

	for _, id := range []string{"msg_qris", "msg_qris", "msg_qris_resend"} {
		req := httptest.NewRequest(http.MethodPost, "/api/v1/webhooks/sumopod", strings.NewReader(body))
		timestamp := strconv.FormatInt(time.Now().Unix(), 10)
		mac := hmac.New(sha256.New, key)
		mac.Write([]byte(id + "." + timestamp + "." + body))
		req.Header.Set("Svix-Id", id)
		req.Header.Set("Svix-Timestamp", timestamp)
		req.Header.Set("Svix-Signature", "v1,"+base64.StdEncoding.EncodeToString(mac.Sum(nil)))
		res := httptest.NewRecorder()
		router.ServeHTTP(res, req)
		if res.Code != http.StatusNoContent {
			t.Fatalf("expected 204, got %d", res.Code)
		}
	}

	topup, err := service.Topup(t.Context(), owner, order)
	if err != nil || topup.Status != payments.Completed {
		t.Fatalf("expected a completed top up, got %s (%v)", topup.Status, err)
	}
	balance, err := (wallet.Store{DB: db}).Balance(t.Context(), owner)
	if err != nil || balance.BalanceMicroidr != 10_000*wallet.MicroidrPerIDR {
		t.Fatalf("expected a single gross credit: %+v (%v)", balance, err)
	}
	var count int64
	if err := db.Table("wallet_entries").Where("topup_id = ?", order).Count(&count).Error; err != nil || count != 1 {
		t.Fatalf("expected one ledger entry, got %d (%v)", count, err)
	}
}

type checkoutFunc func(context.Context, payments.Topup) (payments.Checkout, error)

func (f checkoutFunc) Create(ctx context.Context, order payments.Topup) (payments.Checkout, error) {
	return f(ctx, order)
}

func TestPostgresPaymentEarlyWebhookAndAmbiguousCreate(t *testing.T) {
	db := integrationDB(t)
	const owner = "dcac0d5a-f992-4223-a2fc-9fa661ddc2b7"
	if err := db.Exec("INSERT INTO users (id,name,email_normalized,password_hash,role) VALUES (?,'Test','early@example.invalid','fixture','customer')", owner).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Exec("INSERT INTO wallets (user_id) VALUES (?)", owner).Error; err != nil {
		t.Fatal(err)
	}
	service := payments.Service{DB: db, Mode: payments.Sandbox}
	calls := 0
	service.Gateway = checkoutFunc(func(ctx context.Context, order payments.Topup) (payments.Checkout, error) {
		calls++
		if order.AmountIDR == 20000 {
			return payments.Checkout{}, context.DeadlineExceeded
		}
		paymentID := "synthetic-early"
		event := payments.Event{
			MessageID: "wrong-amount", Digest: sha256.Sum256([]byte("wrong-amount")), Type: "payment.completed",
			Status: "completed", OrderID: order.ID, PaymentID: paymentID, Currency: "IDR",
		}
		wrong := order.AmountIDR + 1
		event.AmountIDR = &wrong
		if err := service.ProcessEvent(ctx, event); err != nil {
			return payments.Checkout{}, err
		}
		var outcome string
		if err := db.Raw("SELECT outcome FROM payment_events WHERE message_id=?", event.MessageID).Scan(&outcome).Error; err != nil || outcome != "needs_review" {
			t.Fatalf("mismatched amount should need review: %s (%v)", outcome, err)
		}
		event.AmountIDR = &order.AmountIDR
		event.Digest = sha256.Sum256([]byte("corrected"))
		if err := service.ProcessEvent(ctx, event); !errors.Is(err, payments.ErrDigestChanged) {
			t.Fatalf("same message id with changed digest: %v", err)
		}
		event.MessageID = "correct-amount"
		if err := service.ProcessEvent(ctx, event); err != nil {
			return payments.Checkout{}, err
		}
		checkoutURL := "https://checkout.example.invalid/demo"
		return payments.Checkout{PaymentID: &paymentID, URL: &checkoutURL}, nil
	})
	order, _, err := service.Create(t.Context(), owner, "early", 10000)
	if err != nil || order.Status != payments.Completed || order.CheckoutURL != nil {
		t.Fatalf("late checkout response changed a completed order: %s (%v)", order.Status, err)
	}
	if err := service.ProcessEvent(t.Context(), payments.Event{
		MessageID: "late-failure", Digest: sha256.Sum256([]byte("late-failure")), Type: "payment.failed",
		Status: "failed", OrderID: order.ID, PaymentID: *order.ProviderPaymentID, AmountIDR: &order.AmountIDR, Currency: "IDR",
	}); err != nil {
		t.Fatal(err)
	}
	current, err := service.Topup(t.Context(), owner, order.ID)
	if err != nil || current.Status != payments.Completed {
		t.Fatalf("late event changed completed order: %s (%v)", current.Status, err)
	}
	unknown, _, err := service.Create(t.Context(), owner, "timeout", 20000)
	if err != nil || unknown.Status != payments.Unknown {
		t.Fatalf("timeout must produce an ambiguous order: %s (%v)", unknown.Status, err)
	}
	replay, created, err := service.Create(t.Context(), owner, "timeout", 20000)
	if err != nil || created || replay.ID != unknown.ID || calls != 2 {
		t.Fatalf("timeout replay called upstream again: calls=%d (%v)", calls, err)
	}
	if err := wallet.CheckInvariants(t.Context(), db); err != nil {
		t.Fatal(err)
	}
}
