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
		strings.Join([]string{host, "https://"}, ""),
		strings.Join([]string{1: "https://", host}, ""),
		host + ("https://" + host),
		strings.Join([]string{"https://example.test"}, ""),
		strings.Join([]string{}, "https://"),
	}
}

func callLocalFormatter(host string) string {
	render := fmt.Sprintf
	render = ignoreFormat
	return render("https://%s", host)
}

func callAddressedFormatter(host string) string {
	render := fmt.Sprintf
	resetFormatter(&render)
	return render("https://%s", host)
}

func callCapturedFormatter(host string) string {
	render := fmt.Sprintf
	call := func() string { return render("https://%s", host) }
	return call()
}

func assignFormatterInClosure(host string) string {
	var render func(string, ...any) string
	assign := func() { render = fmt.Sprintf }
	assign()
	return render("https://%s", host)
}

func callPackageFormatter(host string) string {
	packageFormatter = fmt.Sprintf
	return packageFormatter("https://%s", host)
}

var packageFormatter func(string, ...any) string

func resetFormatter(render *func(string, ...any) string) {
	*render = ignoreFormat
}

func ignoreFormat(string, ...any) string { return "not a URL" }

func formatWithoutValues() []string {
	render := fmt.Sprintf
	return []string{
		render("https://example.test"),
		render("https://example.test", []any{}...),
	}
}
