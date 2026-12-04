package noresponsewriterwrapper

import (
	web "net/http"
	"net/http/httptest"
)

type writerAlias = web.ResponseWriter

type embedded struct { // want "hand-written http.ResponseWriter wrapper"
	web.ResponseWriter
}

func (*embedded) WriteHeader(int) {}

type named[T ~int] struct { // want "hand-written http.ResponseWriter wrapper"
	writer writerAlias
	value  T
}

func (named[T]) Write([]byte) (int, error) { return 0, nil }

type alias = embedded

type extended interface {
	web.ResponseWriter
	Extra()
}

type wrapped struct{ extended } // want "hand-written http.ResponseWriter wrapper"

func (wrapped) WriteHeader(int) {}

type concrete struct{ web.ResponseWriter }

type doublyWrapped struct{ concrete } // want "hand-written http.ResponseWriter wrapper"

func (doublyWrapped) WriteHeader(int) {}

type recorderWrapper struct{ httptest.ResponseRecorder } // want "hand-written http.ResponseWriter wrapper"

func (*recorderWrapper) WriteHeader(int) {}

type wrongSignature struct{ web.ResponseWriter } // want "hand-written http.ResponseWriter wrapper"

func (wrongSignature) Write(string) {}

var (
	_ web.ResponseWriter = wrapped{}
	_ web.ResponseWriter = doublyWrapped{}
	_ web.ResponseWriter = (*recorderWrapper)(nil)
)
