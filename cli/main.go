// Package main runs local recovery commands and the Actalog HTTP API.
package main

import (
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"syscall"
	"time"

	"go.opentelemetry.io/otel"

	"actalog/internal/bindings"
	"actalog/internal/config"
	"actalog/internal/httpx"
	"actalog/internal/pgsnapshot"
	"actalog/internal/recovery"
	"actalog/internal/snapshot"
	"actalog/internal/telemetry"
)

const (
	readHeaderTimeout       = 5 * time.Second
	gracefulShutdownTimeout = 10 * time.Second

	logKeyError = "error"
	logKeyAddr  = "addr"
)

func main() {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	code := dispatch(ctx, os.Args[1:], os.Stdout)
	stop()
	os.Exit(code)
}

func dispatch(ctx context.Context, args []string, output io.Writer) int {
	if len(args) == 0 {
		logger := slog.New(slog.NewJSONHandler(output, nil))
		slog.SetDefault(logger)
		if err := run(ctx, logger); err != nil {
			return 1
		}
		return 0
	}
	var result recovery.Result
	switch args[0] {
	case "snapshot", "rollback", "pg":
		result = runLocal(ctx, args)
	default:
		result = recovery.New("usage")
		result.Fail("INVALID_INPUT", errors.New("usage: actalog snapshot [--repo PATH], actalog rollback [--repo PATH] <id>, or actalog pg <snapshot|rollback> --url URL"))
	}
	encoder := json.NewEncoder(output)
	// Keep <, >, and & literal so agents read messages as written.
	encoder.SetEscapeHTML(false)
	if err := encoder.Encode(result); err != nil {
		return 1
	}
	if !result.OK {
		return 1
	}
	return 0
}

// run constructs clients and closes telemetry after the HTTP server stops.
func run(ctx context.Context, logger *slog.Logger) error {
	cfg, err := config.Load()
	if err != nil {
		logger.ErrorContext(ctx, "actalog stopped", slog.Any(logKeyError, err))
		return err
	}

	// Export failures stay local so a failed export cannot create another exported log.
	otel.SetErrorHandler(otel.ErrorHandlerFunc(func(err error) {
		logger.WarnContext(ctx, "could not export PostHog logs", slog.Any(logKeyError, err))
	}))
	runtime, err := telemetry.New(ctx, cfg.PostHogProjectToken, logger)
	if err != nil {
		logger.ErrorContext(ctx, "actalog stopped", slog.Any(logKeyError, err))
		return err
	}
	server := newServer(cfg, runtime.Logger)
	err = runHTTPServer(ctx, server, runtime.Logger)
	// A shutdown signal cancels ctx. Keep its values but not its cancellation,
	// so the exported log handlers still record the final records.
	stoppedCtx := context.WithoutCancel(ctx)
	if err != nil {
		runtime.Logger.ErrorContext(stoppedCtx, "actalog stopped", slog.Any(logKeyError, err))
	}
	shutdownErr := runtime.Shutdown()
	if shutdownErr != nil {
		logger.ErrorContext(stoppedCtx, "could not close PostHog telemetry", slog.Any(logKeyError, shutdownErr))
	}
	return errors.Join(err, shutdownErr)
}

func runHTTPServer(ctx context.Context, server *http.Server, logger *slog.Logger) error {
	serverErr := make(chan error, 1)
	go func() {
		logger.InfoContext(ctx, "actalog listening", slog.String(logKeyAddr, server.Addr))
		err := server.ListenAndServe()
		if errors.Is(err, http.ErrServerClosed) {
			err = nil
		}
		serverErr <- err
	}()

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

func newServer(cfg config.Config, logger *slog.Logger) *http.Server {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/health", func(w http.ResponseWriter, request *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		response := struct {
			Status string `json:"status"`
		}{Status: "reachable"}
		if err := json.NewEncoder(w).Encode(response); err != nil {
			logger.ErrorContext(request.Context(), "could not write JSON response", slog.Any(logKeyError, err))
		}
	})

	return &http.Server{
		Addr:              fmt.Sprintf(":%d", cfg.Port),
		Handler:           bindings.Inject(httpx.RequestLogger(logger)(httpx.CORS(mux))),
		ReadHeaderTimeout: readHeaderTimeout,
	}
}

func postgresCommand(ctx context.Context, args []string, cfg config.Local) recovery.Result {
	result := recovery.New("usage")
	result.Fail("INVALID_INPUT", errors.New("usage: actalog pg snapshot --url URL or actalog pg rollback --url URL <id>"))
	if len(args) == 0 {
		return result
	}
	flags := flag.NewFlagSet("pg", flag.ContinueOnError)
	flags.SetOutput(io.Discard)
	url := flags.String("url", "", "target database URL")
	if err := flags.Parse(args[1:]); err != nil {
		return result
	}
	switch {
	case args[0] == "snapshot" && flags.NArg() == 0:
		return pgsnapshot.Snapshot(ctx, *url, filepath.Join(cfg.DataDir, "postgres"))
	case args[0] == "rollback" && flags.NArg() == 1:
		return pgsnapshot.Rollback(ctx, *url, filepath.Join(cfg.DataDir, "postgres"), flags.Arg(0))
	default:
		return result
	}
}

func runLocal(ctx context.Context, args []string) recovery.Result {
	cfg, err := config.LoadLocal()
	if err != nil {
		result := recovery.New("usage")
		result.Fail("INVALID_INPUT", err)
		return result
	}
	switch args[0] {
	case "pg":
		return postgresCommand(ctx, args[1:], cfg)
	case "snapshot":
		return snapshotCommand(ctx, args[1:], cfg)
	default:
		return rollbackCommand(ctx, args[1:], cfg)
	}
}

func snapshotCommand(ctx context.Context, args []string, cfg config.Local) recovery.Result {
	flags := flag.NewFlagSet("snapshot", flag.ContinueOnError)
	flags.SetOutput(io.Discard)
	path := flags.String("repo", ".", "repository path")
	if err := flags.Parse(args); err != nil || flags.NArg() != 0 {
		result := recovery.New("usage")
		result.Fail("INVALID_INPUT", errors.New("usage: actalog snapshot [--repo PATH]"))
		return result
	}
	return snapshot.Snapshot(ctx, *path, cfg.DataDir)
}

func rollbackCommand(ctx context.Context, args []string, cfg config.Local) recovery.Result {
	flags := flag.NewFlagSet("rollback", flag.ContinueOnError)
	flags.SetOutput(io.Discard)
	path := flags.String("repo", ".", "repository path")
	if err := flags.Parse(args); err != nil || flags.NArg() != 1 {
		result := recovery.New("usage")
		result.Fail("INVALID_INPUT", errors.New("usage: actalog rollback [--repo PATH] <id>"))
		return result
	}
	return snapshot.Rollback(ctx, *path, cfg.DataDir, flags.Arg(0))
}
