// Package main checks application code with the backend analyzers.
package main

import (
	"golang.org/x/tools/go/analysis/multichecker"

	"bedrock/lint/httpclienttimeout"
	"bedrock/lint/nodeferfunclit"
	"bedrock/lint/noemptyinterface"
	"bedrock/lint/noerrortextresponse"
	"bedrock/lint/nohiddentestsignal"
	"bedrock/lint/nolocalfunclit"
	"bedrock/lint/nonillogger"
	"bedrock/lint/nopanicvalue"
	"bedrock/lint/nopartialrecordassert"
	"bedrock/lint/notestpackagevar"
	"bedrock/lint/nourltext"
)

func main() {
	multichecker.Main(
		httpclienttimeout.Analyzer,
		nodeferfunclit.Analyzer,
		noemptyinterface.Analyzer,
		noerrortextresponse.Analyzer,
		nohiddentestsignal.Analyzer,
		nolocalfunclit.Analyzer,
		nonillogger.Analyzer,
		nopanicvalue.Analyzer,
		nopartialrecordassert.Analyzer,
		notestpackagevar.Analyzer,
		nourltext.Analyzer,
	)
}
