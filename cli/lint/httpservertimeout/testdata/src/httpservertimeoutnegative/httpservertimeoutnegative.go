package httpservertimeoutnegative

import (
	web "net/http"
	"time"
)

type serverAlias = web.Server
type Server struct{ ReadTimeout time.Duration }

func servers(timeout time.Duration) {
	_ = &serverAlias{ReadHeaderTimeout: timeout, ReadTimeout: timeout, WriteTimeout: timeout, IdleTimeout: timeout}
	_ = Server{}
}
