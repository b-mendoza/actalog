package main_test

import (
	"bytes"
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
	corpusAnalyzerPath = "lint/cmd/analyzers/main.go"
	corpusMarkerName   = "actalogCorpusMarker"
	corpusWantDiff     = "--- base\n+++ head\n@@ -0,0 +1 @@\n+corpusmarker\t$REPO/cli/sample/sample_test.go:3:6\ttest-only\\tmarker\\nline 2\n"

	corpusAnalyzerSource = `package main

import (
	"golang.org/x/tools/go/analysis"
	"golang.org/x/tools/go/analysis/multichecker"
)

func main() {
	multichecker.Main(&analysis.Analyzer{
		Name: "corpusmarker",
		Doc:  "reports the fixture marker function",
		Run: func(pass *analysis.Pass) (any, error) {
			if obj := pass.Pkg.Scope().Lookup("noMatchingFunction"); obj != nil {
				pass.Reportf(obj.Pos(), "test-only\tmarker\nline 2")
			}
			return nil, nil
		},
	})
}
`

	corpusFailingAnalyzerSource = `package main

import (
	"errors"

	"golang.org/x/tools/go/analysis"
	"golang.org/x/tools/go/analysis/multichecker"
)

func main() {
	multichecker.Main(&analysis.Analyzer{
		Name: "corpusmarker",
		Doc:  "returns an error for the fixture marker function",
		Run: func(pass *analysis.Pass) (any, error) {
			if obj := pass.Pkg.Scope().Lookup("` + corpusMarkerName + `"); obj != nil {
				return nil, errors.New("fixture analyzer error")
			}
			return nil, nil
		},
	})
}
`
)

var (
	corpusMinimalFiles = []string{"Taskfile.yml", "scripts/lint-corpus-diff.sh"}
	corpusModuleFiles  = []string{"go.mod", "go.sum"}
)

func TestLintCorpusDiffPublishesTestOnlyFinding(t *testing.T) {
	fixture := corpusCommittedRepo(t)
	stdout, stderr, err := runCorpusDiff(t, fixture.Name(), "HEAD")

	require.NoError(t, err, "%s", stderr)
	assert.Empty(t, stdout)
	assert.Contains(t, stderr, "Findings are identical.\n")

	// Both analyzers use the current source tree. Change only the working-tree analyzer.
	corpusWriteFile(t, fixture, corpusAnalyzerPath, strings.Replace(corpusAnalyzerSource, "noMatchingFunction", corpusMarkerName, 1))
	stdout, stderr, err = runCorpusDiff(t, fixture.Name(), "HEAD")

	require.NoError(t, err, "%s", stderr)
	assert.Equal(t, corpusWantDiff, stdout)
}

func TestLintCorpusDiffRejectsInvalidBase(t *testing.T) {
	fixture := corpusRepo(t)
	stdout, stderr, err := runCorpusDiff(t, fixture.Name(), "no-such-revision")

	var exitErr *exec.ExitError
	require.ErrorAs(t, err, &exitErr, "%v\n%s", err, stderr)
	assert.NotZero(t, exitErr.ExitCode(), "%s", stderr)
	assert.Empty(t, stdout)
	assert.Contains(t, stderr, "Invalid base revision: no-such-revision\n")
}

func TestLintCorpusDiffRejectsAnalyzerError(t *testing.T) {
	fixture := corpusCommittedRepo(t)
	corpusWriteFile(t, fixture, corpusAnalyzerPath, corpusFailingAnalyzerSource)
	stdout, stderr, err := runCorpusDiff(t, fixture.Name(), "HEAD")

	var exitErr *exec.ExitError
	require.ErrorAs(t, err, &exitErr, "%v\n%s", err, stderr)
	assert.NotZero(t, exitErr.ExitCode(), "%s", stderr)
	assert.Empty(t, stdout)
	assert.Contains(t, stderr, "fixture analyzer error")
}

func runCorpusDiff(t *testing.T, dir string, base string) (stdout string, stderr string, err error) {
	t.Helper()
	cmd := exec.CommandContext(t.Context(), "go", "tool", "task", "--dir", dir, corpusTaskName) //nolint:gosec // G204: The directory comes from t.TempDir.
	cmd.Dir = ".."
	// Under GitHub Actions, Task writes a failure annotation to stdout. Turn it off so stdout holds only the diff.
	cmd.Env = append(cmd.Environ(), "BASE="+base, "GITHUB_ACTIONS=false", "GOWORK=off", "GOFLAGS=", "LC_ALL=C")
	var outBuf, errBuf bytes.Buffer
	cmd.Stdout = &outBuf
	cmd.Stderr = &errBuf
	err = cmd.Run()
	return outBuf.String(), errBuf.String(), err
}

func corpusRepo(t *testing.T) *os.Root {
	t.Helper()
	repoDir := t.TempDir()
	serviceDir := filepath.Join(repoDir, "cli")
	require.NoError(t, os.Mkdir(serviceDir, 0o700))
	fixture, err := os.OpenRoot(serviceDir)
	require.NoError(t, err)
	t.Cleanup(func() { assert.NoError(t, fixture.Close()) })

	corpusCopyFiles(t, fixture, corpusMinimalFiles)
	corpusRunGit(t, repoDir, exec.CommandContext(t.Context(), "git", "init"))
	return fixture
}

func corpusCommittedRepo(t *testing.T) *os.Root {
	t.Helper()
	fixture := corpusRepo(t)
	corpusCopyFiles(t, fixture, corpusModuleFiles)
	corpusWriteFile(t, fixture, corpusAnalyzerPath, corpusAnalyzerSource)
	corpusWriteFile(t, fixture, "sample/sample.go", "package sample\n")
	corpusWriteFile(t, fixture, "sample/sample_test.go", "package sample\n\nfunc "+corpusMarkerName+"() {}\n")
	repoDir := filepath.Dir(fixture.Name())
	corpusRunGit(t, repoDir, exec.CommandContext(t.Context(), "git", "add", "--force", "--", "cli"))
	corpusRunGit(t, repoDir, exec.CommandContext(t.Context(), "git", "-c", "user.name=Corpus Test", "-c", "user.email=corpus@example.test",
		"-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null", "commit", "-m", "Base analyzer"))
	return fixture
}

func corpusCopyFiles(t *testing.T, fixture *os.Root, names []string) {
	t.Helper()
	source := os.DirFS("..")
	for _, name := range names {
		data, err := fs.ReadFile(source, name)
		require.NoError(t, err)
		corpusWriteFile(t, fixture, name, string(data))
	}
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
