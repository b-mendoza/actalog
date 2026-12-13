//go:build ignore

// Run Gremlins against the analyzer fixtures and check the mutation reviews.
package main

import (
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"maps"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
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

type report struct {
	Module string `json:"go_module"`
	Files  []struct {
		Name      string     `json:"file_name"`
		Mutations []mutation `json:"mutations"`
	} `json:"files"`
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

	work, err := os.MkdirTemp("", "lint-mutation-")
	if err != nil {
		return err
	}
	return errors.Join(checkMutations(work), os.RemoveAll(work))
}

func checkMutations(work string) error {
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

	// Gremlins v0.7.0 discards go test output and maps exit 1 to KILLED.
	// The report has no separate build result, so failed builds count as completed tests.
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
