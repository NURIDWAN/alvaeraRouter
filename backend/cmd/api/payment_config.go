package main

import (
	"errors"
	"math"
	"net"
	"net/url"
	"os"
	"strconv"

	"alvaerarouter/backend/internal/payments"
	"alvaerarouter/backend/internal/wallet"

	"gorm.io/gorm"
)

func paymentConfig(db *gorm.DB, origin, addr string) (payments.Service, *payments.SumoPod, error) {
	var config payments.Service
	min, minErr := strconv.ParseInt(envOr("PAYMENT_MIN_IDR", "10000"), 10, 64)
	max, maxErr := strconv.ParseInt(envOr("PAYMENT_MAX_IDR", "1000000"), 10, 64)
	if minErr != nil || maxErr != nil || min < 1 || max < min || max > math.MaxInt64/wallet.MicroidrPerIDR {
		return config, nil, errors.New("invalid PAYMENT_MIN_IDR or PAYMENT_MAX_IDR")
	}

	config = payments.Service{DB: db, Mode: envOr("PAYMENT_MODE", payments.Disabled), MinimumIDR: min, MaximumIDR: max}
	switch config.Mode {
	case payments.Disabled:
		return config, nil, nil
	case payments.Stub:
		host, _, err := net.SplitHostPort(addr)
		browser, parseErr := url.Parse(origin)
		if err != nil || parseErr != nil || !isLoopback(host) || !isLoopback(browser.Hostname()) {
			return config, nil, errors.New("payment stub requires a loopback HTTP_ADDR and AUTH_ORIGIN")
		}
		config.Gateway = payments.StubGateway{}
		return config, nil, nil
	case payments.Sandbox:
		implicit, err := strconv.ParseBool(envOr("SUMOPOD_WEBHOOK_IMPLICIT_IDR", "false"))
		if err != nil {
			return config, nil, errors.New("invalid SUMOPOD_WEBHOOK_IMPLICIT_IDR")
		}
		adapter, err := payments.NewSumoPod(payments.SandboxConfig{
			APIKey:             os.Getenv("SUMOPOD_PAYMENT_API_KEY"),
			SigningSecret:      os.Getenv("SUMOPOD_WEBHOOK_SECRET"),
			CheckoutOrigin:     os.Getenv("SUMOPOD_CHECKOUT_ORIGIN"),
			CreateEnvelope:     os.Getenv("SUMOPOD_CREATE_ENVELOPE"),
			CreatePaymentID:    os.Getenv("SUMOPOD_CREATE_PAYMENT_ID_FIELD"),
			WebhookEventField:  os.Getenv("SUMOPOD_WEBHOOK_EVENT_FIELD"),
			WebhookEnvelope:    os.Getenv("SUMOPOD_WEBHOOK_ENVELOPE"),
			WebhookImplicitIDR: implicit,
		})
		if err != nil {
			return config, nil, err
		}
		config.Gateway = adapter
		return config, adapter, nil
	default:
		return config, nil, errors.New("PAYMENT_MODE must be disabled, stub, or sandbox")
	}
}
