package main_test

import (
	"os"
	"os/exec"
	"path/filepath"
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
)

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

func TestLintMutationRejectsUnlistedUncoveredMutant(t *testing.T) {
	cmd := lintMutationCommand(t, `[
		{"type":"NEGATE_CONDITIONALS","status":"KILLED","line":3,"column":38},
		{"type":"REMOVE_STATEMENT","status":"NOT COVERED","line":3,"column":27}
	]`, "")

	output, err := cmd.CombinedOutput()

	require.NotNil(t, cmd.ProcessState, "%v\n%s", err, output)
	assert.Equal(t, 1, cmd.ProcessState.ExitCode())
	require.Equal(t, "Unreviewed uncovered mutant: lint/sample/sample.go:3:27: "+uncoveredKey+"\t"+sampleHash+"\n"+
		"Killed: 1. Reviewed survivors: 0. Unreviewed survivors: 0. Survivors to review again: 0. "+
		"Reviewed uncovered mutants: 0. Unreviewed uncovered mutants: 1. Uncovered mutants to review again: 0. "+
		"Timed out: 0. Not viable: 0.\n"+
		"add a test that covers each uncovered mutant's line or record a reason in lint/mutation-survivors.txt\n"+
		"exit status 1\n", string(output))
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
