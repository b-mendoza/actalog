package httpclienttimeoutnegative

import (
	"net/http"
	"time"
)

type Client struct{}

var initialized = new(http.Client{Timeout: 100})

func clients(transport http.RoundTripper) (*http.Client, Client, *Client) {
	return &http.Client{Transport: transport, Timeout: time.Second}, Client{}, new(Client)
}
