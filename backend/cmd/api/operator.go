package main

import (
	"context"
	"errors"
	"fmt"
	"os"
	"strconv"
	"time"

	"alvaerarouter/backend/internal/ai"
	"alvaerarouter/backend/internal/wallet"

	"gorm.io/gorm"
)

func runOperator(db *gorm.DB, check bool, usageID string) error {
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	if check {
		if err := wallet.CheckInvariants(ctx, db); err != nil {
			return err
		}
		fmt.Println("Wallet ledger and active holds match.")
		return nil
	}
	var input, output *int
	switch os.Getenv("OPERATOR_ACTION") {
	case "release":
	case "settle":
		in, inErr := strconv.Atoi(os.Getenv("USAGE_INPUT_TOKENS"))
		out, outErr := strconv.Atoi(os.Getenv("USAGE_OUTPUT_TOKENS"))
		if inErr != nil || outErr != nil {
			return errors.New("settle requires numeric USAGE_INPUT_TOKENS and USAGE_OUTPUT_TOKENS")
		}
		input, output = &in, &out
	default:
		return errors.New("OPERATOR_ACTION must be release or settle")
	}
	if err := ai.ResolveUsage(ctx, db, usageID, os.Getenv("OPERATOR_ID"), os.Getenv("OPERATOR_REASON"), input, output); err != nil {
		return fmt.Errorf("usage review failed: %w", err)
	}
	fmt.Println("Usage review committed.")
	return nil
}
