// Package httpx provides CORS and request logging middleware.
package httpx

import "net/http"

const (
	corsAllowedOrigin  = "*"
	corsAllowedMethods = http.MethodGet + ", " + http.MethodPost + ", " + http.MethodOptions
)

// CORS applies a permissive, fixed cross-origin policy before dispatching requests.
func CORS(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", corsAllowedOrigin)
		w.Header().Set("Access-Control-Allow-Methods", corsAllowedMethods)
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type")
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}
