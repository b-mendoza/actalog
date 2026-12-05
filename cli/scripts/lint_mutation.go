//go:build ignore

// Run Gremlins against the analyzer fixtures and check the reviewed survivors.
package main

import (
	"bufio"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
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

	reportPath := filepath.Join(work, "report.json")
	cmd := exec.Command("go", "-C", work, "tool", "gremlins", "unleash",
		"--integration", "--coverpkg=./lint/...", "--invert-logical",
		`--exclude-files=(^|/)(testdata/|cmd/analyzers/main\.go$)`,
		"--workers=6", "--timeout-min=25s", "--output-statuses=lctv", "--output="+reportPath)
	// Gremlins halves the worker count in integration mode.
	cmd.Env = append(os.Environ(), "GOMAXPROCS=3")
	cmd.Stdout, cmd.Stderr = os.Stdout, os.Stderr
	if err := cmd.Run(); err != nil {
		return fmt.Errorf("run Gremlins: %w", err)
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
	return checkReport(reportPath, work)
}

func checkReport(path, sourceRoot string) error {
	data, err := os.ReadFile(path)
	if err != nil {
		return err
	}
	var results report
	if err := json.Unmarshal(data, &results); err != nil {
		return fmt.Errorf("read Gremlins report: %w", err)
	}
	accepted, err := readSurvivors()
	if err != nil {
		return err
	}

	var total, reviewed int
	var unreviewed []string
	for _, file := range results.Files {
		name := filepath.FromSlash(file.Name)
		if !filepath.IsLocal(name) || !strings.HasPrefix(filepath.ToSlash(name), "lint/") {
			return fmt.Errorf("unexpected mutation path: %q", file.Name)
		}
		source, err := os.ReadFile(filepath.Join(sourceRoot, name))
		if err != nil {
			return err
		}
		lines := strings.Split(string(source), "\n")
		for _, item := range file.Mutations {
			switch item.Status {
			case "KILLED", "LIVED", "NOT COVERED", "TIMED OUT", "NOT VIABLE":
				total++
			default:
				return fmt.Errorf("unexpected mutation status: %q", item.Status)
			}
			if item.Status != "LIVED" {
				continue
			}
			if item.Line < 1 || item.Line > len(lines) || item.Column < 1 || item.Column > len(lines[item.Line-1]) {
				return fmt.Errorf("invalid mutation location: %s:%d:%d", file.Name, item.Line, item.Column)
			}
			key := survivorKey(file.Name, lines, item)
			if accepted[key] {
				reviewed++
				continue
			}
			unreviewed = append(unreviewed, fmt.Sprintf("%s:%d:%d: %s", file.Name, item.Line, item.Column, key))
		}
	}
	if results.Module != "actalog" || total == 0 {
		return errors.New("Gremlins did not report analyzer mutations")
	}

	sort.Strings(unreviewed)
	for _, item := range unreviewed {
		fmt.Printf("Unreviewed survivor: %s\n", item)
	}
	fmt.Printf("Reviewed survivors: %d. Unreviewed survivors: %d.\n", reviewed, len(unreviewed))
	if len(unreviewed) > 0 {
		return errors.New("add a fixture that kills each new survivor or record a reason in " + survivorList)
	}
	return nil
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
	return fmt.Sprintf("%s:%s:%d:%d:%s", file, item.Type, item.Column, occurrence, strconv.Quote(line))
}

func readSurvivors() (map[string]bool, error) {
	file, err := os.Open(survivorList)
	if err != nil {
		return nil, err
	}
	defer file.Close()
	accepted := make(map[string]bool)
	for lines := bufio.NewScanner(file); ; {
		if !lines.Scan() {
			return accepted, lines.Err()
		}
		line := strings.TrimSpace(lines.Text())
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		key, reason, ok := strings.Cut(line, "\t")
		if !ok || key == "" || strings.TrimSpace(reason) == "" || accepted[key] {
			return nil, fmt.Errorf("invalid or duplicate survivor entry: %q", line)
		}
		accepted[key] = true
	}
}
