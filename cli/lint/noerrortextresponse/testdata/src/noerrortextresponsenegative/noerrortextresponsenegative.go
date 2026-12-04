package noerrortextresponsenegative

import (
	"bytes"
	"fmt"
	"log/slog"
	"net/http"
)

type validationResult struct{}

func (validationResult) Error() int { return 0 }

func writeError(w http.ResponseWriter, status int, message string) {}

func responses(w http.ResponseWriter, logger *slog.Logger, err error, result validationResult) string {
	writeError(w, http.StatusNotFound, "source file not found")
	writeError(w, result.Error(), "invalid request")
	logger.Error("could not inspect file", slog.Any("error", err))
	return err.Error()
}

func bufferWrites(w http.ResponseWriter, buffer *bytes.Buffer, err error) {
	_, _ = fmt.Fprint(buffer, err.Error())
	_, _ = fmt.Fprint(buffer, w, err.Error())
}

type publicMessage struct {
	Error func() string
}

func fieldCall(w http.ResponseWriter, message publicMessage) {
	http.Error(w, message.Error(), http.StatusBadRequest)
}
