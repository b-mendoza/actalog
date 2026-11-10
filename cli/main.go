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
	"slices"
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
	// Bound header reads so slow clients cannot hold connections open.
	readHeaderTimeout = 5 * time.Second
	// Bound body reads, including net/http's body drain after a handler returns.
	readTimeout = 30 * time.Second
	// Bound response writes to clients that stop reading.
	writeTimeout = 30 * time.Second
	// Release keep-alive connections that have no new request.
	idleTimeout             = 60 * time.Second
	gracefulShutdownTimeout = 10 * time.Second

	logKeyError = "error"
	logKeyAddr  = "addr"
)

type healthRuntime struct {
	logger   *slog.Logger
	shutdown func() error
}

type startupDependencies struct {
	newTelemetry func(context.Context, string, *slog.Logger) (healthRuntime, error)
	runHTTP      func(context.Context, *http.Server, *slog.Logger) error
}

func newHealthTelemetry(ctx context.Context, token string, logger *slog.Logger) (healthRuntime, error) {
	// Export failures stay local so a failed export cannot create another exported log.
	otel.SetErrorHandler(otel.ErrorHandlerFunc(func(err error) {
		logger.WarnContext(ctx, "could not export PostHog logs", slog.Any(logKeyError, err))
	}))
	runtime, err := telemetry.New(ctx, token, logger)
	if err != nil {
		return healthRuntime{}, err
	}
	return healthRuntime{logger: runtime.Logger, shutdown: runtime.Shutdown}, nil
}

func main() {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	code := dispatch(ctx, os.Args[1:], os.Stdout, startupDependencies{
		newTelemetry: newHealthTelemetry,
		runHTTP:      runHTTPServer,
	})
	stop()
	os.Exit(code)
}

func dispatch(ctx context.Context, args []string, output io.Writer, dependencies startupDependencies) int {
	if len(args) > 0 && args[0] == "--capture-owner" {
		return runCaptureOwner(ctx, args)
	}
	if len(args) == 1 && args[0] == "serve" {
		logger := slog.New(slog.NewJSONHandler(output, nil))
		if err := runHealth(ctx, logger, dependencies); err != nil {
			return 1
		}
		return 0
	}
	result := runLocal(ctx, args)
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

// runHealth constructs clients and closes telemetry after the HTTP server stops.
func runHealth(ctx context.Context, logger *slog.Logger, dependencies startupDependencies) error {
	cfg, err := config.LoadHealth()
	var runtime healthRuntime
	if err == nil {
		runtime, err = dependencies.newTelemetry(ctx, cfg.PostHogProjectToken, logger)
	}
	if err != nil {
		logger.ErrorContext(ctx, "actalog stopped", slog.Any(logKeyError, err))
		return err
	}
	server := newServer(cfg.Port, runtime.logger)
	err = dependencies.runHTTP(ctx, server, runtime.logger)
	// A shutdown signal cancels ctx. Keep its values but not its cancellation,
	// so the exported log handlers still record the final records.
	stoppedCtx := context.WithoutCancel(ctx)
	if err != nil {
		runtime.logger.ErrorContext(stoppedCtx, "actalog stopped", slog.Any(logKeyError, err))
	}
	shutdownErr := runtime.shutdown()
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

func newServer(port int, logger *slog.Logger) *http.Server {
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
		Addr:              fmt.Sprintf(":%d", port),
		Handler:           bindings.Inject(httpx.RequestLogger(logger)(httpx.CORS(mux))),
		ReadHeaderTimeout: readHeaderTimeout,
		ReadTimeout:       readTimeout,
		WriteTimeout:      writeTimeout,
		IdleTimeout:       idleTimeout,
	}
}

func usageResult() recovery.Result {
	return recovery.New("usage").Fail("INVALID_INPUT", errors.New("usage: actalog serve, actalog snapshot [--repo PATH], actalog rollback [--repo PATH] <id>, or actalog pg <snapshot|rollback> --url URL [<id>]"))
}

func runLocal(ctx context.Context, args []string) recovery.Result {
	if len(args) == 0 || !slices.Contains([]string{"snapshot", "rollback", "pg"}, args[0]) {
		return usageResult()
	}
	dataDir, err := config.LoadDataDir()
	if err != nil {
		return recovery.New("usage").Fail("INVALID_INPUT", err)
	}
	return runCommand(ctx, dataDir, args)
}

func runCommand(ctx context.Context, dataDir string, args []string) recovery.Result {
	command := args[0]
	args = args[1:]
	flagName, target := "repo", "."
	if command == "pg" {
		if len(args) == 0 {
			return usageResult()
		}
		command += " " + args[0]
		args = args[1:]
		flagName, target = "url", ""
	}
	flags := flag.NewFlagSet(command, flag.ContinueOnError)
	flags.SetOutput(io.Discard)
	flags.StringVar(&target, flagName, target, "target repository or database")
	if err := flags.Parse(args); err != nil {
		return usageResult()
	}
	// Case labels are <command>/<id count> signatures.
	switch fmt.Sprintf("%s/%d", command, flags.NArg()) {
	case "snapshot/0":
		return snapshot.Snapshot(ctx, target, dataDir)
	case "rollback/1":
		return snapshot.Rollback(ctx, target, dataDir, flags.Arg(0))
	case "pg snapshot/0":
		return pgsnapshot.Snapshot(ctx, target, filepath.Join(dataDir, "postgres"))
	case "pg rollback/1":
		return pgsnapshot.Rollback(ctx, target, filepath.Join(dataDir, "postgres"), flags.Arg(0))
	}
	return usageResult()
}
