// Package main checks application code with the backend analyzers.
package main

import (
	"golang.org/x/tools/go/analysis/multichecker"

	"actalog/lint/httpclienttimeout"
	"actalog/lint/httpservertimeout"
	"actalog/lint/nodeferfunclit"
	"actalog/lint/noemptyinterface"
	"actalog/lint/noerrortextresponse"
	"actalog/lint/nohiddentestsignal"
	"actalog/lint/nolocalfunclit"
	"actalog/lint/nonillogger"
	"actalog/lint/nopanicvalue"
	"actalog/lint/nopartialrecordassert"
	"actalog/lint/noresponsewriterwrapper"
	"actalog/lint/notestpackagevar"
	"actalog/lint/nourltext"
)

func main() {
	multichecker.Main(
		httpclienttimeout.Analyzer,
		httpservertimeout.Analyzer,
		nodeferfunclit.Analyzer,
		noemptyinterface.Analyzer,
		noerrortextresponse.Analyzer,
		nohiddentestsignal.Analyzer,
		nolocalfunclit.Analyzer,
		nonillogger.Analyzer,
		nopanicvalue.Analyzer,
		nopartialrecordassert.Analyzer,
		noresponsewriterwrapper.Analyzer,
		notestpackagevar.Analyzer,
		nourltext.Analyzer,
	)
}
