//go:build ignore

// Run Gremlins against the analyzer fixtures and check the mutation reviews.
package main

import (
	"bufio"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"slices"
	"sort"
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

type report struct {
	Module string `json:"go_module"`
	Files  []struct {
		Name      string     `json:"file_name"`
		Mutations []mutation `json:"mutations"`
	} `json:"files"`
}

func main() {
	if err := run(os.Args[1:]); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

func run(args []string) error {
	// Recheck a saved report without running the mutant tests again.
	if len(args) == 1 {
		return checkReport(args[0], ".")
	}
	if len(args) != 0 {
		return errors.New("usage: go run scripts/lint_mutation.go [report.json]")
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
	if err := runGremlins(append(gremlinsArgs, "--dry-run", "--output="+dryReportPath), env); err != nil {
		return err
	}
	expected, err := readReport(dryReportPath)
	if err != nil {
		return err
	}
	reportPath := filepath.Join(work, "report.json")
	if err := runGremlins(append(gremlinsArgs, "--output="+reportPath), env); err != nil {
		return err
	}
	results, err := readReport(reportPath)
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

func runGremlins(args, env []string) error {
	cmd := exec.Command("go", args...)
	cmd.Env = env
	var restoreErrors restoreErrorDetector
	cmd.Stdout = os.Stdout
	cmd.Stderr = io.MultiWriter(os.Stderr, &restoreErrors)
	if err := cmd.Run(); err != nil {
		return fmt.Errorf("run Gremlins: %w", err)
	}
	if restoreErrors.found {
		return errors.New("\nGremlins failed to restore a mutation. Check the diagnostic above.")
	}
	return nil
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
	total       int
	unreviewed  []string
	reviewAgain int
}

func checkReport(path, sourceRoot string) error {
	results, err := readReport(path)
	if err != nil {
		return err
	}
	return reviewReport(results, sourceRoot)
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

	var killed, timedOut, notViable int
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
			var reviews *mutationReviews
			switch item.Status {
			case "KILLED":
				// Gremlins v0.7.0 discards go test output and maps exit 1 to KILLED.
				// The report has no separate build result, so failed builds count as completed tests.
				killed++
				continue
			case "LIVED":
				reviews = &survivors
			case "NOT COVERED":
				reviews = &uncovered
			case "TIMED OUT":
				timedOut++
				continue
			case "NOT VIABLE":
				notViable++
				continue
			default:
				return fmt.Errorf("unexpected mutation status: %q", item.Status)
			}
			if item.Line < 1 || item.Line > len(lines) || item.Column < 1 || item.Column > len(lines[item.Line-1]) {
				return fmt.Errorf("invalid mutation location: %s:%d:%d", file.Name, item.Line, item.Column)
			}
			key := survivorKey(file.Name, lines, item)
			location := fmt.Sprintf("%s:%d:%d", file.Name, item.Line, item.Column)
			reviews.total++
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

	sort.Strings(survivors.unreviewed)
	for _, item := range survivors.unreviewed {
		fmt.Printf("Unreviewed survivor: %s\n", item)
	}
	sort.Strings(uncovered.unreviewed)
	for _, item := range uncovered.unreviewed {
		fmt.Printf("Unreviewed uncovered mutant: %s\n", item)
	}
	sort.Strings(reviewAgain)
	for _, item := range reviewAgain {
		fmt.Printf("Mutant to review again: %s\n", item)
	}
	fmt.Printf("Killed: %d. Reviewed survivors: %d. Unreviewed survivors: %d. Survivors to review again: %d. "+
		"Reviewed uncovered mutants: %d. Unreviewed uncovered mutants: %d. Uncovered mutants to review again: %d. "+
		"Timed out: %d. Not viable: %d.\n",
		killed, survivors.total-len(survivors.unreviewed)-survivors.reviewAgain, len(survivors.unreviewed), survivors.reviewAgain,
		uncovered.total-len(uncovered.unreviewed)-uncovered.reviewAgain, len(uncovered.unreviewed), uncovered.reviewAgain,
		timedOut, notViable)

	var reviewErrors []error
	if killed+survivors.total == 0 {
		reviewErrors = append(reviewErrors, errors.New("No mutant test finished. Check the Gremlins report."))
	}
	if timedOut > 0 {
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
	return fmt.Sprintf("%s:%s:%s:%d:%d:%s", item.Status, file, item.Type, item.Column, occurrence, strconv.Quote(line))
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
	for lines := bufio.NewScanner(file); ; {
		if !lines.Scan() {
			return accepted, lines.Err()
		}
		line := lines.Text()
		trimmed := strings.TrimSpace(line)
		if trimmed == "" || strings.HasPrefix(trimmed, "#") {
			continue
		}
		fields := strings.Split(line, "\t")
		if len(fields) != 3 {
			return nil, fmt.Errorf("invalid or duplicate survivor entry: %q", line)
		}
		key, hash, reason := fields[0], fields[1], fields[2]
		if strings.TrimSpace(key) == "" || !survivorHashPattern.MatchString(hash) || strings.TrimSpace(reason) == "" || accepted[key] != "" {
			return nil, fmt.Errorf("invalid or duplicate survivor entry: %q", line)
		}
		accepted[key] = hash
	}
}
