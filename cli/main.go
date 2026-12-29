// Package main runs snapshot and rollback commands, the private capture owner and the Actalog HTTP API.
package main

import (
	"context"
	"log/slog"
	"os"
	"os/signal"
	"syscall"

	"go.opentelemetry.io/otel"

	"actalog/internal/telemetry"
)

func main() {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	code := dispatch(ctx, os.Args[1:], os.Stdout, startupDependencies{
		newTelemetry: func(ctx context.Context, token string, logger *slog.Logger) (healthRuntime, error) {
			// Export failures stay local so a failed export cannot create another exported log.
			otel.SetErrorHandler(otel.ErrorHandlerFunc(func(err error) {
				logger.WarnContext(ctx, "could not export PostHog logs", slog.Any(logKeyError, err))
			}))
			runtime, err := telemetry.New(ctx, token, logger)
			if err != nil {
				return healthRuntime{}, err
			}
			return healthRuntime{logger: runtime.Logger, shutdown: runtime.Shutdown}, nil
		},
		runHTTP: runHTTPServer,
	})
	stop()
	os.Exit(code)
}
