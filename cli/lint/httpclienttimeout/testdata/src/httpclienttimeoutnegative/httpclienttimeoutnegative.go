package httpclienttimeoutnegative

import (
	"net/http"
	"time"
)

type Client struct{}

var initialized = new(http.Client{Timeout: 100})

var clientPointer *http.Client
var explicitlyInitialized http.Client = http.Client{Timeout: time.Second}
var _ http.Client

func configuredClient(timeout time.Duration) *http.Client {
	return &http.Client{Timeout: timeout}
}

type clientPtr *http.Client

var positional = []clientPtr{{nil, nil, nil, time.Second}}
var positionalPlainPointer = []*http.Client{{nil, nil, nil, time.Second}}

func clients(transport http.RoundTripper) (*http.Client, Client, *Client) {
	return &http.Client{Transport: transport, Timeout: time.Second}, Client{}, new(Client)
}
