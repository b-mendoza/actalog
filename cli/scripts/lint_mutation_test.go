package main_test

import (
	"fmt"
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
	sampleSource      = "package sample\n\nfunc positive(n int) bool { return n > 0 }\n"
	sampleHash        = "9efeaf0d7ddb8d006b8ad893474e110ab56316cf2310c7d441c0d85b4a4c273d"
	otherHash         = "e6dc271cff6ed05d816b245478582e6042a02486c0dd37519020f7261e44ac47"
	boundaryLocation  = "lint/sample/sample.go:3:38:CONDITIONALS_BOUNDARY"
	survivorKey       = "LIVED:" + boundaryLocation
	uncoveredKey      = "NOT COVERED:lint/sample/sample.go:3:27:REMOVE_STATEMENT"
	survivorReason    = "The boundary is equivalent in this fixture."
	uncoveredReason   = "The fixture tests another function."
	reviewedBoundary  = survivorKey + "\t" + sampleHash + "\t" + survivorReason + "\n"
	reviewedUncovered = uncoveredKey + "\t" + sampleHash + "\t" + uncoveredReason + "\n"

	killedControlJSON = `{"type":"NEGATE_CONDITIONALS","status":"KILLED","line":3,"column":38}`
	livedBoundaryJSON = `{"type":"CONDITIONALS_BOUNDARY","status":"LIVED","line":3,"column":38}`
	uncoveredStmtJSON = `{"type":"REMOVE_STATEMENT","status":"NOT COVERED","line":3,"column":27}`

	mutationSampleTest = `package sample

import "testing"

func TestPositive(t *testing.T) {
	if !positive(1) || positive(-1) {
		t.Fatal("wrong sign")
	}
}
`
)

var mutationReportCases = []struct {
	name      string
	file      string
	mutations string
	review    string
	wantExit  int
	wantText  string
}{
	{
		name:      "unexpected-path",
		file:      "internal/x.go",
		mutations: `[` + killedControlJSON + `]`,
		wantExit:  1,
		wantText:  "unexpected mutation path: \"internal/x.go\"\n",
	},
	{
		name:      "no-completed-tests",
		mutations: `[{"type":"NEGATE_CONDITIONALS","status":"NOT VIABLE","line":3,"column":38}]`,
		wantExit:  1,
		wantText:  "No mutant test finished. Check the Gremlins report.\n",
	},
	{
		name:      "timed-out",
		mutations: `[` + killedControlJSON + `,{"type":"CONDITIONALS_BOUNDARY","status":"TIMED OUT","line":3,"column":38}]`,
		wantExit:  1,
		wantText:  "At least 1 mutant test timed out. Check the Gremlins report.\n",
	},
	{
		name:      "reviewed-without-killed",
		mutations: `[` + livedBoundaryJSON + `,` + uncoveredStmtJSON + `]`,
		review:    reviewedBoundary + reviewedUncovered,
		wantExit:  0,
		wantText:  "Killed: 0. Lived: 1. Not covered: 1.\n",
	},
	{
		name:      "unreviewed-lived",
		mutations: `[` + livedBoundaryJSON + `]`,
		wantExit:  1,
		wantText:  "review in lint/mutation-survivors.txt: " + survivorKey + "\t" + sampleHash + "\n",
	},
	{
		name:      "unreviewed-not-covered",
		mutations: `[` + killedControlJSON + `,` + uncoveredStmtJSON + `]`,
		wantExit:  1,
		wantText:  "review in lint/mutation-survivors.txt: " + uncoveredKey + "\t" + sampleHash + "\n",
	},
	{
		name:      "stale-lived-hash",
		mutations: `[` + livedBoundaryJSON + `]`,
		review:    survivorKey + "\t" + otherHash + "\t" + survivorReason + "\n",
		wantExit:  1,
		wantText:  "review in lint/mutation-survivors.txt: " + survivorKey + "\t" + sampleHash + "\n",
	},
	{
		name:      "status-mismatch",
		mutations: `[` + killedControlJSON + `,{"type":"CONDITIONALS_BOUNDARY","status":"NOT COVERED","line":3,"column":38}]`,
		review:    reviewedBoundary,
		wantExit:  1,
		wantText:  "review in lint/mutation-survivors.txt: NOT COVERED:" + boundaryLocation + "\t" + sampleHash + "\n",
	},
	{
		name:      "kind-mismatch",
		mutations: `[` + killedControlJSON + `,{"type":"NEGATE_CONDITIONALS","status":"LIVED","line":3,"column":38}]`,
		review:    reviewedBoundary,
		wantExit:  1,
		wantText:  "review in lint/mutation-survivors.txt: LIVED:lint/sample/sample.go:3:38:NEGATE_CONDITIONALS\t" + sampleHash + "\n",
	},
	{
		name:      "moved-line",
		mutations: `[` + killedControlJSON + `,` + livedBoundaryJSON + `]`,
		review:    "LIVED:lint/sample/sample.go:2:38:CONDITIONALS_BOUNDARY\t" + sampleHash + "\t" + survivorReason + "\n",
		wantExit:  1,
		wantText:  "review in lint/mutation-survivors.txt: " + survivorKey + "\t" + sampleHash + "\n",
	},
	{
		name:      "wrong-field-count",
		mutations: `[` + killedControlJSON + `]`,
		review:    survivorKey + "\t" + sampleHash + "\n",
		wantExit:  1,
		wantText:  fmt.Sprintf("invalid or duplicate survivor entry: %q\n", survivorKey+"\t"+sampleHash),
	},
	{
		name:      "blank-reason",
		mutations: `[` + killedControlJSON + `]`,
		review:    survivorKey + "\t" + sampleHash + "\t\n",
		wantExit:  1,
		wantText:  fmt.Sprintf("invalid or duplicate survivor entry: %q\n", survivorKey+"\t"+sampleHash+"\t"),
	},
	{
		name:      "duplicate-key",
		mutations: `[` + killedControlJSON + `]`,
		review:    reviewedBoundary + reviewedBoundary,
		wantExit:  1,
		wantText:  fmt.Sprintf("invalid or duplicate survivor entry: %q\n", strings.TrimSuffix(reviewedBoundary, "\n")),
	},
}

func TestLintMutationRunsGremlinsWithProjectSettings(t *testing.T) {
	root := mutationModule(t, sampleSource, mutationSampleTest, reviewedBoundary)
	configHome := mutationOpenRoot(t, t.TempDir())
	mutationWriteFile(t, configHome, "gremlins/gremlins/.gremlins.yaml", `mutants:
  conditionals-boundary:
    enabled: false
`)
	goEnv, err := exec.CommandContext(t.Context(), "go", "env", "GOENV").Output()
	require.NoError(t, err)
	cmd := mutationCommand(t, root.Name())
	cmd.Env = append(cmd.Environ(),
		"XDG_CONFIG_HOME="+configHome.Name(),
		"GREMLINS_MUTANTS_CONDITIONALS_NEGATION_ENABLED=false",
		"GOENV="+strings.TrimRight(string(goEnv), "\r\n"),
	)

	output, err := cmd.CombinedOutput()

	require.NoError(t, err, "%s", output)
	assert.Contains(t, string(output), "Killed: 1. Lived: 1. Not covered: 0.")
	source, err := root.ReadFile("lint/sample/sample.go")
	require.NoError(t, err)
	assert.Equal(t, sampleSource, string(source))
}

func TestLintMutationRejectsMissingMutant(t *testing.T) {
	root := mutationModule(t, sampleSource, mutationSampleTest, reviewedBoundary)
	mutationWriteFile(t, root, "lint/sample/locked.go", "package sample\n\nfunc zero(n int) bool { return n == 0 }\n")
	mutationWriteFile(t, root, "lint/sample/locked_test.go", `package sample

import (
	"errors"
	"os"
	"testing"
)

func TestZero(t *testing.T) {
	if !zero(0) {
		t.Fatal("zero does not match")
	}
	if testing.CoverMode() == "" {
		return
	}
	_, err := os.Stat("coverage-ran")
	if errors.Is(err, os.ErrNotExist) {
		if err := os.WriteFile("coverage-ran", nil, 0o600); err != nil {
			t.Fatal(err)
		}
		return
	}
	if err != nil {
		t.Fatal(err)
	}
	// Keep zero callable but exclude it from mutation after the dry run.
	if err := os.Rename("locked.go", "zero_test.go"); err != nil {
		t.Fatal(err)
	}
}
`)
	cmd := mutationCommand(t, root.Name())

	output, err := cmd.CombinedOutput()

	require.NotNil(t, cmd.ProcessState, "%v\n%s", err, output)
	assert.Equal(t, 1, cmd.ProcessState.ExitCode(), "%s", output)
	assert.Contains(t, string(output), "Gremlins report is missing mutations: lint/sample/locked.go:3:34:CONDITIONALS_NEGATION")
	assert.NotContains(t, string(output), "Killed: 1. Lived: 1. Not covered: 0.")
}

func TestLintMutationRejectsRestoreFailure(t *testing.T) {
	root := mutationModule(t, "package sample\n\nfunc add(n, k int) int { return n + k }\n", `package sample

import (
	"os"
	"testing"
)

func TestAdd(t *testing.T) {
	got := add(3, 2)
	if testing.CoverMode() == "" && got == 1 {
		if err := os.Rename("sample.go", "sample.original"); err != nil {
			t.Fatal(err)
		}
		if err := os.Mkdir("sample.go", 0o700); err != nil {
			t.Fatal(err)
		}
	}
	if got != 5 {
		t.Fatalf("add(3, 2) = %d, want 5", got)
	}
}
`, "")
	cmd := mutationCommand(t, root.Name())

	output, err := cmd.CombinedOutput()

	require.NotNil(t, cmd.ProcessState, "%v\n%s", err, output)
	require.Contains(t, string(output), "ERROR: failed to restore mutation at lint/sample/sample.go:3:35")
	assert.Equal(t, 1, cmd.ProcessState.ExitCode(), "%s", output)
	assert.Contains(t, string(output), "\nGremlins failed to restore a mutation.")
}

func TestLintMutationReviewsReport(t *testing.T) {
	for _, tc := range mutationReportCases {
		t.Run(tc.name, func(t *testing.T) {
			root := mutationOpenRoot(t, t.TempDir())
			mutationWriteFile(t, root, "lint/sample/sample.go", sampleSource)
			mutationWriteFile(t, root, "lint/mutation-survivors.txt", tc.review)
			fileName := tc.file
			if fileName == "" {
				fileName = "lint/sample/sample.go"
			}
			report := `{"go_module":"actalog","files":[{"file_name":"` + fileName + `","mutations":` + tc.mutations + `}]}`
			mutationWriteFile(t, root, "report.json", report)

			cmd := mutationCommand(t, root.Name())
			cmd.Args = append(cmd.Args, "report.json")
			output, err := cmd.CombinedOutput()

			require.NotNil(t, cmd.ProcessState, "%v\n%s", err, output)
			assert.Equal(t, tc.wantExit, cmd.ProcessState.ExitCode(), "%s", output)
			assert.Equal(t, tc.wantText, strings.TrimSuffix(string(output), "exit status 1\n"))
		})
	}
}

func mutationModule(t *testing.T, source string, tests string, reviews string) *os.Root {
	t.Helper()
	root := mutationOpenRoot(t, t.TempDir())
	module := os.DirFS("..")
	for _, name := range []string{"go.mod", "go.sum"} {
		data, err := fs.ReadFile(module, name)
		require.NoError(t, err)
		require.NoError(t, root.WriteFile(name, data, 0o600))
	}
	mutationWriteFile(t, root, "lint/sample/sample.go", source)
	mutationWriteFile(t, root, "lint/sample/sample_test.go", tests)
	mutationWriteFile(t, root, "lint/mutation-survivors.txt", reviews)
	return root
}

func mutationOpenRoot(t *testing.T, path string) *os.Root {
	t.Helper()
	root, err := os.OpenRoot(path)
	require.NoError(t, err)
	t.Cleanup(func() {
		require.NoError(t, root.Close())
	})
	return root
}

func mutationWriteFile(t *testing.T, root *os.Root, name string, contents string) {
	t.Helper()
	path := filepath.FromSlash(name)
	require.NoError(t, root.MkdirAll(filepath.Dir(path), 0o700))
	require.NoError(t, root.WriteFile(path, []byte(contents), 0o600))
}

func mutationCommand(t *testing.T, root string) *exec.Cmd {
	t.Helper()
	script, err := filepath.Abs("lint_mutation.go")
	require.NoError(t, err)
	cmd := exec.CommandContext(t.Context(), "go", "run", script) //nolint:gosec // G204: The script path resolves a fixed name in the package directory.
	cmd.Dir = root
	return cmd
}
