//go:build ignore

// Run Gremlins against the analyzer fixtures and check the mutation reviews.
package main

import (
	"bufio"
	"cmp"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"io"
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
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

func run(args []string) error {
	if len(args) == 1 {
		results, err := readReport(args[0])
		if err != nil {
			return err
		}
		return reviewReport(results, ".")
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
	defer os.RemoveAll(work)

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

	dryReportPath := filepath.Join(work, "dry-run.json")
	expected, err := runGremlins(append(gremlinsArgs, "--dry-run"), env, dryReportPath)
	if err != nil {
		return err
	}
	if shard.total > 1 {
		var excludeArg string
		expected, excludeArg = selectMutationShard(expected, shard)
		if excludeArg != "" {
			gremlinsArgs = append(gremlinsArgs, excludeArg)
		}
	}
	reportPath := filepath.Join(work, "report.json")
	results, err := runGremlins(gremlinsArgs, env, reportPath)
	if err != nil {
		return err
	}
	if err := checkMissingMutations(expected, results); err != nil {
		return err
	}
	if output := os.Getenv("LINT_MUTATION_REPORT"); output != "" {
		data, err := os.ReadFile(reportPath)
		if err != nil {
			return err
		}
		if err := os.WriteFile(output, data, 0o600); err != nil {
			return err
		}
	}
	return reviewReport(results, work)
}

func runGremlins(args, env []string, path string) (report, error) {
	cmd := exec.Command("go", append(args, "--output="+path)...)
	cmd.Env = env
	var restoreErrors restoreErrorDetector
	cmd.Stdout = os.Stdout
	cmd.Stderr = io.MultiWriter(os.Stderr, &restoreErrors)
	if err := cmd.Run(); err != nil {
		return report{}, fmt.Errorf("run Gremlins: %w", err)
	}
	if restoreErrors.found {
		return report{}, errors.New("\nGremlins failed to restore a mutation. Check the diagnostic above.")
	}
	return readReport(path)
}

const restoreErrorMarker = "ERROR: failed to restore mutation at "

type restoreErrorDetector struct {
	tail  string
	found bool
}

func (d *restoreErrorDetector) Write(data []byte) (int, error) {
	if !d.found {
		chunk := d.tail + string(data)
		d.found = strings.Contains(chunk, restoreErrorMarker)
		tailStart := max(0, len(chunk)-len(restoreErrorMarker)+1)
		d.tail = strings.Clone(chunk[tailStart:])
	}
	return len(data), nil
}

type mutationLocation struct {
	file   string
	line   int
	column int
	kind   string
}

func checkMissingMutations(expected, results report) error {
	reported := make(map[mutationLocation]struct{})
	for _, file := range results.Files {
		for _, item := range file.Mutations {
			reported[mutationLocation{file.Name, item.Line, item.Column, item.Type}] = struct{}{}
		}
	}
	for _, file := range expected.Files {
		for _, item := range file.Mutations {
			if _, ok := reported[mutationLocation{file.Name, item.Line, item.Column, item.Type}]; !ok {
				return fmt.Errorf("Gremlins report is missing mutation at %s:%d:%d (%s)", file.Name, item.Line, item.Column, item.Type)
			}
		}
	}
	return nil
}

type mutationReviews struct {
	unreviewed  []string
	reviewAgain int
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

func reviewReport(results report, sourceRoot string) error {
	accepted, err := readSurvivors()
	if err != nil {
		return err
	}

	statusCounts := make(map[string]int)
	var survivors, uncovered mutationReviews
	var reviewAgain []string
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
		lines := strings.Split(string(source), "\n")
		for _, item := range file.Mutations {
			statusCounts[item.Status]++
			var reviews *mutationReviews
			switch item.Status {
			case "KILLED", "TIMED OUT", "NOT VIABLE":
				continue
			case "LIVED":
				reviews = &survivors
			case "NOT COVERED":
				reviews = &uncovered
			default:
				return fmt.Errorf("unexpected mutation status: %q", item.Status)
			}
			if item.Line < 1 || item.Line > len(lines) || item.Column < 1 || item.Column > len(lines[item.Line-1]) {
				return fmt.Errorf("invalid mutation location: %s:%d:%d", file.Name, item.Line, item.Column)
			}
			key := survivorKey(file.Name, lines, item)
			location := fmt.Sprintf("%s:%d:%d", file.Name, item.Line, item.Column)
			switch recorded, ok := accepted[key]; {
			case !ok:
				reviews.unreviewed = append(reviews.unreviewed, fmt.Sprintf("%s: %s\t%s", location, key, fileHash))
			case recorded != fileHash:
				reviews.reviewAgain++
				reviewAgain = append(reviewAgain, fmt.Sprintf("%s: %s (recorded %s, current %s)", location, key, recorded, fileHash))
			}
		}
	}
	if results.Module != "actalog" {
		return errors.New("Gremlins did not report analyzer mutations")
	}

	slices.Sort(survivors.unreviewed)
	for _, row := range survivors.unreviewed {
		fmt.Printf("Unreviewed survivor: %s\n", row)
	}
	slices.Sort(uncovered.unreviewed)
	for _, row := range uncovered.unreviewed {
		fmt.Printf("Unreviewed uncovered mutant: %s\n", row)
	}
	slices.Sort(reviewAgain)
	for _, row := range reviewAgain {
		fmt.Printf("Mutant to review again: %s\n", row)
	}
	fmt.Printf("Killed: %d. Reviewed survivors: %d. Unreviewed survivors: %d. Survivors to review again: %d. "+
		"Reviewed uncovered mutants: %d. Unreviewed uncovered mutants: %d. Uncovered mutants to review again: %d. "+
		"Timed out: %d. Not viable: %d.\n",
		statusCounts["KILLED"], statusCounts["LIVED"]-len(survivors.unreviewed)-survivors.reviewAgain, len(survivors.unreviewed), survivors.reviewAgain,
		statusCounts["NOT COVERED"]-len(uncovered.unreviewed)-uncovered.reviewAgain, len(uncovered.unreviewed), uncovered.reviewAgain,
		statusCounts["TIMED OUT"], statusCounts["NOT VIABLE"])

	var reviewErrors []error
	// Gremlins v0.7.0 discards go test output and maps exit 1 to KILLED.
	// The report has no separate build result, so failed builds count as completed tests.
	if statusCounts["KILLED"]+statusCounts["LIVED"] == 0 {
		reviewErrors = append(reviewErrors, errors.New("No mutant test finished. Check the Gremlins report."))
	}
	if statusCounts["TIMED OUT"] > 0 {
		reviewErrors = append(reviewErrors, errors.New("At least 1 mutant test timed out. Check the Gremlins report."))
	}
	if len(survivors.unreviewed) > 0 {
		reviewErrors = append(reviewErrors, errors.New("add a fixture that kills each new survivor or record a reason in "+survivorList))
	}
	if len(uncovered.unreviewed) > 0 {
		reviewErrors = append(reviewErrors, errors.New("add a test that covers each uncovered mutant's line or record a reason in "+survivorList))
	}
	if survivors.reviewAgain > 0 {
		reviewErrors = append(reviewErrors, fmt.Errorf("The file of %d reviewed survivors changed after the review. Read each reason again. "+
			"If it is still correct, record the current file hash in %s. If it is not, add a fixture that kills the survivor.", survivors.reviewAgain, survivorList))
	}
	if uncovered.reviewAgain > 0 {
		reviewErrors = append(reviewErrors, fmt.Errorf("The file of %d reviewed uncovered mutants changed after the review. Read each reason again. "+
			"If it is still correct, record the current file hash in %s. If it is not, add a test that covers the line.", uncovered.reviewAgain, survivorList))
	}
	return errors.Join(reviewErrors...)
}

func survivorKey(file string, lines []string, item mutation) string {
	// Use the source line instead of its number. The occurrence separates
	// identical lines in the same file.
	line := strings.TrimSpace(lines[item.Line-1])
	occurrence := 0
	for _, candidate := range lines[:item.Line] {
		if strings.TrimSpace(candidate) == line {
			occurrence++
		}
	}
	return fmt.Sprintf("%s:%s:%s:%d:%d:%q", item.Status, file, item.Type, item.Column, occurrence, line)
}

var survivorHashPattern = regexp.MustCompile(`^[0-9a-f]{64}$`)

// Each entry stores a status-prefixed key, file SHA-256 hash, and reason separated by tabs.
func readSurvivors() (map[string]string, error) {
	file, err := os.Open(survivorList)
	if err != nil {
		return nil, err
	}
	defer file.Close()
	accepted := make(map[string]string)
	lines := bufio.NewScanner(file)
	for lines.Scan() {
		line := lines.Text()
		trimmed := strings.TrimSpace(line)
		if trimmed == "" || strings.HasPrefix(trimmed, "#") {
			continue
		}
		fields := strings.Split(line, "\t")
		if len(fields) != 3 || strings.TrimSpace(fields[0]) == "" || !survivorHashPattern.MatchString(fields[1]) ||
			strings.TrimSpace(fields[2]) == "" || accepted[fields[0]] != "" {
			return nil, fmt.Errorf("invalid or duplicate survivor entry: %q", line)
		}
		accepted[fields[0]] = fields[1]
	}
	return accepted, lines.Err()
}
