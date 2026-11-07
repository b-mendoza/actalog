package httpservertimeout

import (
	web "net/http"
	"time"
)

type serverAlias = web.Server

func servers(timeout time.Duration) {
	_ = web.Server{} // want "ReadHeaderTimeout" "ReadTimeout" "WriteTimeout" "IdleTimeout"
	_ = &serverAlias{ReadHeaderTimeout: time.Second} // want "ReadTimeout" "WriteTimeout" "IdleTimeout"
	_ = []*web.Server{{ReadHeaderTimeout: time.Second, ReadTimeout: time.Second, WriteTimeout: time.Second}} // want "IdleTimeout"
	const disabled = -time.Second
	_ = web.Server{
		ReadHeaderTimeout: 0, // want "ReadHeaderTimeout"
		ReadTimeout: disabled, // want "ReadTimeout"
		WriteTimeout: time.Second - time.Second, // want "WriteTimeout"
		IdleTimeout: -1, // want "IdleTimeout"
	}
	_ = web.Server{ReadHeaderTimeout: timeout, ReadTimeout: time.Second, WriteTimeout: time.Second} // want "IdleTimeout"
}
