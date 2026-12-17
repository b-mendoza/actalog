package bindings_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"actalog/internal/bindings"
)

func TestInjectProvidesExactBindingsToNextHandlerAndPreservesContextValues(t *testing.T) {
	t.Parallel()

	type contextKey struct{}
	key := contextKey{}
	const wantValue = "request-id"

	request := httptest.NewRequest(http.MethodGet, "/", http.NoBody)
	request.Header.Set("X-POSTHOG-DISTINCT-ID", "anonymous-browser-id")
	request.Header.Set("X-POSTHOG-SESSION-ID", "anonymous-session-id")
	request = request.WithContext(context.WithValue(request.Context(), key, wantValue))

	called := false
	handler := bindings.Inject(http.HandlerFunc(func(_ http.ResponseWriter, r *http.Request) {
		called = true
		assert.Equal(t, wantValue, r.Context().Value(key))

		gotBindings, ok := bindings.FromContext(r.Context())
		assert.True(t, ok)
		assert.Equal(t, "anonymous-browser-id", gotBindings.PostHogDistinctID)
		assert.Equal(t, "anonymous-session-id", gotBindings.PostHogSessionID)
	}))

	handler.ServeHTTP(httptest.NewRecorder(), request)

	require.True(t, called)
}

func TestInjectValidatesAnalyticsHeadersWithoutRejectingRequests(t *testing.T) {
	t.Parallel()

	maxValidID := " " + strings.Repeat("a", 198) + "~"

	for _, testCase := range []struct {
		name           string
		distinctID     string
		sessionID      string
		wantDistinctID string
		wantSessionID  string
	}{
		{
			name:           "valid printable ASCII boundaries and maximum length",
			distinctID:     maxValidID,
			sessionID:      "anonymous-session-id",
			wantDistinctID: maxValidID,
			wantSessionID:  "anonymous-session-id",
		},
		{
			name:          "too long",
			distinctID:    strings.Repeat("a", 201),
			sessionID:     "anonymous-session-id",
			wantSessionID: "anonymous-session-id",
		},
		{
			name:           "control character",
			distinctID:     "anonymous-browser-id",
			sessionID:      "id\x1fvalue",
			wantDistinctID: "anonymous-browser-id",
		},
		{
			name:          "delete character",
			distinctID:    "id\x7f",
			sessionID:     "anonymous-session-id",
			wantSessionID: "anonymous-session-id",
		},
		{
			name:           "non ASCII",
			distinctID:     "anonymous-browser-id",
			sessionID:      "id-é",
			wantDistinctID: "anonymous-browser-id",
		},
	} {
		t.Run(testCase.name, func(t *testing.T) {
			t.Parallel()

			request := httptest.NewRequest(http.MethodGet, "/api/health", http.NoBody)
			request.Header.Set("X-POSTHOG-DISTINCT-ID", testCase.distinctID)
			request.Header.Set("X-POSTHOG-SESSION-ID", testCase.sessionID)
			handler := bindings.Inject(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				got, ok := bindings.FromContext(r.Context())
				assert.True(t, ok)
				assert.Equal(t, testCase.wantDistinctID, got.PostHogDistinctID)
				assert.Equal(t, testCase.wantSessionID, got.PostHogSessionID)
				w.WriteHeader(http.StatusCreated)
			}))
			response := httptest.NewRecorder()

			handler.ServeHTTP(response, request)

			assert.Equal(t, http.StatusCreated, response.Code)
		})
	}
}
