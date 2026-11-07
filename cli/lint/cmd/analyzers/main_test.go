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

	for _, testCase := range []struct {
		analyzer *analysis.Analyzer
		patterns []string
	}{
		{
			analyzer: httpclienttimeout.Analyzer,
			patterns: []string{"httpclienttimeout", "httpclienttimeoutnegative"},
		},
		{
			analyzer: httpservertimeout.Analyzer,
			patterns: []string{"httpservertimeout", "httpservertimeoutnegative"},
		},
		{
			analyzer: nodeferfunclit.Analyzer,
			patterns: []string{"nodeferfunclit", "nodeferfunclitnegative"},
		},
		{
			analyzer: noemptyinterface.Analyzer,
			patterns: []string{"noemptyinterface", "noemptyinterfacealiases", "noemptyinterfacenegative"},
		},
		{
			analyzer: noerrortextresponse.Analyzer,
			patterns: []string{"noerrortextresponse", "noerrortextresponsenegative"},
		},
		{
			analyzer: nohiddentestsignal.Analyzer,
			patterns: []string{"nohiddentestsignal", "nohiddentestsignalnegative"},
		},
		{
			analyzer: nolocalfunclit.Analyzer,
			patterns: []string{"nolocalfunclit", "nolocalfunclitnegative"},
		},
		{
			analyzer: nonillogger.Analyzer,
			patterns: []string{"nonillogger", "nonilloggernegative"},
		},
		{
			analyzer: nopanicvalue.Analyzer,
			patterns: []string{"nopanicvalue", "nopanicvaluenegative"},
		},
		{
			analyzer: nopartialrecordassert.Analyzer,
			patterns: []string{"nopartialrecordassert", "nopartialrecordassertnegative"},
		},
		{
			analyzer: noresponsewriterwrapper.Analyzer,
			patterns: []string{"noresponsewriterwrapper", "noresponsewriterwrappernegative"},
		},
		{
			analyzer: notestpackagevar.Analyzer,
			patterns: []string{"notestpackagevar", "notestpackagevarnegative"},
		},
		{
			analyzer: nourltext.Analyzer,
			patterns: []string{"nourltext", "nourltextnegative"},
		},
	} {
		t.Run(testCase.analyzer.Name, func(t *testing.T) {
			t.Parallel()

			dir, err := filepath.Abs(filepath.Join("..", "..", testCase.analyzer.Name, "testdata"))
			require.NoError(t, err)

			analysistest.Run(t, dir, testCase.analyzer, testCase.patterns...)
		})
	}
}
