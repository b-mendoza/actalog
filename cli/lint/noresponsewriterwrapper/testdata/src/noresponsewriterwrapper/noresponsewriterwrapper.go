package noresponsewriterwrapper

import web "net/http"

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
