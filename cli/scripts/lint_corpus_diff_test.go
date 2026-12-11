package main_test

import (
	"io/fs"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

const (
	corpusTaskName     = "lint:analyzers:diff"
	corpusTaskExitCode = 201
	corpusAnalyzerPath = "lint/cmd/analyzers/main.go"
	corpusMarkerName   = "actalogCorpusMarker"
	corpusWantDiff     = "--- base\n+++ head\n@@ -0,0 +1 @@\n+corpusmarker\t$REPO/cli/sample/sample_test.go:3:6\ttest-only marker\n"
	corpusWantSummary  = "Findings: base 0, head 1\nAnalyzer\tAdded\tRemoved\ncorpusmarker\t1\t0\nFindings differ.\n"

	corpusAnalyzerSource = `package main

import (
	"go/ast"

	"golang.org/x/tools/go/analysis"
	"golang.org/x/tools/go/analysis/multichecker"
)

func main() {
	multichecker.Main(&analysis.Analyzer{
		Name: "corpusmarker",
		Doc:  "reports the fixture marker function",
		Run: func(pass *analysis.Pass) (any, error) {
			for _, file := range pass.Files {
				for _, decl := range file.Decls {
					fn, ok := decl.(*ast.FuncDecl)
					if ok && fn.Name.Name == "noMatchingFunction" {
						pass.Reportf(fn.Name.Pos(), "test-only marker")
					}
				}
			}
			return nil, nil
		},
	})
}
`
)

var corpusFixtureFiles = []string{
	"Taskfile.yml",
	"scripts/lint-corpus-diff.sh",
	"scripts/lint_corpus_normalize.go",
	"go.mod",
	"go.sum",
}

func TestLintCorpusDiffPublishesTestOnlyFinding(t *testing.T) {
	headAnalyzer := strings.Replace(corpusAnalyzerSource, "noMatchingFunction", corpusMarkerName, 1)
	serviceDir := corpusFixture(t, headAnalyzer)
	outputDir := t.TempDir()
	cmd := exec.CommandContext(t.Context(), "go", "tool", "task", "--dir", serviceDir, corpusTaskName) //nolint:gosec // G204: The directory comes from t.TempDir.
	cmd.Dir = ".."
	cmd.Env = append(cmd.Environ(), "BASE=HEAD", "LINT_CORPUS_OUTPUT_DIR="+outputDir, "GOWORK=off", "GOFLAGS=")

	output, err := cmd.CombinedOutput()

	require.NoError(t, err, "%s", output)
	reports := os.DirFS(outputDir)
	diff, err := fs.ReadFile(reports, "findings.diff")
	require.NoError(t, err)
	assert.Equal(t, corpusWantDiff, string(diff))
	summary, err := fs.ReadFile(reports, "summary.txt")
	require.NoError(t, err)
	assert.Equal(t, corpusWantSummary, string(summary))
	assert.Contains(t, string(output), corpusWantDiff+corpusWantSummary)
}

func TestLintCorpusDiffSkipsIdenticalAnalyzers(t *testing.T) {
	serviceDir := corpusFixture(t, corpusAnalyzerSource)
	outputDir := t.TempDir()
	cmd := exec.CommandContext(t.Context(), "bash", "scripts/lint-corpus-diff.sh")
	cmd.Dir = serviceDir
	cmd.Env = append(cmd.Environ(), "BASE=HEAD", "LINT_CORPUS_OUTPUT_DIR="+outputDir, "GOWORK=off", "GOFLAGS=")

	output, err := cmd.CombinedOutput()

	require.NoError(t, err, "%s", output)
	reports := os.DirFS(outputDir)
	diff, err := fs.ReadFile(reports, "findings.diff")
	require.NoError(t, err)
	assert.Empty(t, diff)
	summary, err := fs.ReadFile(reports, "summary.txt")
	require.NoError(t, err)
	assert.Equal(t, "Analyzer binaries are identical.\nFindings are identical.\n", string(summary))
	assert.Contains(t, string(output), string(summary))
	assert.NotContains(t, string(output), "Run base analyzers")
	assert.NotContains(t, string(output), "Run head analyzers")
}

func TestLintCorpusDiffRejectsInvalidBase(t *testing.T) {
	serviceDir := corpusFixture(t, corpusAnalyzerSource)
	outputDir := t.TempDir()
	cmd := exec.CommandContext(t.Context(), "go", "tool", "task", "--dir", serviceDir, corpusTaskName) //nolint:gosec // G204: The directory comes from t.TempDir.
	cmd.Dir = ".."
	cmd.Env = append(cmd.Environ(), "BASE=no-such-revision", "LINT_CORPUS_OUTPUT_DIR="+outputDir, "GOWORK=off", "GOFLAGS=", "LC_ALL=C")

	output, err := cmd.CombinedOutput()

	require.NotNil(t, cmd.ProcessState, "%v\n%s", err, output)
	assert.Equal(t, corpusTaskExitCode, cmd.ProcessState.ExitCode(), "%s", output)
	assert.Contains(t, string(output), "fatal: Needed a single revision\n")
	reports, err := os.ReadDir(outputDir)
	require.NoError(t, err)
	assert.Empty(t, reports)
}

func corpusFixture(t *testing.T, headAnalyzer string) string {
	t.Helper()
	repoDir := t.TempDir()
	serviceDir := filepath.Join(repoDir, "cli")
	require.NoError(t, os.Mkdir(serviceDir, 0o700))
	fixture, err := os.OpenRoot(serviceDir)
	require.NoError(t, err)
	t.Cleanup(func() { assert.NoError(t, fixture.Close()) })

	source := os.DirFS("..")
	for _, name := range corpusFixtureFiles {
		data, err := fs.ReadFile(source, name)
		require.NoError(t, err)
		corpusWriteFile(t, fixture, name, string(data))
	}
	corpusWriteFile(t, fixture, corpusAnalyzerPath, corpusAnalyzerSource)
	corpusWriteFile(t, fixture, "sample/sample.go", "package sample\n")
	corpusWriteFile(t, fixture, "sample/sample_test.go", "package sample\n\nfunc "+corpusMarkerName+"() {}\n")
	corpusRunGit(t, repoDir, exec.CommandContext(t.Context(), "git", "init"))
	corpusRunGit(t, repoDir, exec.CommandContext(t.Context(), "git", "add", "--force", "--", "cli"))
	corpusRunGit(t, repoDir, exec.CommandContext(t.Context(), "git", "-c", "user.name=Corpus Test", "-c", "user.email=corpus@example.test",
		"-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null", "commit", "-m", "Base analyzer"))

	corpusWriteFile(t, fixture, corpusAnalyzerPath, headAnalyzer)
	return serviceDir
}

func corpusWriteFile(t *testing.T, fixture *os.Root, name string, contents string) {
	t.Helper()
	require.NoError(t, fixture.MkdirAll(filepath.Dir(name), 0o700))
	require.NoError(t, fixture.WriteFile(name, []byte(contents), 0o600))
}

func corpusRunGit(t *testing.T, repoDir string, cmd *exec.Cmd) {
	t.Helper()
	cmd.Dir = repoDir
	output, err := cmd.CombinedOutput()
	require.NoError(t, err, "%s", output)
}
