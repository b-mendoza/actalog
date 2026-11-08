package noresponsewriterwrappernegative

import "net/http"

type statusOnly struct{ writer http.ResponseWriter }

func (statusOnly) Status() int { return http.StatusOK }

type localWriter interface {
	Write([]byte) (int, error)
}
type local struct{ writer localWriter }

func (local) Write([]byte) (int, error) { return 0, nil }

type noField struct{}

func (*noField) WriteHeader(int) {}

type ResponseWriter struct{}
type lookalike struct{ ResponseWriter }

func (lookalike) Write([]byte) (int, error) { return 0, nil }
