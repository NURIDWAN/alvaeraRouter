package main

import (
	"context"
	"errors"
	"flag"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"syscall"
	"time"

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

func main() {
	migrate := flag.Bool("migrate", false, "apply database migrations and exit")
	admin := flag.Bool("create-admin", false, "create an admin from ADMIN_NAME, ADMIN_EMAIL and password on stdin")
	check := flag.Bool("check-wallet", false, "verify ledger and holds against wallet balances")
	review := flag.String("review-usage", "", "resolve a usage under review as an operator")
	flag.Parse()
	commands := 0
	for _, selected := range []bool{*migrate, *admin, *check, *review != ""} {
		if selected {
			commands++
		}
	}
	if commands > 1 {
		log.Fatal("choose one operator command")
	}
	if err := run(*migrate, *admin, *check, *review); err != nil {
		log.Fatal(err)
	}
}

func run(migrate, admin, check bool, review string) error {
	dsn, err := postgresURL()
	if err != nil {
		return err
	}
	db, err := gorm.Open(postgres.Open(dsn), &gorm.Config{
		DisableAutomaticPing: true,
		Logger:               logger.Default.LogMode(logger.Silent),
	})
	if err != nil {
		return errors.New("invalid PostgreSQL configuration")
	}
	pool, err := db.DB()
	if err != nil {
		return err
	}
	defer pool.Close()
	if migrate {
		ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
		defer cancel()
		return migrations.Apply(ctx, db)
	}

	if admin {
		return createAdmin(db)
	}

	if check || review != "" {
		return runOperator(db, check, review)
	}

	origin, csrfKey, secureCookie, err := browserConfig()
	if err != nil {
		return err
	}
	redisClient := redis.NewClient(&redis.Options{
		Addr:                  net.JoinHostPort(envOr("REDIS_HOST", "127.0.0.1"), envOr("REDIS_HOST_PORT", "6379")),
		Password:              os.Getenv("REDIS_PASSWORD"),
		DialTimeout:           time.Second,
		ReadTimeout:           time.Second,
		WriteTimeout:          time.Second,
		MaxRetries:            -1,
		ContextTimeoutEnabled: true,
	})
	defer redisClient.Close()

	addr := envOr("HTTP_ADDR", "127.0.0.1:8080")
	if port := os.Getenv("PORT"); port != "" && os.Getenv("HTTP_ADDR") == "" {
		addr = net.JoinHostPort("0.0.0.0", port)
	}
	paymentService, sumopod, err := paymentConfig(db, origin, addr)
	if err != nil {
		return err
	}

	router := gin.New()
	router.Use(gin.Recovery(), httpapi.SecurityHeaders, httpapi.BrowserCORS(origin))
	proxies, err := trustedProxies()
	if err != nil {
		return err
	}
	if err := router.SetTrustedProxies(proxies); err != nil {
		return err
	}
	if staticDir := os.Getenv("STATIC_DIR"); staticDir != "" {
		index := filepath.Join(staticDir, "index.html")
		if info, err := os.Stat(index); err != nil || !info.Mode().IsRegular() {
			return errors.New("STATIC_DIR must contain a built index.html")
		}
		router.StaticFile("/", index)
		router.StaticFS("/assets", gin.Dir(filepath.Join(staticDir, "assets"), false))
	}
	router.GET("/healthz", func(c *gin.Context) {
		c.Header("Cache-Control", "no-store")
		c.JSON(http.StatusOK, gin.H{"status": "ok"})
	})
	router.GET("/readyz", func(c *gin.Context) {
		c.Header("Cache-Control", "no-store")
		ctx, cancel := context.WithTimeout(c.Request.Context(), 2*time.Second)
		defer cancel()
		if !migrations.Ready(ctx, db) {
			c.JSON(http.StatusServiceUnavailable, gin.H{"status": "not_ready"})
			return
		}
		c.JSON(http.StatusOK, gin.H{"status": "ready"})
	})

	auth := identity.HTTP{
		Service:      identity.NewService(identity.PostgresStore{DB: db}, csrfKey),
		Limiter:      identity.RateLimiter{Client: redisClient},
		Origin:       origin,
		SecureCookie: secureCookie,
	}
	api := router.Group("/api/v1", httpapi.RequestHeaders)
	auth.Mount(api)
	(dashboard.HTTP{DB: db, Auth: auth}).Mount(api)
	aiHTTP, err := configuredAI(db, auth, origin, addr)
	if err != nil {
		return err
	}
	aiHTTP.MountDashboard(api)
	aiHTTP.MountGateway(router.Group("/v1", httpapi.RequestHeaders))
	containerMode := envOr("CONTAINER_MODE", "disabled")
	if containerMode != "disabled" && containerMode != "stub" {
		return errors.New("CONTAINER_MODE accepts disabled or stub")
	}
	if aiHTTP.Mode == "stub" || containerMode == "stub" {
		if err := requireLocalStub(origin, addr); err != nil {
			return err
		}
		if paymentService.Mode != payments.Stub {
			return errors.New("AI and container simulation require PAYMENT_MODE=stub")
		}
		modeCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		err := paymentService.BindMode(modeCtx)
		cancel()
		if err != nil {
			return errors.New("simulation requires a migrated database reserved for stub mode")
		}
	}
	containerService := workload.Service{DB: db, Enabled: containerMode == "stub"}
	(workload.HTTP{Service: containerService, Auth: auth}).Mount(api)
	paymentHTTP := payments.HTTP{
		Service: paymentService, Wallet: wallet.Store{DB: db}, Auth: auth, SumoPod: sumopod,
	}
	if secret := os.Getenv("SUMOPOD_WEBHOOK_SECRET"); paymentService.Mode == payments.Disabled && secret != "" {
		probe, err := payments.NewWebhookProbe(secret)
		if err != nil {
			return err
		}
		paymentHTTP.WebhookProbe = probe
	}
	paymentHTTP.Mount(api)

	server := &http.Server{
		Addr:              addr,
		Handler:           router,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       10 * time.Second,
		WriteTimeout:      20 * time.Second,
		IdleTimeout:       60 * time.Second,
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	if aiHTTP.Mode == "stub" {
		go runMaintenance(ctx, "ai", aiHTTP.Sweep)
	}
	if containerService.Enabled {
		go runContainerWorker(ctx, containerService)
	}

	listener, err := net.Listen("tcp", addr)
	if err != nil {
		return err
	}
	log.Printf("HTTP server listening on %s", listener.Addr())

	serverErr := make(chan error, 1)
	go func() {
		serverErr <- server.Serve(listener)
	}()

	select {
	case err := <-serverErr:
		if !errors.Is(err, http.ErrServerClosed) {
			return err
		}
		return nil
	case <-ctx.Done():
		stop()
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		return server.Shutdown(shutdownCtx)
	}
}
