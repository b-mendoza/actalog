// Package main checks application code with the backend analyzers.
package main

import (
	"golang.org/x/tools/go/analysis/multichecker"

	"bedrock/lint/noemptyinterface"
	"bedrock/lint/nohiddentestsignal"
)

func main() {
	multichecker.Main(noemptyinterface.Analyzer, nohiddentestsignal.Analyzer)
}
