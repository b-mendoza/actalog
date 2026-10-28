package main

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/stretchr/testify/require"

	"bedrock/internal/bindings"
	"bedrock/internal/config"
	"bedrock/internal/httpx/header"
	"bedrock/internal/httpx/mediatype"
)

func TestRunReturnsInvalidConfiguration(t *testing.T) {
	t.Setenv("PORT", "0")
	t.Setenv("POSTHOG_PROJECT_TOKEN", "phc_synthetic_project_token")

	err := run(context.Background(), slog.New(slog.DiscardHandler))

	require.ErrorContains(t, err, "invalid configuration")
	require.ErrorContains(t, err, "Port")
}

func TestNewServerAppliesSettingsAndLogsRequests(t *testing.T) {
	t.Parallel()

	var logs bytes.Buffer
	server := newServer(config.Config{Port: 0}, slog.New(slog.NewJSONHandler(&logs, nil)), nil)

	require.Equal(t, ":0", server.Addr)
	require.Equal(t, readHeaderTimeout, server.ReadHeaderTimeout)

	request := httptest.NewRequest(http.MethodGet, "/api/health", http.NoBody)
	recorder := httptest.NewRecorder()
	server.Handler.ServeHTTP(recorder, request)

	require.Equal(t, http.StatusOK, recorder.Code)
	require.Equal(t, mediatype.JSON, recorder.Header().Get(header.ContentType))
	var response struct {
		Status string `json:"status"`
	}
	require.NoError(t, json.Unmarshal(recorder.Body.Bytes(), &response))
	require.Equal(t, "reachable", response.Status)

	type serverLogRecord struct {
		Message string `json:"msg"`
		Path    string `json:"path"`
		Status  int    `json:"status"`
	}

	var completionRecord serverLogRecord
	scanner := bufio.NewScanner(bytes.NewReader(logs.Bytes()))
	for scanner.Scan() {
		var record serverLogRecord
		require.NoError(t, json.Unmarshal(scanner.Bytes(), &record))
		if record.Message == "request completed" {
			completionRecord = record
			break
		}
	}
	require.NoError(t, scanner.Err())
	require.Equal(t, "request completed", completionRecord.Message)
	require.Equal(t, "/api/health", completionRecord.Path)
	require.Equal(t, http.StatusOK, completionRecord.Status)
}

func TestNewServerHandlesCORSPreflight(t *testing.T) {
	t.Parallel()

	server := newServer(config.Config{Port: 0}, slog.New(slog.DiscardHandler), nil)
	request := httptest.NewRequest(http.MethodOptions, "/api/health", http.NoBody)
	recorder := httptest.NewRecorder()
	server.Handler.ServeHTTP(recorder, request)

	require.Equal(t, http.StatusNoContent, recorder.Code)
	require.Equal(t, "*", recorder.Header().Get(header.AccessControlAllowOrigin))
	require.Contains(t, recorder.Header().Get(header.AccessControlAllowMethods), http.MethodOptions)
}

func TestRequestErrorLogsReceiveValidatedAnalyticsBindings(t *testing.T) {
	t.Parallel()
	logs := &contextLogHandler{Handler: slog.DiscardHandler}
	server := newServer(config.Config{}, slog.New(logs), nil)
	request := httptest.NewRequest(http.MethodGet, "/api/health", http.NoBody)
	request.Header.Set("X-POSTHOG-DISTINCT-ID", "browser-id")
	request.Header.Set("X-POSTHOG-SESSION-ID", "browser-session")

	require.Panics(t, func() {
		server.Handler.ServeHTTP(&panicResponseWriter{ResponseRecorder: httptest.NewRecorder()}, request)
	})

	require.Len(t, logs.errorBindings, 1)
	require.Equal(t, "browser-id", logs.errorBindings[0].PostHogDistinctID)
	require.Equal(t, "browser-session", logs.errorBindings[0].PostHogSessionID)
}

type contextLogHandler struct {
	slog.Handler
	errorBindings []bindings.Bindings
}

func (*contextLogHandler) Enabled(context.Context, slog.Level) bool { return true }

func (observer *contextLogHandler) Handle(ctx context.Context, record slog.Record) error {
	if record.Level >= slog.LevelError {
		requestBindings, _ := bindings.FromContext(ctx)
		observer.errorBindings = append(observer.errorBindings, requestBindings)
	}
	return nil
}

type panicResponseWriter struct{ *httptest.ResponseRecorder }

func (*panicResponseWriter) Write([]byte) (int, error) { panic("response write panic") }
