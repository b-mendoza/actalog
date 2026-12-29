//go:build ignore

// Run Gremlins against the analyzer fixtures and check the mutation reviews.
package main

import (
	"cmp"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
)

const survivorList = "lint/mutation-survivors.txt"

type mutation struct {
	Type   string `json:"type"`
	Status string `json:"status"`
	Line   int    `json:"line"`
	Column int    `json:"column"`
}

func (m mutation) location(file string) string {
	return fmt.Sprintf("%s:%d:%d:%s", file, m.Line, m.Column, m.Type)
}

type reportFile struct {
	Name      string     `json:"file_name"`
	Mutations []mutation `json:"mutations"`
}

type report struct {
	Module string       `json:"go_module"`
	Files  []reportFile `json:"files"`
}

type mutationShard struct {
	index int
	total int
}

func parseMutationShard(value string) (mutationShard, error) {
	left, right, _ := strings.Cut(value, "/")
	index, indexErr := strconv.ParseUint(left, 10, strconv.IntSize-1)
	total, totalErr := strconv.ParseUint(right, 10, strconv.IntSize-1)
	if indexErr != nil || totalErr != nil || index < 1 || index > total {
		return mutationShard{}, fmt.Errorf("invalid LINT_MUTATION_SHARD %q: use i/n with decimal integers and 1 <= i <= n", value)
	}
	return mutationShard{index: int(index), total: int(total)}, nil
}

func partitionMutationFiles(counts map[string]int, shards int) map[string]int {
	files := slices.Collect(maps.Keys(counts))
	slices.SortFunc(files, func(a string, b string) int {
		if order := cmp.Compare(counts[b], counts[a]); order != 0 {
			return order
		}
		return strings.Compare(a, b)
	})
	// No assignment can reach past the number of files. Bound the allocation
	// independently of the value in the environment.
	loads := make([]int, min(shards, len(files)))
	assignments := make(map[string]int, len(files))
	for _, file := range files {
		lightest := slices.Index(loads, slices.Min(loads))
		assignments[file] = lightest + 1
		loads[lightest] += counts[file]
	}
	return assignments
}

func selectMutationShard(expected report, shard mutationShard) (report, string) {
	counts := make(map[string]int, len(expected.Files))
	for _, file := range expected.Files {
		counts[file.Name] = len(file.Mutations)
	}
	assignments := partitionMutationFiles(counts, shard.total)
	var excluded []string
	for _, file := range expected.Files {
		if assignments[file.Name] != shard.index {
			excluded = append(excluded, regexp.QuoteMeta(file.Name))
		}
	}
	if len(excluded) == 0 {
		return expected, ""
	}
	expected.Files = slices.DeleteFunc(expected.Files, func(file reportFile) bool {
		return assignments[file.Name] != shard.index
	})
	slices.Sort(excluded)
	return expected, "--exclude-files=^(?:" + strings.Join(excluded, "|") + ")$"
}

func main() {
	if err := run(os.Args[1:]); err != nil {
		if _, writeErr := fmt.Fprintln(os.Stderr, err); writeErr != nil {
			os.Exit(1)
		}
		os.Exit(1)
	}
}

func run(args []string) error {
	if len(args) == 1 {
		results, err := readReport(args[0])
		if err != nil {
			return err
		}
		return reviewReport(results, ".", nil)
	}
	if len(args) != 0 {
		return errors.New("usage: go run scripts/lint_mutation.go [report.json]")
	}

	var shard mutationShard
	if value, ok := os.LookupEnv("LINT_MUTATION_SHARD"); ok {
		var err error
		shard, err = parseMutationShard(value)
		if err != nil {
			return err
		}
	}

	work, err := os.MkdirTemp("", "lint-mutation-")
	if err != nil {
		return err
	}
	return errors.Join(checkMutations(work, shard), os.RemoveAll(work))
}

func checkMutations(work string, shard mutationShard) error {
	// Integration mode runs all tests in its module. Copy only the analyzer
	// tool and its fixtures, so it cannot run the application tests.
	for _, name := range []string{"go.mod", "go.sum"} {
		contents, err := os.ReadFile(name)
		if err != nil {
			return err
		}
		if err := os.WriteFile(filepath.Join(work, name), contents, 0o600); err != nil {
			return err
		}
	}
	if err := os.CopyFS(filepath.Join(work, "lint"), os.DirFS("lint")); err != nil {
		return err
	}

	configPath := filepath.Join(work, "gremlins.yaml")
	if err := os.WriteFile(configPath, []byte("{}"), 0o600); err != nil {
		return err
	}
	gremlinsArgs := []string{
		"-C", work, "tool", "gremlins", "unleash",
		"--config=" + configPath,
		"--integration", "--coverpkg=./lint/...", "--invert-logical",
		`--exclude-files=(^|/)(testdata/|cmd/analyzers/main\.go$)`,
		"--workers=6", "--timeout-min=25s", "--output-statuses=lctv",
	}
	// Gremlins halves the worker count in integration mode.
	env := slices.DeleteFunc(os.Environ(), func(entry string) bool {
		return strings.HasPrefix(entry, "GREMLINS_")
	})
	env = append(env, "GOMAXPROCS=3", "NO_COLOR=1")

	dryResults, err := runGremlins(append(slices.Clone(gremlinsArgs), "--dry-run"), env, filepath.Join(work, "dry-run.json"))
	if err != nil {
		return err
	}
	if shard.total > 1 {
		fileCount := len(dryResults.Files)
		var excludeArg string
		dryResults, excludeArg = selectMutationShard(dryResults, shard)
		if len(dryResults.Files) == 0 {
			return fmt.Errorf("LINT_MUTATION_SHARD=%d/%d selects no files: shard total exceeds the %d analyzer files", shard.index, shard.total, fileCount)
		}
		if excludeArg != "" {
			gremlinsArgs = append(gremlinsArgs, excludeArg)
		}
	}
	results, err := runGremlins(gremlinsArgs, env, filepath.Join(work, "report.json"))
	if err != nil {
		return err
	}

	expected := make(map[string]bool)
	for _, file := range dryResults.Files {
		for _, item := range file.Mutations {
			expected[item.location(file.Name)] = true
		}
	}
	return reviewReport(results, work, expected)
}

func runGremlins(args []string, env []string, path string) (report, error) {
	cmd := exec.Command("go", append(slices.Clone(args), "--output="+path)...)
	cmd.Env = env
	cmd.Stdout = os.Stdout
	cmd.Stderr = os.Stderr
	if err := cmd.Run(); err != nil {
		return report{}, fmt.Errorf("run Gremlins: %w", err)
	}
	return readReport(path)
}

func readReport(path string) (report, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return report{}, err
	}
	var results report
	if err := json.Unmarshal(data, &results); err != nil {
		return report{}, fmt.Errorf("read Gremlins report: %w", err)
	}
	return results, nil
}

func reviewReport(results report, sourceRoot string, expected map[string]bool) error {
	accepted, err := readSurvivors()
	if err != nil {
		return err
	}

	statusCounts := make(map[string]int)
	var reviewErrors []error
	for _, file := range results.Files {
		name := filepath.FromSlash(file.Name)
		if !filepath.IsLocal(name) || !strings.HasPrefix(filepath.ToSlash(name), "lint/") {
			return fmt.Errorf("unexpected mutation path: %q", file.Name)
		}
		source, err := os.ReadFile(filepath.Join(sourceRoot, name))
		if err != nil {
			return err
		}
		fileHash := fmt.Sprintf("%x", sha256.Sum256(source))
		for _, item := range file.Mutations {
			loc := item.location(file.Name)
			delete(expected, loc)
			statusCounts[item.Status]++
			switch item.Status {
			case "KILLED", "TIMED OUT", "NOT VIABLE":
				continue
			case "LIVED", "NOT COVERED":
				key := item.Status + ":" + loc
				if accepted[key] != fileHash {
					reviewErrors = append(reviewErrors, fmt.Errorf("review in %s: %s\t%s", survivorList, key, fileHash))
				}
			default:
				return fmt.Errorf("unexpected mutation status: %q", item.Status)
			}
		}
	}
	if results.Module != "actalog" {
		return errors.New("Gremlins did not report analyzer mutations")
	}
	if len(expected) > 0 {
		missing := slices.Sorted(maps.Keys(expected))
		return fmt.Errorf("Gremlins report is missing mutations: %s", strings.Join(missing, ", "))
	}

	if statusCounts["KILLED"]+statusCounts["LIVED"] == 0 {
		reviewErrors = append(reviewErrors, errors.New("No mutant test finished. Check the Gremlins report."))
	}
	if statusCounts["TIMED OUT"] > 0 {
		reviewErrors = append(reviewErrors, errors.New("At least 1 mutant test timed out. Check the Gremlins report."))
	}
	if err := errors.Join(reviewErrors...); err != nil {
		return err
	}
	_, err = fmt.Fprintf(os.Stdout, "Killed: %d. Lived: %d. Not covered: %d.\n",
		statusCounts["KILLED"], statusCounts["LIVED"], statusCounts["NOT COVERED"])
	return err
}

// Each entry stores a status-prefixed key, file SHA-256 hash, and reason separated by tabs.
func readSurvivors() (map[string]string, error) {
	data, err := os.ReadFile(survivorList)
	if err != nil {
		return nil, err
	}
	accepted := make(map[string]string)
	for raw := range strings.SplitSeq(string(data), "\n") {
		line := strings.TrimSuffix(raw, "\r")
		trimmed := strings.TrimSpace(line)
		if trimmed == "" || strings.HasPrefix(trimmed, "#") {
			continue
		}
		fields := strings.Split(line, "\t")
		_, duplicate := accepted[fields[0]]
		if len(fields) != 3 || strings.TrimSpace(fields[2]) == "" || duplicate {
			return nil, fmt.Errorf("invalid or duplicate survivor entry: %q", line)
		}
		accepted[fields[0]] = fields[1]
	}
	return accepted, nil
}
