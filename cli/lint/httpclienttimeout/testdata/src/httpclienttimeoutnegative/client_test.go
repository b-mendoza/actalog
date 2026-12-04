package httpclienttimeoutnegative

import "net/http"

var zeroTestClient http.Client

func testClient(transport http.RoundTripper) *http.Client {
	return &http.Client{Transport: transport}
}
