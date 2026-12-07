package nourltextnegative

import (
	"fmt"
	"strings"
)

const constantEndpoint = "https://" + "example.test"

func allowedText(name string, baseURL string) []string {
	return []string{
		constantEndpoint,
		baseURL + "/api/files",
		`<Result xmlns="http://example.test/doc">` + name,
		fmt.Sprintf("https://example.test"),
		fmt.Sprintf("https://example.test", []any{}...),
		fmt.Sprintf("file %s", name),
	}
}

func notASchemeJoin(host string) []string {
	return []string{
		"https:" + host + "//",
		strings.Join([]string{1: "https://", host}, ""),
		host + ("https://" + host),
	}
}

func printURL(host string) { fmt.Printf("https://%s", host) }
