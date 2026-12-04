package httpservertimeout

import (
	web "net/http"
	"time"
)

type serverAlias = web.Server
type serverPtr *web.Server

func makeLiteral[T interface{ web.Server }]() T {
	return T{} // want "ReadHeaderTimeout" "ReadTimeout" "WriteTimeout" "IdleTimeout"
}

var elided = []serverPtr{{}} // want "ReadHeaderTimeout" "ReadTimeout" "WriteTimeout" "IdleTimeout"
var control = &web.Server{}  // want "ReadHeaderTimeout" "ReadTimeout" "WriteTimeout" "IdleTimeout"

func servers() {
	_ = web.Server{}                                                                                          // want "ReadHeaderTimeout" "ReadTimeout" "WriteTimeout" "IdleTimeout"
	_ = []*serverAlias{{ReadHeaderTimeout: time.Second, ReadTimeout: time.Second, WriteTimeout: time.Second}} // want "IdleTimeout"
	const disabled = -time.Second
	_ = web.Server{
		ReadHeaderTimeout: 0,        // want "ReadHeaderTimeout"
		ReadTimeout:       disabled, // want "ReadTimeout"
		WriteTimeout:      time.Second,
		IdleTimeout:       time.Second,
	}
}
