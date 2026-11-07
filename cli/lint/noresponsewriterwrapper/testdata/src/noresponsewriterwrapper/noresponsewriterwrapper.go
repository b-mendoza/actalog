package noresponsewriterwrapper

import web "net/http"

type writerAlias = web.ResponseWriter

type embedded struct { // want "hand-written http.ResponseWriter wrapper"
	web.ResponseWriter
}

func (*embedded) WriteHeader(int) {}

type named struct { // want "hand-written http.ResponseWriter wrapper"
	writer writerAlias
}

func (named) Write([]byte) (int, error) { return 0, nil }

type both struct { // want "hand-written http.ResponseWriter wrapper"
	writer web.ResponseWriter
}

func (*both) WriteHeader(int) {}
func (*both) Write([]byte) (int, error) { return 0, nil }

type generic[T ~int] struct { // want "hand-written http.ResponseWriter wrapper"
	web.ResponseWriter
	value T
}

func (*generic[T]) WriteHeader(int) {}

type alias = embedded
