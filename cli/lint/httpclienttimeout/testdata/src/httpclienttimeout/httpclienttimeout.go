package httpclienttimeout

import (
	"net/http"
	"time"
)

var zero http.Client // want "set a positive Timeout"

func fromGeneric[T interface{ http.Client }]() *T {
	return new(T) // want "set a positive Timeout"
}

func makeLiteral[T interface{ http.Client }]() T {
	return T{} // want "set a positive Timeout"
}

type clientPtr *http.Client

var elided = []clientPtr{{}}                       // want "set a positive Timeout"
var control = &http.Client{}                       // want "set a positive Timeout"
var initializedWithoutTimeout = new(http.Client{}) // want "set a positive Timeout"

func clients(transport http.RoundTripper) []*http.Client {
	return []*http.Client{
		&http.Client{},         // want "set a positive Timeout on this http\\.Client"
		{Transport: transport}, // want "set a positive Timeout on this http\\.Client"
		new(http.Client),       // want "set a positive Timeout on this http\\.Client"
	}
}

func nonpositiveClients() []*http.Client {
	const disabled = -time.Second
	return []*http.Client{
		{Timeout: 0},        // want "set a positive Timeout"
		{Timeout: disabled}, // want "set a positive Timeout"
	}
}
