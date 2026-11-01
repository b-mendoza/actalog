// Package main serves the Actalog HTTP API.
package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"go.opentelemetry.io/otel"

	"bedrock/internal/bindings"
	"bedrock/internal/config"
	"bedrock/internal/handler"
	"bedrock/internal/httpx"
	"bedrock/internal/telemetry"
)

const (
	readHeaderTimeout       = 5 * time.Second
	gracefulShutdownTimeout = 10 * time.Second
)

func main() {
	logger := slog.New(slog.NewJSONHandler(os.Stdout, nil))
	slog.SetDefault(logger)

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	err := run(ctx, logger)
	stop()
	if err != nil {
		os.Exit(1)
	}
}

// run constructs clients and closes telemetry after the HTTP server stops.
func run(ctx context.Context, logger *slog.Logger) error {
	cfg, err := config.Load()
	if err != nil {
		logger.Error("actalog stopped", "error", err)
		return err
	}

	// Export failures stay local so a failed export cannot create another exported log.
	otel.SetErrorHandler(otel.ErrorHandlerFunc(func(err error) {
		logger.Warn("could not export PostHog logs", "error", err)
	}))
	runtime, err := telemetry.New(ctx, cfg.PostHogProjectToken, logger)
	if err != nil {
		logger.Error("actalog stopped", "error", err)
		return err
	}
	server := newServer(cfg, runtime.Logger, runtime.Events)
	err = runHTTPServer(ctx, server, runtime.Logger)
	if err != nil {
		runtime.Logger.Error("actalog stopped", "error", err)
	}
	shutdownErr := runtime.Shutdown()
	if shutdownErr != nil {
		logger.Error("could not close PostHog telemetry", "error", shutdownErr)
	}
	return errors.Join(err, shutdownErr)
}

func runHTTPServer(ctx context.Context, server *http.Server, logger *slog.Logger) error {
	serverErr := make(chan error, 1)
	go serveHTTPServer(server, logger, serverErr)

	select {
	case err := <-serverErr:
		return err
	case <-ctx.Done():
		shutdownCtx, cancel := context.WithTimeout(context.Background(), gracefulShutdownTimeout)
		defer cancel()
		if err := server.Shutdown(shutdownCtx); err != nil {
			return err
		}
		return <-serverErr
	}
}

func serveHTTPServer(server *http.Server, logger *slog.Logger, serverErr chan error) {
	logger.Info("actalog listening", "addr", server.Addr)
	err := server.ListenAndServe()
	if errors.Is(err, http.ErrServerClosed) {
		err = nil
	}
	serverErr <- err
}

func newServer(cfg config.Config, logger *slog.Logger, events func(ctx context.Context, event string)) *http.Server {
	mux := http.NewServeMux()
	health := handler.New(logger)

	mux.HandleFunc("GET /api/health", health.Reachability)

	return &http.Server{
		Addr: fmt.Sprintf(":%d", cfg.Port),
		Handler: bindings.Inject(bindings.Bindings{
			Events: events,
		})(httpx.RequestLogger(logger)(httpx.CORS(mux))),
		ReadHeaderTimeout: readHeaderTimeout,
	}
}
