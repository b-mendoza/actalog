package noresponsewriterwrappernegative

import (
	"net/http"
	"net/http/httptest"
)

type statusOnly struct{ writer http.ResponseWriter }

func (statusOnly) Status() int { return http.StatusOK }

type noField int

func (noField) WriteHeader(int) {}

type ResponseWriter struct{}
type lookalike struct{ ResponseWriter }

func (lookalike) Write([]byte) (int, error) { return 0, nil }

type report struct{ recorder *httptest.ResponseRecorder }

func (r report) Write() string { return r.recorder.Body.String() }
