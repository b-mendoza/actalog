package httpx_test

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"actalog/internal/httpx"
)

func requireCORSHeaders(t *testing.T, responseHeaders http.Header) {
	t.Helper()

	require.Equal(t, "*", responseHeaders.Get("Access-Control-Allow-Origin"))
	require.Equal(t, "GET, POST, OPTIONS", responseHeaders.Get("Access-Control-Allow-Methods"))
	require.Equal(t, "Content-Type", responseHeaders.Get("Access-Control-Allow-Headers"))
}

func TestCORSHandlesPreflightWithoutDelegating(t *testing.T) {
	t.Parallel()

	delegatedCalls := 0
	handler := httpx.CORS(http.HandlerFunc(func(http.ResponseWriter, *http.Request) {
		delegatedCalls++
	}))

	recorder := httptest.NewRecorder()
	request := httptest.NewRequest(http.MethodOptions, "/api/health", http.NoBody)

	handler.ServeHTTP(recorder, request)

	require.Equal(t, http.StatusNoContent, recorder.Code)
	requireCORSHeaders(t, recorder.Header())
	require.Zero(t, delegatedCalls)
}

func TestCORSAddsHeadersAndDelegatesNonPreflightRequests(t *testing.T) {
	t.Parallel()

	delegatedCalls := 0
	handler := httpx.CORS(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		delegatedCalls++
		assert.Equal(t, http.MethodPost, r.Method)
		w.WriteHeader(http.StatusAccepted)
	}))

	recorder := httptest.NewRecorder()
	request := httptest.NewRequest(http.MethodPost, "/api/health", http.NoBody)

	handler.ServeHTTP(recorder, request)

	require.Equal(t, http.StatusAccepted, recorder.Code)
	requireCORSHeaders(t, recorder.Header())
	require.Equal(t, 1, delegatedCalls)
}
