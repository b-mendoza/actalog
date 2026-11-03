package nourltext_test

import (
	"testing"

	"golang.org/x/tools/go/analysis/analysistest"

	"bedrock/lint/nourltext"
)

func TestAnalyzer(t *testing.T) {
	t.Parallel()

	analysistest.Run(
		t,
		analysistest.TestData(),
		nourltext.Analyzer,
		"nourltext",
		"nourltextnegative",
	)
}
