package main

import (
	"context"
	"log"
	"time"

	"alvaerarouter/backend/internal/workload"
)

func runContainerWorker(ctx context.Context, service workload.Service) {
	ticker := time.NewTicker(time.Second)
	defer ticker.Stop()
	for ctx.Err() == nil {
		work, cancel := context.WithTimeout(ctx, 4*time.Second)
		processed, err := service.Step(work)
		cancel()
		if err != nil && ctx.Err() == nil {
			log.Print("container worker failed")
		}
		if processed {
			continue
		}
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}
