package noresponsewriterwrappernegative

import "net/http"

type embedded struct { http.ResponseWriter }
type named struct { writer http.ResponseWriter }
func (named) Status() int { return http.StatusOK }

type localWriter interface {
	Write([]byte) (int, error)
}
type local struct { writer localWriter }
func (local) Write([]byte) (int, error) { return 0, nil }

type noField struct{}
func (*noField) WriteHeader(int) {}

type ResponseWriter struct{}
type lookalike struct{ ResponseWriter }
func (lookalike) Write([]byte) (int, error) { return 0, nil }

type alias = http.ResponseWriter
