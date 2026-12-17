package httpx_test

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"actalog/internal/httpx"
)

func TestCORSResponsePolicy(t *testing.T) {
	t.Parallel()

	for _, testCase := range []struct {
		method             string
		wantStatus         int
		wantDelegatedCalls int
	}{
		{method: http.MethodOptions, wantStatus: http.StatusNoContent, wantDelegatedCalls: 0},
		{method: http.MethodPost, wantStatus: http.StatusAccepted, wantDelegatedCalls: 1},
	} {
		t.Run(testCase.method, func(t *testing.T) {
			t.Parallel()

			delegatedCalls := 0
			handler := httpx.CORS(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				delegatedCalls++
				assert.Equal(t, testCase.method, r.Method)
				w.WriteHeader(http.StatusAccepted)
			}))

			recorder := httptest.NewRecorder()
			request := httptest.NewRequest(testCase.method, "/api/health", http.NoBody)

			handler.ServeHTTP(recorder, request)

			require.Equal(t, testCase.wantStatus, recorder.Code)
			require.Equal(t, "*", recorder.Header().Get("Access-Control-Allow-Origin"))
			require.Equal(t, "GET, POST, OPTIONS", recorder.Header().Get("Access-Control-Allow-Methods"))
			require.Equal(t, "Content-Type", recorder.Header().Get("Access-Control-Allow-Headers"))
			require.Equal(t, testCase.wantDelegatedCalls, delegatedCalls)
		})
	}
}
