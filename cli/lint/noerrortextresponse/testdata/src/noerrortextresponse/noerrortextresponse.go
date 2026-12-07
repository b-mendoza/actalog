package noerrortextresponse

import (
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
)

type errorResponse struct {
	Error string
}

func writeError(w http.ResponseWriter, status int, message string) {}

func writeJSON(w http.ResponseWriter, body errorResponse) {}

type pathError struct{}

func (*pathError) Error() string { return "private path" }

func responses(w http.ResponseWriter, err error, typed *pathError) {
	writeError(w, http.StatusNotFound, err.Error())                // want "send a fixed public message instead of this error text; parser and provider error text can contain private URLs and storage keys"
	writeError(w, http.StatusNotFound, "failed: "+typed.Error())   // want "send a fixed public message instead of this error text"
	writeJSON(w, errorResponse{Error: errors.Unwrap(err).Error()}) // want "send a fixed public message instead of this error text"
	_, _ = w.Write([]byte(err.Error()))                            // want "send a fixed public message instead of this error text"
}

func responseCalls(w http.ResponseWriter, err error) {
	write := http.Error
	write(w, err.Error(), http.StatusInternalServerError)      // want "send a fixed public message instead of this error text"
	_, _ = fmt.Fprint(w, err.Error())                          // want "send a fixed public message instead of this error text"
	http.Error(w, err.Error(), http.StatusInternalServerError) // want "send a fixed public message instead of this error text"
}

func concreteResponseWriter(w httptest.ResponseRecorder, err error) {
	_, _ = fmt.Fprint(&w, err.Error())  // want "send a fixed public message instead of this error text"
	_, _ = w.Write([]byte(err.Error())) // want "send a fixed public message instead of this error text"
}

func errorMethodCalls(w http.ResponseWriter, detail pathError) {
	http.Error(w, detail.Error(), http.StatusInternalServerError) // want "send a fixed public message instead of this error text"
}

func immediateResponseText(w http.ResponseWriter, err error) {
	http.Error(w, (func() string { return err.Error() })(), http.StatusInternalServerError) // want "send a fixed public message instead of this error text"
}

type responseText func() string

func convertedImmediateResponseText(w http.ResponseWriter, err error) {
	http.Error(w, responseText(func() string { return err.Error() })(), http.StatusInternalServerError) // want "send a fixed public message instead of this error text"
}

func writeCallbackText(w http.ResponseWriter, message func() string) {
	http.Error(w, message(), http.StatusInternalServerError)
}

func callbackResponseText(w http.ResponseWriter, err error) {
	writeCallbackText(w, func() string { return err.Error() })               // want "send a fixed public message instead of this error text"
	writeCallbackText(w, responseText(func() string { return err.Error() })) // want "send a fixed public message instead of this error text"
	writeCallbackText(w, func() (message string) {
		message = err.Error() // want "send a fixed public message instead of this error text"
		return
	})
}

func callbackWithReturnedVariable(w http.ResponseWriter, err error) {
	writeCallbackText(w, func() string {
		message := err.Error() // want "send a fixed public message instead of this error text"
		return message
	})
}

func callbackConvertedToTypeParameter[T ~func() string](w http.ResponseWriter, err error) {
	writeCallbackText(w, T(func() string { return err.Error() })) // want "send a fixed public message instead of this error text"
}

func callbackTextPair(message string) (string, string) { return message, "" }

func callbackWithReturnedTuple(w http.ResponseWriter, err error) {
	writeCallbackText(w, func() string {
		var message, suffix = callbackTextPair(err.Error()) // want "send a fixed public message instead of this error text"
		return message + suffix
	})
}

func runCallback(w http.ResponseWriter, callback func()) { callback() }

func responseInCallback(w http.ResponseWriter, err error) {
	runCallback(w, func() {
		http.Error(w, err.Error(), http.StatusInternalServerError) // want "send a fixed public message instead of this error text"
	})
}
