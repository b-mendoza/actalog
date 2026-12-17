package main_test

import (
	"path/filepath"
	"testing"

	"github.com/stretchr/testify/require"
	"golang.org/x/tools/go/analysis"
	"golang.org/x/tools/go/analysis/analysistest"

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

func TestAnalyzers(t *testing.T) {
	t.Parallel()

	for _, analyzer := range []*analysis.Analyzer{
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
	} {
		t.Run(analyzer.Name, func(t *testing.T) {
			t.Parallel()

			dir, err := filepath.Abs(filepath.Join("..", "..", analyzer.Name, "testdata"))
			require.NoError(t, err)

			analysistest.Run(t, dir, analyzer, analyzer.Name, analyzer.Name+"negative")
		})
	}
}
