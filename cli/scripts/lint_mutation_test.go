package main_test

import (
	"bytes"
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

const (
	sampleSource    = "package sample\n\nfunc positive(n int) bool { return n > 0 }\n"
	sampleHash      = "9efeaf0d7ddb8d006b8ad893474e110ab56316cf2310c7d441c0d85b4a4c273d"
	otherHash       = "e6dc271cff6ed05d816b245478582e6042a02486c0dd37519020f7261e44ac47"
	boundaryKey     = `lint/sample/sample.go:CONDITIONALS_BOUNDARY:38:1:"func positive(n int) bool { return n > 0 }"`
	survivorKey     = "LIVED:" + boundaryKey
	statementKey    = `lint/sample/sample.go:REMOVE_STATEMENT:27:1:"func positive(n int) bool { return n > 0 }"`
	uncoveredKey    = "NOT COVERED:" + statementKey
	survivorReason  = "The boundary is equivalent in this fixture."
	uncoveredReason = "The fixture tests another function."

	reportWithoutCompletedTests = `[
		{"type":"CONDITIONALS_BOUNDARY","status":"TIMED OUT","line":3,"column":38},
		{"type":"NEGATE_CONDITIONALS","status":"NOT VIABLE","line":3,"column":38},
		{"type":"REMOVE_STATEMENT","status":"NOT COVERED","line":3,"column":27}
	]`
	reportWithReviewableMutants = `[
		{"type":"NEGATE_CONDITIONALS","status":"KILLED","line":3,"column":38},
		{"type":"CONDITIONALS_BOUNDARY","status":"LIVED","line":3,"column":38},
		{"type":"REMOVE_STATEMENT","status":"NOT COVERED","line":3,"column":27}
	]`
	mutationSampleTest = `package sample

import "testing"

func TestPositive(t *testing.T) {
	if !positive(1) || positive(-1) {
		t.Fatal("wrong sign")
	}
}
`
)

type mutationResult struct {
	Type   string `json:"type"`
	Status string `json:"status"`
	Line   int    `json:"line"`
	Column int    `json:"column"`
}

type mutationFileResult struct {
	Name      string           `json:"file_name"`
	Mutations []mutationResult `json:"mutations"`
}

type mutationReport struct {
	Module string               `json:"go_module"`
	Files  []mutationFileResult `json:"files"`
}

func TestLintMutationRunsGremlinsWithProjectSettings(t *testing.T) {
	root := mutationModule(t, survivorKey+"\t"+sampleHash+"\t"+survivorReason+"\n")
	mutationWriteFile(t, root, "lint/sample/sample.go", sampleSource)
	mutationWriteFile(t, root, "lint/sample/sample_test.go", mutationSampleTest)

	configHome := mutationOpenRoot(t, t.TempDir())
	mutationWriteFile(t, configHome, "gremlins/gremlins/.gremlins.yaml", `mutants:
  conditionals-boundary:
    enabled: false
`)
	goEnv, err := exec.CommandContext(t.Context(), "go", "env", "GOENV").Output()
	require.NoError(t, err)
	reportPath := filepath.Join(root.Name(), "exported-report.json")
	cmd := mutationCommand(t, root.Name())
	cmd.Env = append(cmd.Environ(),
		"XDG_CONFIG_HOME="+configHome.Name(),
		"GREMLINS_MUTANTS_CONDITIONALS_NEGATION_ENABLED=false",
		"GOENV="+strings.TrimRight(string(goEnv), "\r\n"),
		"LINT_MUTATION_REPORT="+reportPath,
	)

	output, err := cmd.CombinedOutput()

	require.NoError(t, err, "%s", output)
	assert.Contains(t, string(output), "Killed: 1. Reviewed survivors: 1.")
	data, err := root.ReadFile("exported-report.json")
	require.NoError(t, err)
	var report mutationReport
	require.NoError(t, json.Unmarshal(data, &report))
	assert.Equal(t, "actalog", report.Module)
	require.Len(t, report.Files, 1)
	assert.Equal(t, "lint/sample/sample.go", report.Files[0].Name)
	assert.ElementsMatch(t, []mutationResult{
		{Type: "CONDITIONALS_NEGATION", Status: "KILLED", Line: 3, Column: 38},
		{Type: "CONDITIONALS_BOUNDARY", Status: "LIVED", Line: 3, Column: 38},
	}, report.Files[0].Mutations)
}

// The standalone script is not in the scripts package. Test its functions by
// passing its source directly to go test in a temporary directory.
const mutationShardUnitTests = `package main

import (
	"maps"
	"strings"
	"testing"
)

func TestLintMutationParsesShard(t *testing.T) {
	for _, input := range []string{"", "1", "1/", "/2", "1/2/3", "a/2", "1/b", "0/2", "1/0", "3/2", "-1/2", "+1/2", "1/ 2", "1/999999999999999999999"} {
		t.Run(input, func(t *testing.T) {
			_, err := parseMutationShard(input)
			if err == nil || !strings.Contains(err.Error(), "LINT_MUTATION_SHARD") {
				t.Fatalf("parseMutationShard(%q): got %v, want LINT_MUTATION_SHARD error", input, err)
			}
		})
	}
	for input, want := range map[string]mutationShard{
		"1/1": {index: 1, total: 1}, "1/4": {index: 1, total: 4}, "4/4": {index: 4, total: 4},
	} {
		t.Run(input, func(t *testing.T) {
			got, err := parseMutationShard(input)
			if got != want || err != nil {
				t.Fatalf("parseMutationShard(%q) = %v, %v; want %v, nil", input, got, err, want)
			}
		})
	}
}

func TestLintMutationPartitionsFiles(t *testing.T) {
	counts := map[string]int{"a.go": 8, "b.go": 7, "c.go": 7, "d.go": 6, "e.go": 5, "f.go": 4}
	// Each file appears once. The three shard loads are 12, 13, and 12.
	want := map[string]int{"a.go": 1, "b.go": 2, "c.go": 3, "d.go": 2, "e.go": 3, "f.go": 1}
	for range 20 {
		if got := partitionMutationFiles(counts, 3); !maps.Equal(got, want) {
			t.Fatalf("partition = %v, want %v", got, want)
		}
	}
}
`

func TestLintMutationParsesShard(t *testing.T) {
	runMutationShardUnitTest(t, "TestLintMutationParsesShard")
}

func TestLintMutationPartitionsFiles(t *testing.T) {
	runMutationShardUnitTest(t, "TestLintMutationPartitionsFiles")
}

func runMutationShardUnitTest(t *testing.T, name string) {
	t.Helper()
	source, err := os.ReadFile("lint_mutation.go")
	require.NoError(t, err)
	root := mutationOpenRoot(t, t.TempDir())
	mutationWriteFile(t, root, "lint_mutation.go", string(source))
	mutationWriteFile(t, root, "lint_mutation_test.go", mutationShardUnitTests)
	cmd := exec.CommandContext(t.Context(), "go", "test", "-v", "-run", "^"+name+"$", //nolint:gosec // G204: The test name and file names are fixed.
		filepath.Join(root.Name(), "lint_mutation.go"), filepath.Join(root.Name(), "lint_mutation_test.go"))
	output, err := cmd.CombinedOutput()
	require.NoError(t, err, "%s", output)
	t.Logf("%s", output)
}

func TestLintMutationRunsDisjointGremlinsShards(t *testing.T) {
	root := mutationModule(t, "")
	mutationWriteFile(t, root, "lint/sample/a,b.c.go", "package sample\n\nfunc add(n, k int) int { return n + k }\n")
	mutationWriteFile(t, root, "lint/sample/a,bxc.go", "package sample\n\nfunc multiply(n, k int) int { return n * k }\n")
	mutationWriteFile(t, root, "lint/sample/sample_test.go", `package sample

import "testing"

func TestArithmetic(t *testing.T) {
	if add(3, 2) != 5 || multiply(3, 2) != 6 {
		t.Fatal("wrong result")
	}
}
`)

	for shard, want := range map[string]string{"1/2": "lint/sample/a,b.c.go", "2/2": "lint/sample/a,bxc.go"} {
		t.Run(shard, func(t *testing.T) {
			reportRoot := mutationOpenRoot(t, t.TempDir())
			reportPath := filepath.Join(reportRoot.Name(), "report.json")
			cmd := mutationCommand(t, root.Name())
			cmd.Env = append(cmd.Environ(), "LINT_MUTATION_SHARD="+shard, "LINT_MUTATION_REPORT="+reportPath)

			output, err := cmd.CombinedOutput()

			require.NoError(t, err, "%s", output)
			assert.Contains(t, string(output), "Killed: 1. Reviewed survivors: 0.")
			data, err := reportRoot.ReadFile("report.json")
			require.NoError(t, err)
			var report mutationReport
			require.NoError(t, json.Unmarshal(data, &report))
			require.Len(t, report.Files, 1)
			assert.Equal(t, want, report.Files[0].Name)
			require.Len(t, report.Files[0].Mutations, 1)
			assert.Equal(t, "KILLED", report.Files[0].Mutations[0].Status)
		})
	}
}

func mutationModule(t *testing.T, survivors string) *os.Root {
	t.Helper()
	root := mutationOpenRoot(t, t.TempDir())
	module := mutationOpenRoot(t, "..")
	for _, name := range []string{"go.mod", "go.sum"} {
		data, err := module.ReadFile(name)
		require.NoError(t, err)
		require.NoError(t, root.WriteFile(name, data, 0o600))
	}
	mutationWriteFile(t, root, "lint/mutation-survivors.txt", survivors)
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
	cmd.Env = slices.DeleteFunc(cmd.Environ(), func(entry string) bool {
		return strings.HasPrefix(entry, "LINT_MUTATION_SHARD=") || strings.HasPrefix(entry, "LINT_MUTATION_REPORT=")
	})
	return cmd
}

func TestLintMutationRejectsMissingMutant(t *testing.T) {
	if os.Geteuid() == 0 {
		t.Skip("root can write to the locked fixture source")
	}
	root := mutationModule(t, survivorKey+"\t"+sampleHash+"\t"+survivorReason+"\n")
	mutationWriteFile(t, root, "lint/sample/sample.go", sampleSource)
	mutationWriteFile(t, root, "lint/sample/sample_test.go", mutationSampleTest)
	mutationWriteFile(t, root, "lint/sample/locked.go", "package sample\n\nfunc zero(n int) bool { return n == 0 }\n")
	mutationWriteFile(t, root, "lint/sample/locked_test.go", `package sample

import (
	"os"
	"testing"
)

func TestZero(t *testing.T) {
	if !zero(0) {
		t.Fatal("zero does not match")
	}
	if testing.CoverMode() != "" {
		if err := os.Chmod("locked.go", 0o400); err != nil {
			t.Fatal(err)
		}
	}
}
`)
	cmd := mutationCommand(t, root.Name())

	output, err := cmd.CombinedOutput()

	require.NotNil(t, cmd.ProcessState, "%v\n%s", err, output)
	require.Contains(t, string(output), "failed to apply mutation at lint/sample/locked.go:3:34")
	assert.Equal(t, 1, cmd.ProcessState.ExitCode(), "%s", output)
	assert.Contains(t, string(output), "Gremlins report is missing mutation at lint/sample/locked.go:3:34 (CONDITIONALS_NEGATION)")
}

func TestLintMutationRejectsRestoreFailure(t *testing.T) {
	root := mutationModule(t, "")
	mutationWriteFile(t, root, "lint/sample/sample.go", "package sample\n\nfunc add(n, k int) int { return n + k }\n")
	mutationWriteFile(t, root, "lint/sample/sample_test.go", `package sample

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
`)
	reportPath := filepath.Join(root.Name(), "exported-report.json")
	cmd := mutationCommand(t, root.Name())
	cmd.Env = append(cmd.Environ(), "LINT_MUTATION_REPORT="+reportPath)
	var stderr bytes.Buffer
	cmd.Stderr = &stderr

	err := cmd.Run()

	require.NotNil(t, cmd.ProcessState, "%v\n%s", err, stderr.String())
	require.Contains(t, stderr.String(), "ERROR: failed to restore mutation at lint/sample/sample.go:3:35")
	assert.Equal(t, 1, cmd.ProcessState.ExitCode(), "%s", stderr.String())
	assert.Contains(t, stderr.String(), "\nGremlins failed to restore a mutation.")
	_, statErr := root.Stat("exported-report.json")
	assert.ErrorIs(t, statErr, os.ErrNotExist)
}

func TestLintMutationRejectsReportWithoutCompletedTests(t *testing.T) {
	cmd := lintMutationCommand(t, reportWithoutCompletedTests, "")

	output, err := cmd.CombinedOutput()

	require.NotNil(t, cmd.ProcessState, "%v\n%s", err, output)
	assert.Equal(t, 1, cmd.ProcessState.ExitCode())
	require.Equal(t, "Unreviewed uncovered mutant: lint/sample/sample.go:3:27: "+uncoveredKey+"\t"+sampleHash+"\n"+
		"Killed: 0. Reviewed survivors: 0. Unreviewed survivors: 0. Survivors to review again: 0. "+
		"Reviewed uncovered mutants: 0. Unreviewed uncovered mutants: 1. Uncovered mutants to review again: 0. "+
		"Timed out: 1. Not viable: 1.\n"+
		"No mutant test finished. Check the Gremlins report.\n"+
		"At least 1 mutant test timed out. Check the Gremlins report.\n"+
		"add a test that covers each uncovered mutant's line or record a reason in lint/mutation-survivors.txt\n"+
		"exit status 1\n", string(output))
}

func TestLintMutationRejectsTimedOutMutant(t *testing.T) {
	cmd := lintMutationCommand(t, `[
		{"type":"NEGATE_CONDITIONALS","status":"KILLED","line":3,"column":38},
		{"type":"CONDITIONALS_BOUNDARY","status":"TIMED OUT","line":3,"column":38}
	]`, "")

	output, err := cmd.CombinedOutput()

	require.NotNil(t, cmd.ProcessState, "%v\n%s", err, output)
	assert.Equal(t, 1, cmd.ProcessState.ExitCode(), "%s", output)
	assert.Contains(t, string(output), "1 mutant test timed out. Check the Gremlins report.")
}

func TestLintMutationAcceptsMatchingReviews(t *testing.T) {
	cmd := lintMutationCommand(t, reportWithReviewableMutants,
		survivorKey+"\t"+sampleHash+"\t"+survivorReason+"\n"+
			uncoveredKey+"\t"+sampleHash+"\t"+uncoveredReason+"\n")

	output, err := cmd.CombinedOutput()

	require.NoError(t, err, "%s", output)
	require.Equal(t, "Killed: 1. Reviewed survivors: 1. Unreviewed survivors: 0. Survivors to review again: 0. "+
		"Reviewed uncovered mutants: 1. Unreviewed uncovered mutants: 0. Uncovered mutants to review again: 0. "+
		"Timed out: 0. Not viable: 0.\n", string(output))
}

var invalidSurvivorEntries = []struct {
	name      string
	line      string
	preceding string
}{
	{name: "wrong-field-count", line: survivorKey + "\t" + sampleHash},
	{name: "blank-key", line: "\t" + sampleHash + "\t" + survivorReason},
	{name: "invalid-hash", line: survivorKey + "\t" + strings.ToUpper(sampleHash) + "\t" + survivorReason},
	{name: "blank-reason", line: survivorKey + "\t" + sampleHash + "\t"},
	{
		name:      "duplicate-key",
		line:      survivorKey + "\t" + sampleHash + "\t" + survivorReason,
		preceding: survivorKey + "\t" + sampleHash + "\t" + survivorReason + "\n",
	},
}

func TestLintMutationRejectsInvalidSurvivorEntries(t *testing.T) {
	for _, tc := range invalidSurvivorEntries {
		t.Run(tc.name, func(t *testing.T) {
			cmd := lintMutationCommand(t, reportWithReviewableMutants,
				tc.preceding+tc.line+"\n"+uncoveredKey+"\t"+sampleHash+"\t"+uncoveredReason+"\n")

			output, err := cmd.CombinedOutput()

			require.NotNil(t, cmd.ProcessState, "%v\n%s", err, output)
			assert.Equal(t, 1, cmd.ProcessState.ExitCode())
			require.Equal(t, fmt.Sprintf("invalid or duplicate survivor entry: %q\nexit status 1\n", tc.line), string(output))
		})
	}
}

func TestLintMutationRejectsReviewsAfterSourceChange(t *testing.T) {
	cmd := lintMutationCommand(t, reportWithReviewableMutants,
		survivorKey+"\t"+otherHash+"\t"+survivorReason+"\n"+
			uncoveredKey+"\t"+otherHash+"\t"+uncoveredReason+"\n")

	output, err := cmd.CombinedOutput()

	require.NotNil(t, cmd.ProcessState, "%v\n%s", err, output)
	assert.Equal(t, 1, cmd.ProcessState.ExitCode())
	require.Equal(t, "Mutant to review again: lint/sample/sample.go:3:27: "+uncoveredKey+
		" (recorded "+otherHash+", current "+sampleHash+")\n"+
		"Mutant to review again: lint/sample/sample.go:3:38: "+survivorKey+
		" (recorded "+otherHash+", current "+sampleHash+")\n"+
		"Killed: 1. Reviewed survivors: 0. Unreviewed survivors: 0. Survivors to review again: 1. "+
		"Reviewed uncovered mutants: 0. Unreviewed uncovered mutants: 0. Uncovered mutants to review again: 1. "+
		"Timed out: 0. Not viable: 0.\n"+
		"The file of 1 reviewed survivors changed after the review. Read each reason again. "+
		"If it is still correct, record the current file hash in lint/mutation-survivors.txt. "+
		"If it is not, add a fixture that kills the survivor.\n"+
		"The file of 1 reviewed uncovered mutants changed after the review. Read each reason again. "+
		"If it is still correct, record the current file hash in lint/mutation-survivors.txt. "+
		"If it is not, add a test that covers the line.\nexit status 1\n", string(output))
}

func TestLintMutationDoesNotReuseReviewsAcrossStatuses(t *testing.T) {
	cmd := lintMutationCommand(t, `[
		{"type":"NEGATE_CONDITIONALS","status":"KILLED","line":3,"column":38},
		{"type":"CONDITIONALS_BOUNDARY","status":"NOT COVERED","line":3,"column":38},
		{"type":"REMOVE_STATEMENT","status":"LIVED","line":3,"column":27}
	]`, survivorKey+"\t"+sampleHash+"\t"+survivorReason+"\n"+
		uncoveredKey+"\t"+sampleHash+"\t"+uncoveredReason+"\n")

	output, err := cmd.CombinedOutput()

	require.NotNil(t, cmd.ProcessState, "%v\n%s", err, output)
	assert.Equal(t, 1, cmd.ProcessState.ExitCode())
	require.Equal(t, "Unreviewed survivor: lint/sample/sample.go:3:27: LIVED:"+statementKey+"\t"+sampleHash+"\n"+
		"Unreviewed uncovered mutant: lint/sample/sample.go:3:38: NOT COVERED:"+boundaryKey+"\t"+sampleHash+"\n"+
		"Killed: 1. Reviewed survivors: 0. Unreviewed survivors: 1. Survivors to review again: 0. "+
		"Reviewed uncovered mutants: 0. Unreviewed uncovered mutants: 1. Uncovered mutants to review again: 0. "+
		"Timed out: 0. Not viable: 0.\n"+
		"add a fixture that kills each new survivor or record a reason in lint/mutation-survivors.txt\n"+
		"add a test that covers each uncovered mutant's line or record a reason in lint/mutation-survivors.txt\n"+
		"exit status 1\n", string(output))
}

func TestLintMutationSortsUnreviewedRows(t *testing.T) {
	cmd := lintMutationCommand(t, `[
		{"type":"NEGATE_CONDITIONALS","status":"KILLED","line":3,"column":38},
		{"type":"CONDITIONALS_BOUNDARY","status":"LIVED","line":3,"column":38},
		{"type":"REMOVE_STATEMENT","status":"LIVED","line":3,"column":27},
		{"type":"CONDITIONALS_BOUNDARY","status":"NOT COVERED","line":3,"column":38},
		{"type":"REMOVE_STATEMENT","status":"NOT COVERED","line":3,"column":27}
	]`, "")

	output, err := cmd.CombinedOutput()

	require.NotNil(t, cmd.ProcessState, "%v\n%s", err, output)
	assert.Equal(t, 1, cmd.ProcessState.ExitCode())
	require.Equal(t, "Unreviewed survivor: lint/sample/sample.go:3:27: LIVED:"+statementKey+"\t"+sampleHash+"\n"+
		"Unreviewed survivor: lint/sample/sample.go:3:38: LIVED:"+boundaryKey+"\t"+sampleHash+"\n"+
		"Unreviewed uncovered mutant: lint/sample/sample.go:3:27: NOT COVERED:"+statementKey+"\t"+sampleHash+"\n"+
		"Unreviewed uncovered mutant: lint/sample/sample.go:3:38: NOT COVERED:"+boundaryKey+"\t"+sampleHash+"\n"+
		"Killed: 1. Reviewed survivors: 0. Unreviewed survivors: 2. Survivors to review again: 0. "+
		"Reviewed uncovered mutants: 0. Unreviewed uncovered mutants: 2. Uncovered mutants to review again: 0. "+
		"Timed out: 0. Not viable: 0.\n"+
		"add a fixture that kills each new survivor or record a reason in lint/mutation-survivors.txt\n"+
		"add a test that covers each uncovered mutant's line or record a reason in lint/mutation-survivors.txt\n"+
		"exit status 1\n", string(output))
}

func lintMutationCommand(t *testing.T, mutations string, survivors string) *exec.Cmd {
	t.Helper()
	root := t.TempDir()
	sampleDir := filepath.Join(root, "lint", "sample")
	require.NoError(t, os.MkdirAll(sampleDir, 0o700))
	require.NoError(t, os.WriteFile(filepath.Join(sampleDir, "sample.go"), []byte(sampleSource), 0o600))
	require.NoError(t, os.WriteFile(filepath.Join(root, "lint", "mutation-survivors.txt"), []byte(survivors), 0o600))
	report := `{"go_module":"actalog","files":[{"file_name":"lint/sample/sample.go","mutations":` + mutations + `}]}`
	require.NoError(t, os.WriteFile(filepath.Join(root, "report.json"), []byte(report), 0o600))

	script, err := filepath.Abs("lint_mutation.go")
	require.NoError(t, err)
	cmd := exec.CommandContext(t.Context(), "go", "run", script, "report.json") //nolint:gosec // G204: The script path resolves a fixed name in the package directory.
	cmd.Dir = root
	return cmd
}
