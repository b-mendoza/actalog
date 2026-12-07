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

func auditOnly(w http.ResponseWriter, err error) {
	writePublic(w, func() { fmt.Println(err.Error()) })
}

func writePublic(w http.ResponseWriter, audit func()) {
	audit()
	http.Error(w, "fixed", http.StatusInternalServerError)
}

func writeCallbackText(w http.ResponseWriter, message func() string) {
	http.Error(w, message(), http.StatusInternalServerError)
}

func callbackWithAudit(w http.ResponseWriter, err error) {
	writeCallbackText(w, func() string {
		fmt.Println(err.Error())
		return "fixed"
	})
}

func callbackWithNestedReturn(w http.ResponseWriter, err error) {
	writeCallbackText(w, func() string {
		auditText := func() string { return err.Error() }
		fmt.Println(auditText())
		return "fixed"
	})
}

func namedCallbackWithAudit(w http.ResponseWriter, err error) {
	write := writeCallbackText
	write(w, func() (message string) {
		fmt.Println(err.Error())
		return "fixed"
	})
}

func callbackWithAuditVariable(w http.ResponseWriter, err error) {
	writeCallbackText(w, func() string {
		detail := err.Error()
		fmt.Println(detail)
		return "fixed"
	})
}

func callbackWithPairedAuditVariable(w http.ResponseWriter, err error) {
	writeCallbackText(w, func() string {
		var message, detail = "fixed", err.Error()
		fmt.Println(detail)
		return message
	})
}

func pair() (int, string) { return 0, "" }

func consume(int, string) {}

func passTuple() { consume(pair()) }

type recorder struct{}

func (*recorder) Record(string) {}

type recorderWriter struct {
	bytes.Buffer
	*recorder
}

func (*recorderWriter) Header() http.Header { return nil }
func (*recorderWriter) WriteHeader(int)     {}

func record(w recorderWriter, err error) { w.Record(err.Error()) }

func recordPointer(w *recorderWriter, err error) { w.Record(err.Error()) }

func recordAudit(subject any, message string) {}

func auditWriter(w http.ResponseWriter, err error) { recordAudit(w, err.Error()) }
