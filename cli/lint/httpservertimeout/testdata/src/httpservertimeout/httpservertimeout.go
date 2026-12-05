package httpservertimeout

import (
	web "net/http"
	"time"
)

type serverAlias = web.Server

var control = &web.Server{} // want "ReadHeaderTimeout" "ReadTimeout" "WriteTimeout.*http[.]ResponseController[.]SetWriteDeadline" "IdleTimeout"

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
