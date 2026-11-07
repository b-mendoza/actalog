package httpservertimeoutnegative

import . "net/http"
import "time"

type serverAlias = Server
type localServer struct{ ReadTimeout time.Duration }
type definedServer Server

func servers(timeout time.Duration) {
	_ = Server{ReadHeaderTimeout: time.Second, ReadTimeout: time.Second, WriteTimeout: time.Second, IdleTimeout: time.Second}
	_ = &serverAlias{ReadHeaderTimeout: timeout, ReadTimeout: timeout, WriteTimeout: timeout, IdleTimeout: timeout}
	_ = []*Server{{ReadHeaderTimeout: time.Second, ReadTimeout: time.Second, WriteTimeout: time.Second, IdleTimeout: time.Second}}
	_ = localServer{}
	_ = definedServer{}
}
