package main

import (
	"bytes"
	"crypto/rand"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"strings"
	"sync"
	"testing"

	"alvaerarouter/backend/internal/ai"
	"alvaerarouter/backend/internal/dashboard"
	"alvaerarouter/backend/internal/httpapi"
	"alvaerarouter/backend/internal/identity"
	"alvaerarouter/backend/internal/payments"
	"alvaerarouter/backend/internal/wallet"
	"alvaerarouter/backend/internal/workload"
	"alvaerarouter/backend/migrations"

	"github.com/gin-gonic/gin"
	"github.com/redis/go-redis/v9"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
)

func setupMVP(t *testing.T) (*gorm.DB, *gin.Engine, workload.Service) {
	t.Helper()
	dsn, redisAddr := os.Getenv("PAYMENT_TEST_DATABASE_URL"), os.Getenv("MVP_TEST_REDIS_ADDR")
	if dsn == "" || redisAddr == "" {
		t.Skip("set PAYMENT_TEST_DATABASE_URL and MVP_TEST_REDIS_ADDR")
	}
	open := func(dsn string) *gorm.DB {
		db, err := gorm.Open(postgres.Open(dsn), &gorm.Config{Logger: logger.Default.LogMode(logger.Silent)})
		if err != nil {
			t.Fatalf("open PostgreSQL: %v", err)
		}
		pool, err := db.DB()
		if err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() { pool.Close() })
		return db
	}
	root := open(dsn)
	schema := "mvp_test_" + strings.ToLower(rand.Text())
	if err := root.Exec("CREATE SCHEMA " + schema).Error; err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if err := root.Exec("DROP SCHEMA " + schema + " CASCADE").Error; err != nil {
			t.Error(err)
		}
	})
	u, err := url.Parse(dsn)
	if err != nil {
		t.Fatal(err)
	}
	query := u.Query()
	query.Set("search_path", schema)
	u.RawQuery = query.Encode()
	db := open(u.String())
	if err := migrations.Apply(t.Context(), db); err != nil {
		t.Fatal(err)
	}
	if err := migrations.Apply(t.Context(), db); err != nil || !migrations.Ready(t.Context(), db) {
		t.Fatalf("repeat migration: %v", err)
	}
	cache := redis.NewClient(&redis.Options{Addr: redisAddr, DB: 15})
	t.Cleanup(func() { cache.Close() })
	if err := cache.Ping(t.Context()).Err(); err != nil {
		t.Fatal(err)
	}
	key := func() []byte { value := make([]byte, 32); rand.Read(value); return value }
	store := identity.PostgresStore{DB: db}
	for _, err := range []error{store.CreateAdmin(t.Context(), "Test Admin", "admin@example.test", "synthetic-admin-password"),
		store.CreateAdmin(t.Context(), "Other Admin", "operator@example.test", "synthetic-operator-password")} {
		if err != nil {
			t.Fatal(err)
		}
	}
	origin := "http://127.0.0.1:5173"
	auth := identity.HTTP{Service: identity.NewService(store, key()), Limiter: identity.RateLimiter{Client: cache}, Origin: origin}
	r := gin.New()
	api := r.Group("/api/v1", httpapi.RequestHeaders)
	auth.Mount(api)
	aiHTTP := ai.HTTP{DB: db, Auth: auth, Mode: "stub", KeyDigest: key(), FingerprintKey: key(), ReplayKey: key()}
	aiHTTP.MountDashboard(api)
	aiHTTP.MountGateway(r.Group("/v1", httpapi.RequestHeaders))
	containers := workload.Service{DB: db, Enabled: true}
	(workload.HTTP{Service: containers, Auth: auth}).Mount(api)
	(dashboard.HTTP{DB: db, Auth: auth}).Mount(api)
	payment := payments.Service{DB: db, Mode: payments.Stub, Gateway: payments.StubGateway{}, MinimumIDR: 10000, MaximumIDR: 1000000}
	(payments.HTTP{Service: payment, Wallet: wallet.Store{DB: db}, Auth: auth}).Mount(api)
	return db, r, containers
}

type testBrowser struct {
	cookie *http.Cookie
	csrf   string
	ip     string
}

func mvpRequest(r *gin.Engine, b testBrowser, method, path string, payload any, token, retry string) *httptest.ResponseRecorder {
	body, _ := json.Marshal(payload)
	req := httptest.NewRequest(method, path, bytes.NewReader(body))
	req.RemoteAddr = b.ip + ":12345"
	req.Header.Set("Origin", "http://127.0.0.1:5173")
	req.Header.Set("Content-Type", "application/json")
	if b.cookie != nil {
		req.AddCookie(b.cookie)
	}
	if b.csrf != "" {
		req.Header.Set("X-CSRF-Token", b.csrf)
	}
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	if retry != "" {
		req.Header.Set("Idempotency-Key", retry)
	}
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)
	return rec
}

func requireResponse(t *testing.T, got *httptest.ResponseRecorder, status int) map[string]json.RawMessage {
	t.Helper()
	if got.Code != status {
		t.Fatalf("expected status %d; got %d %s", status, got.Code, got.Body.String())
	}
	out := map[string]json.RawMessage{}
	if status != 204 {
		if err := json.Unmarshal(got.Body.Bytes(), &out); err != nil {
			t.Fatal(err)
		}
	}
	return out
}

func readData[T any](t *testing.T, response map[string]json.RawMessage) T {
	t.Helper()
	var current T
	if err := json.Unmarshal(response["data"], &current); err != nil {
		t.Fatal(err)
	}
	return current
}

func loginMVP(t *testing.T, r *gin.Engine, ip, email, password string, register bool) testBrowser {
	t.Helper()
	browser := testBrowser{ip: ip}
	if register {
		register := mvpRequest(r, browser, "POST", "/api/v1/auth/register", map[string]string{"email": email, "password": password, "name": "Demo account"}, "", "")
		requireResponse(t, register, 201)
	}
	login := mvpRequest(r, browser, "POST", "/api/v1/auth/login", map[string]string{"email": email, "password": password}, "", "")
	profile := readData[struct {
		CSRF string `json:"csrf_token"`
	}](t, requireResponse(t, login, 200))
	cookies := login.Result().Cookies()
	if len(cookies) != 1 || profile.CSRF == "" || !cookies[0].HttpOnly {
		t.Fatal("session cookie or CSRF missing")
	}
	browser.cookie, browser.csrf = cookies[0], profile.CSRF
	return browser
}

func TestMVPDemoFlows(t *testing.T) {
	db, r, worker := setupMVP(t)
	ip := func(n int) string { return fmt.Sprintf("198.18.%d.%d", int(randByte()), n) }
	admin := loginMVP(t, r, ip(1), "admin@example.test", "synthetic-admin-password", false)
	customer := loginMVP(t, r, ip(2), "a@example.test", "synthetic-customer-password", true)
	other := loginMVP(t, r, ip(3), "b@example.test", "synthetic-customer-password", true)
	call := func(browser testBrowser, method, path string, body any, key string, status int) map[string]json.RawMessage {
		t.Helper()
		return requireResponse(t, mvpRequest(r, browser, method, "/api/v1"+path, body, "", key), status)
	}
	type resource struct {
		ID, Secret, Status string
		ContainerID        string `json:"container_id"`
	}
	w := readData[wallet.Balance](t, call(customer, "GET", "/wallet", nil, "", 200))
	if w.BalanceMicroidr != 0 || w.ReservedMicroidr != 0 {
		t.Fatal("new wallet must be empty")
	}
	providerBody := map[string]any{"name": "Simulation", "adapter": "sumopod_ai", "enabled": true}
	call(customer, "POST", "/admin/providers", providerBody, "", 403)
	noCSRF := admin
	noCSRF.csrf = ""
	call(noCSRF, "POST", "/admin/providers", providerBody, "", 403)
	provider := readData[resource](t, call(admin, "POST", "/admin/providers", providerBody, "", 201))
	alias := readData[resource](t, call(admin, "POST", "/admin/models", map[string]string{"provider_id": provider.ID, "alias": "demo", "upstream_model": "demo-text"}, "", 201))
	pricePath := "/admin/models/" + alias.ID + "/prices"
	addPrice := func(rate string) {
		call(admin, "POST", pricePath, map[string]string{"input_microidr_per_million_tokens": rate, "output_microidr_per_million_tokens": rate}, "", 201)
	}
	addPrice("1000000")
	call(admin, "PATCH", "/admin/models/"+alias.ID, map[string]bool{"enabled": true}, "", 200)
	key := readData[resource](t, call(customer, "POST", "/api-keys", map[string]string{"name": "Demo key"}, "", 201))
	if key.Secret == "" {
		t.Fatal("secret missing on creation")
	}
	keyList := call(customer, "GET", "/api-keys", nil, "", 200)
	if bytes.Contains(keyList["data"], []byte(key.Secret)) {
		t.Fatal("secret leaked in list")
	}
	call(other, "DELETE", "/api-keys/"+key.ID, nil, "", 404)
	requireResponse(t, mvpRequest(r, customer, "GET", "/v1/models", nil, key.Secret, ""), 200)
	chat := map[string]any{"model": "demo", "messages": []map[string]string{{"role": "user", "content": "Hi"}}}
	requireResponse(t, mvpRequest(r, customer, "POST", "/v1/chat/completions", chat, key.Secret, "without-funds"), 402)
	order := readData[resource](t, call(customer, "POST", "/topups", map[string]string{"amount_idr": "10000"}, "fund-demo", 201))
	call(customer, "POST", "/topups/"+order.ID+"/simulate", nil, "", 204)
	call(customer, "POST", "/topups/"+order.ID+"/simulate", nil, "", 204)
	first := mvpRequest(r, customer, "POST", "/v1/chat/completions", chat, key.Secret, "same-chat")
	requireResponse(t, first, 200)
	usageID := first.Header().Get("X-Usage-Id")
	addPrice("2000000")
	replay := mvpRequest(r, customer, "POST", "/v1/chat/completions", chat, key.Secret, "same-chat")
	requireResponse(t, replay, 200)
	if replay.Body.String() != first.Body.String() || replay.Header().Get("X-Usage-Id") != usageID {
		t.Fatal("replay changed after activating new price")
	}
	second := mvpRequest(r, customer, "POST", "/v1/chat/completions", chat, key.Secret, "new-price")
	requireResponse(t, second, 200)
	type bill struct {
		Cost int64 `json:"cost_microidr,string"`
	}
	cost1 := readData[bill](t, call(customer, "GET", "/usage/"+usageID, nil, "", 200))
	cost2 := readData[bill](t, call(customer, "GET", "/usage/"+second.Header().Get("X-Usage-Id"), nil, "", 200))
	if cost1.Cost <= 0 || cost2.Cost != 2*cost1.Cost {
		t.Fatal("price snapshot mismatch")
	}
	call(other, "GET", "/usage/"+usageID, nil, "", 404)
	history := readData[[]wallet.Entry](t, call(customer, "GET", "/wallet/transactions", nil, "", 200))
	if len(history) != 3 || history[0].UsageID == nil || history[2].TopupID == nil {
		t.Fatal("unexpected wallet history")
	}
	addPrice("2297000000000")
	statuses := make(chan int, 2)
	var billing sync.WaitGroup
	for i := range 2 {
		billing.Go(func() {
			statuses <- mvpRequest(r, customer, "POST", "/v1/chat/completions", chat, key.Secret, fmt.Sprintf("contended-%d", i)).Code
		})
	}
	billing.Wait()
	statusA, statusB := <-statuses, <-statuses
	if !((statusA == 200 && statusB == 402) || (statusA == 402 && statusB == 200)) {
		t.Fatalf("concurrent reservations overspent or rejected available credit: %d/%d", statusA, statusB)
	}

	const interruptedHold int64 = 100
	var interrupted struct{ ID, UserID string }
	err := db.Transaction(func(tx *gorm.DB) error {
		// Seed the state a request leaves after dispatch and before settlement.
		if err := tx.Raw(`INSERT INTO ai_usage (user_id, api_key_id, model_id, price_id, alias, upstream_model, adapter,
			input_rate, output_rate, max_input_tokens, max_output_tokens, status, dispatched_at)
			SELECT user_id, api_key_id, model_id, price_id, alias, upstream_model, adapter,
			input_rate, output_rate, max_input_tokens, max_output_tokens, 'dispatched', now()-interval '2 minutes'
			FROM ai_usage WHERE id=? RETURNING id,user_id`, usageID).Scan(&interrupted).Error; err != nil {
			return err
		}
		if err := tx.Exec("INSERT INTO wallet_holds (usage_id,user_id,amount_microidr,state) VALUES (?,?,?,'active')",
			interrupted.ID, interrupted.UserID, interruptedHold).Error; err != nil {
			return err
		}
		return tx.Exec("UPDATE wallets SET reserved_microidr=reserved_microidr+? WHERE user_id=?",
			interruptedHold, interrupted.UserID).Error
	})
	if err != nil {
		t.Fatal(err)
	}
	if err := (ai.HTTP{DB: db}).Sweep(t.Context()); err != nil {
		t.Fatal(err)
	}
	if err := ai.ResolveUsage(t.Context(), db, interrupted.ID, "test-operator", "Synthetic interrupted dispatch", nil, nil); err != nil {
		t.Fatal(err)
	}
	var reviewCount int64
	if err := db.Table("audit_events").Where("target_id=? AND action='release_usage'", interrupted.ID).Count(&reviewCount).Error; err != nil || reviewCount != 1 {
		t.Fatalf("expected one review audit entry: %d (%v)", reviewCount, err)
	}
	call(customer, "DELETE", "/api-keys/"+key.ID, nil, "", 204)
	requireResponse(t, mvpRequest(r, customer, "POST", "/v1/chat/completions", chat, key.Secret, "same-chat"), 401)

	var wg sync.WaitGroup
	results := make(chan *httptest.ResponseRecorder, 4)
	for i := 0; i < 4; i++ {
		wg.Go(func() {
			results <- mvpRequest(r, customer, "POST", "/api/v1/containers", map[string]string{"name": "Logger", "template_id": "demo-logger"}, "", fmt.Sprintf("deploy-%d", i))
		})
	}
	wg.Wait()
	close(results)
	success, quota := 0, 0
	var deployed resource
	for response := range results {
		switch response.Code {
		case 202:
			success++
			deployed = readData[resource](t, requireResponse(t, response, 202))
		case 409:
			quota++
		default:
			t.Fatalf("unexpected deploy status %d: %s", response.Code, response.Body.String())
		}
	}
	if success != 2 || quota != 2 {
		t.Fatalf("container quota exceeded or rejected valid deploy: %d/%d", success, quota)
	}
	for i := 0; i < 2; i++ {
		if processed, err := worker.Step(t.Context()); !processed || err != nil {
			t.Fatalf("process queued operation: %v", err)
		}
	}
	path := "/containers/" + deployed.ContainerID
	call(other, "GET", path, nil, "", 404)
	call(other, "GET", path+"/logs", nil, "", 404)
	call(other, "GET", "/container-operations/"+deployed.ID, nil, "", 404)
	call(customer, "GET", path+"/logs", nil, "", 200)
	for _, action := range []string{"stop", "start", "restart", "delete"} {
		if action == "delete" {
			call(customer, "DELETE", path, nil, action, 202)
		} else {
			call(customer, "POST", path+"/actions", map[string]string{"action": action}, action, 202)
		}
		if processed, err := worker.Step(t.Context()); !processed || err != nil {
			t.Fatalf("process %s: %v", action, err)
		}
	}
	call(customer, "DELETE", path, nil, "delete", 200)
	call(customer, "GET", "/dashboard", nil, "", 200)
	var mismatch bool
	if err := db.Raw(`SELECT EXISTS(SELECT 1 FROM wallets w WHERE w.balance_microidr<>
		COALESCE((SELECT SUM(delta_microidr) FROM wallet_entries WHERE user_id=w.user_id),0) OR w.reserved_microidr<>0)`).Scan(&mismatch).Error; err != nil || mismatch {
		t.Fatalf("wallet invariant: %t, %v", mismatch, err)
	}
	call(customer, "POST", "/auth/logout", nil, "", 204)
	call(customer, "GET", "/me", nil, "", 401)
}

func randByte() byte {
	var random [1]byte
	rand.Read(random[:])
	return random[0]
}
