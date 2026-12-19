package main_test

import (
	"crypto/sha256"
	"fmt"
	"io/fs"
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

	shardAddSource      = "package sample\n\nfunc add(n, k int) int { return n + k }\n"
	shardMultiplySource = "package sample\n\nfunc multiply(n, k int) int { return n * k }\n"
	shardArithmeticTest = `package sample

import "testing"

func TestArithmetic(t *testing.T) {
	if add(2, 0) != 2 || multiply(2, 1) != 2 {
		t.Fatal("wrong result")
	}
}
`
)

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

var disjointShardCases = []struct {
	shard     string
	file      string
	otherFile string
}{
	{shard: "1/2", file: "lint/sample/a,b.c.go", otherFile: "lint/sample/a,bxc.go"},
	{shard: "2/2", file: "lint/sample/a,bxc.go", otherFile: "lint/sample/a,b.c.go"},
}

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

func TestLintMutationParsesShard(t *testing.T) {
	t.Run("unit", func(t *testing.T) {
		runMutationShardUnitTest(t, "TestLintMutationParsesShard")
	})
	t.Run("rejects-invalid-env", func(t *testing.T) {
		root := mutationOpenRoot(t, t.TempDir())
		cmd := mutationCommand(t, root.Name())
		cmd.Env = append(cmd.Environ(), "LINT_MUTATION_SHARD=0/4")

		output, err := cmd.CombinedOutput()

		require.NotNil(t, cmd.ProcessState, "%v\n%s", err, output)
		assert.NotZero(t, cmd.ProcessState.ExitCode(), "%s", output)
		assert.Contains(t, string(output), "LINT_MUTATION_SHARD")
	})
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
	reviews := fmt.Sprintf("LIVED:lint/sample/a,b.c.go:3:35:ARITHMETIC_BASE\t%x\t%s\n", sha256.Sum256([]byte(shardAddSource)), survivorReason) +
		fmt.Sprintf("LIVED:lint/sample/a,bxc.go:3:40:ARITHMETIC_BASE\t%x\t%s\n", sha256.Sum256([]byte(shardMultiplySource)), survivorReason)
	root := mutationModule(t, "", shardArithmeticTest, reviews)
	require.NoError(t, root.Remove("lint/sample/sample.go"))
	mutationWriteFile(t, root, "lint/sample/a,b.c.go", shardAddSource)
	mutationWriteFile(t, root, "lint/sample/a,bxc.go", shardMultiplySource)

	for _, tc := range disjointShardCases {
		t.Run(tc.shard, func(t *testing.T) {
			cmd := mutationCommand(t, root.Name())
			cmd.Env = append(cmd.Environ(), "LINT_MUTATION_SHARD="+tc.shard)

			output, err := cmd.CombinedOutput()

			require.NoError(t, err, "%s", output)
			assert.Contains(t, string(output), "Killed: 0. Lived: 1. Not covered: 0.")
			assert.Contains(t, string(output), "LIVED ARITHMETIC_BASE at "+tc.file+":")
			assert.NotContains(t, string(output), tc.otherFile)
		})
	}
	t.Run("empty-shard", func(t *testing.T) {
		cmd := mutationCommand(t, root.Name())
		cmd.Env = append(cmd.Environ(), "LINT_MUTATION_SHARD=3/3")

		output, err := cmd.CombinedOutput()

		require.NotNil(t, cmd.ProcessState, "%v\n%s", err, output)
		assert.Equal(t, 1, cmd.ProcessState.ExitCode(), "%s", output)
		assert.Contains(t, string(output), "selects no files")
	})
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
	cmd.Env = slices.DeleteFunc(cmd.Environ(), func(entry string) bool {
		return strings.HasPrefix(entry, "LINT_MUTATION_SHARD=")
	})
	return cmd
}
