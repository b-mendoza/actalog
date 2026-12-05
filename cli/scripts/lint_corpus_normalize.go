// Package main converts multichecker JSON into one line per finding.
package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"strings"
)

type diagnostic struct {
	Position string `json:"posn"`
	Message  string `json:"message"`
}

var lineEscapes = strings.NewReplacer("\\", `\\`, "\t", `\t`, "\r", `\r`, "\n", `\n`)

func main() {
	if err := run(os.Args[1:]); err != nil {
		if _, writeErr := fmt.Fprintln(os.Stderr, err); writeErr != nil {
			os.Exit(1)
		}
		os.Exit(1)
	}
}

func run(paths []string) error {
	const pathCount = 3
	if len(paths) != pathCount {
		return errors.New("usage: normalize REPO GOROOT GOMODCACHE")
	}

	// GOROOT can be inside GOMODCACHE when Go downloads the toolchain.
	roots := strings.NewReplacer(
		paths[1]+"/", "$GOROOT/",
		paths[2]+"/", "$GOMODCACHE/",
		paths[0]+"/", "$REPO/",
	)
	return normalize(os.Stdin, os.Stdout, roots)
}

func normalize(input io.Reader, output io.Writer, roots *strings.Replacer) error {
	data, err := io.ReadAll(input)
	if err != nil {
		return err
	}
	var packages map[string]map[string]json.RawMessage
	if err := json.Unmarshal(data, &packages); err != nil {
		return err
	}
	for pkg, analyzers := range packages {
		for analyzer, report := range analyzers {
			if err := writeFindings(output, roots, analyzer, report); err != nil {
				return fmt.Errorf("%s: %s: %w", pkg, analyzer, err)
			}
		}
	}
	return nil
}

func writeFindings(output io.Writer, roots *strings.Replacer, analyzer string, report json.RawMessage) error {
	var findings []diagnostic
	// The driver can return an error object here with a successful process status.
	if err := json.Unmarshal(report, &findings); err != nil {
		return fmt.Errorf("expected a diagnostic list, got %s: %w", report, err)
	}
	for _, finding := range findings {
		position := lineEscapes.Replace(roots.Replace(finding.Position))
		message := lineEscapes.Replace(finding.Message)
		if _, err := fmt.Fprintf(output, "%s\t%s\t%s\n", analyzer, position, message); err != nil {
			return err
		}
	}
	return nil
}
