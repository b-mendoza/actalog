// Package handler implements the HTTP endpoints for the Actalog API.
package handler

import (
	"encoding/json"
	"log/slog"
	"net/http"

	"bedrock/internal/httpx/header"
	"bedrock/internal/httpx/mediatype"
)

const logKeyError = "error"

// Handler owns the logger used by the health endpoint.
type Handler struct {
	logger *slog.Logger
}

type reachabilityResponse struct {
	Status string `json:"status"`
}

// New constructs the health handler with the caller's logger.
func New(logger *slog.Logger) *Handler {
	return &Handler{logger: logger}
}

// Reachability lets callers check that the backend HTTP API is reachable.
func (handler *Handler) Reachability(w http.ResponseWriter, request *http.Request) {
	w.Header().Set(header.ContentType, mediatype.JSON)
	w.WriteHeader(http.StatusOK)
	if err := json.NewEncoder(w).Encode(reachabilityResponse{Status: "reachable"}); err != nil {
		handler.logger.ErrorContext(request.Context(), "could not write JSON response", slog.Any(logKeyError, err))
	}
}
