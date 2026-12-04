package nourltext

import (
	"fmt"
	"strings"
)

const secureScheme = "HTTPS://"

func joinedURLs(accountID string, path string) []string {
	return []string{
		"https://" + accountID + ".r2.cloudflarestorage.com", // want "build this URL with url.URL and set each part in its own field; joining URL text lets input change the scheme, host, or path"
		"http://example.test/" + path,                        // want "build this URL with url.URL and set each part in its own field"
		secureScheme + accountID,                             // want "build this URL with url.URL and set each part in its own field"
		fmt.Sprintf("https://%s.example.test", accountID),    // want "build this URL with url.URL and set each part in its own field"
	}
}

func equivalentURLJoins(host string) []string {
	render := fmt.Sprintf
	return []string{
		"https:" + ("//" + host),                     // want "build this URL with url.URL and set each part in its own field"
		("https:" + ("/" + ("/" + host))) + "/",      // want "build this URL with url.URL and set each part in its own field"
		render("https://%s", host),                   // want "build this URL with url.URL and set each part in its own field"
		strings.Join([]string{"https://", host}, ""), // want "build this URL with url.URL and set each part in its own field"
		( // want "build this URL with url.URL and set each part in its own field"
		"https://" + host) + "/items",
	}
}

func joinWithKeyedElements(host string) string {
	return strings.Join([]string{1: host, 0: "https://"}, "") // want "build this URL with url.URL and set each part in its own field"
}

func formatWithInitializedLocal(host string) string {
	var render = (fmt.Sprintf)
	return render("https://%s", host) // want "build this URL with url.URL and set each part in its own field"
}

func formatWithAssignedLocal(host string) string {
	var render func(string, ...any) string
	render = fmt.Sprintf
	return render("https://%s", host) // want "build this URL with url.URL and set each part in its own field"
}

func formatWithSpread(host string) string {
	render := fmt.Sprintf
	return render("https://%s", []any{host}...) // want "build this URL with url.URL and set each part in its own field"
}
