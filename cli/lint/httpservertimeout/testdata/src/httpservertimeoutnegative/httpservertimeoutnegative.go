package httpservertimeoutnegative

import . "net/http"
import "time"

type serverAlias = Server
type localServer struct{ ReadTimeout time.Duration }

func servers(timeout time.Duration) {
	_ = &serverAlias{ReadHeaderTimeout: timeout, ReadTimeout: timeout, WriteTimeout: timeout, IdleTimeout: timeout}
	_ = localServer{}
}
