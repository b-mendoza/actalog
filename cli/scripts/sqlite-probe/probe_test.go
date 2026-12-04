package main

import (
	"bytes"
	"context"
	"database/sql"
	"errors"
	"fmt"
	"io/fs"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"syscall"
	"testing"
	"time"

	"actalog/scripts/sqlite-probe/db"
)

type probeTestMode struct {
	journal       string
	sync          string
	effectiveSync string
	sidecar       string
}

var probeTestModes = []probeTestMode{
	{journal: "DELETE", sync: "EXTRA", effectiveSync: "3", sidecar: "-journal"},
	{journal: "WAL", sync: "FULL", effectiveSync: "2", sidecar: "-wal"},
}

func TestProbe(t *testing.T) {
	binary := buildProbe(t)
	for _, mode := range probeTestModes {
		t.Run(mode.journal+"_"+mode.sync, func(t *testing.T) {
			t.Run("commit", func(t *testing.T) {
				dir := probeTestStore(t)
				const commits = 3
				const wantRows = 1 + 64 + commits
				report := runProbe(t, append(mode.args("commit", dir), "-commits", strconv.Itoa(commits)),
					"effective.journal_mode="+strings.ToLower(mode.journal),
					"effective.synchronous="+mode.effectiveSync,
					fmt.Sprintf("rows=%d point=verify", wantRows),
				)
				checkCommitMeasurements(t, report, commits)
				queries := closedProbeDB(t, dir)
				checkProbeRows(t, queries, wantRows)
				bodies, err := queries.CountBatchBodies(t.Context())
				if err != nil || bodies != 64 {
					t.Errorf("rows with 65536-byte bodies = %d, want 64 (error: %v)", bodies, err)
				}
			})
			t.Run("interrupt_recover", func(t *testing.T) { testProbeRecovery(t, binary, mode) })
			t.Run("privacy", func(t *testing.T) { testProbePrivacy(t, mode) })
		})
	}
}

func checkCommitMeasurements(t *testing.T, report string, commits int) {
	t.Helper()
	want := []string{"op=single transactions=1", "op=batch transactions=1"}
	for i := 1; i <= commits; i++ {
		want = append(want, "op=commit-"+strconv.Itoa(i)+" transactions=1")
	}
	var got []string
	transactions := 0
	for line := range strings.SplitSeq(report, "\n") {
		op, _, measured := strings.Cut(line, " ns=")
		switch {
		case line == "event_transactions=1":
			transactions++
		case measured && isCommitMeasurement(op):
			got = append(got, fmt.Sprintf("%s transactions=%d", op, transactions))
			transactions = 0
		}
	}
	if !slices.Equal(got, want) {
		t.Errorf("measured commit operations = %v, want %v", got, want)
	}
	if !strings.Contains("\n"+report, fmt.Sprintf("\nlatency_ns count=%d ", commits)) {
		t.Errorf("missing latency count %d:\n%s", commits, report)
	}
}

func isCommitMeasurement(op string) bool {
	return op == "op=single" || op == "op=batch" || strings.HasPrefix(op, "op=commit-")
}

func testProbeRecovery(t *testing.T, binary string, mode probeTestMode) {
	t.Helper()
	dir := probeTestStore(t)
	interruptProbe(t, binary, dir, mode)
	name := databaseName + mode.sidecar
	info, err := os.Stat(filepath.Join(dir, name))
	if err != nil {
		t.Fatal(err)
	}
	minSize := int64(1)
	if mode.sidecar == "-wal" {
		minSize = 1<<20 + 1
	}
	if !info.Mode().IsRegular() || info.Size() < minSize {
		t.Errorf("interrupted sidecar %s has mode %s and %d bytes, want a regular file with at least %d bytes", name, info.Mode(), info.Size(), minSize)
	}

	report := runProbe(t, mode.args("recover", dir), "rows=2 point=verify")
	for sample, want := range map[string]bool{
		"before-open path=" + name:                      true,
		"before-close path=" + databaseName:             true,
		"after-close path=" + databaseName + "-journal": false,
		"after-close path=" + databaseName + "-wal":     false,
		"after-close path=" + databaseName + "-shm":     false,
	} {
		if strings.Contains("\n"+report, "\nfile point="+sample+" present=true ") != want {
			t.Errorf("recovery sample %q present=%t, want %t:\n%s", sample, !want, want, report)
		}
	}
	checkProbeRows(t, closedProbeDB(t, dir), 2)
}

func interruptProbe(t *testing.T, binary string, dir string, mode probeTestMode) {
	t.Helper()
	ctx, cancel := context.WithTimeout(t.Context(), 30*time.Second)
	defer cancel()
	// exec replaces the shell so Wait reports the probe's signal, not a shell exit code.
	cmd := exec.CommandContext(ctx, "/bin/sh", "-c", `exec "$PROBE_BINARY" run -scenario interrupt -dir "$PROBE_DIR" -journal "$PROBE_JOURNAL" -sync "$PROBE_SYNC"`)
	cmd.Env = append(cmd.Environ(), "PROBE_BINARY="+binary, "PROBE_DIR="+dir, "PROBE_JOURNAL="+mode.journal, "PROBE_SYNC="+mode.sync)
	var stdout, stderr bytes.Buffer
	cmd.Stdout, cmd.Stderr = &stdout, &stderr
	err := cmd.Run()
	if ctx.Err() != nil {
		t.Fatalf("interrupt did not finish before its deadline: %v\nstdout:\n%s\nstderr:\n%s", ctx.Err(), &stdout, &stderr)
	}
	var exit *exec.ExitError
	if !errors.As(err, &exit) {
		t.Fatalf("interrupt must die from signal 9: %v\nstdout:\n%s\nstderr:\n%s", err, &stdout, &stderr)
	}
	if status, ok := exit.Sys().(syscall.WaitStatus); !ok || !status.Signaled() || status.Signal() != syscall.SIGKILL {
		t.Fatalf("interrupt wait status = %v, want signal 9\nstdout:\n%s\nstderr:\n%s", exit.Sys(), &stdout, &stderr)
	}
	if !slices.Contains(strings.Split(stdout.String(), "\n"), "rows=2 point=verify") {
		t.Errorf("interrupt report missing verified rows:\n%s", &stdout)
	}
}

func testProbePrivacy(t *testing.T, mode probeTestMode) {
	t.Helper()
	dir := probeTestStore(t)
	report := runProbe(t, mode.args("privacy", dir),
		"rows=64 point=baseline",
		"rows=64 point=after-restrict",
		"rows=64 point=after-rewrite",
		"rows=64 point=after-checkpoint",
	)
	var baseline, final int
	for line := range strings.SplitSeq(report, "\n") {
		if !strings.Contains(line, " present=true ") {
			continue
		}
		point, _, _ := strings.Cut(line, " path=")
		switch {
		case point == "file point=baseline" && baseline == 0:
			baseline = sentinelCount(t, line)
		case point == "file point=after-checkpoint":
			final = max(final, sentinelCount(t, line))
		}
	}
	if baseline == 0 {
		t.Errorf("privacy report needs a positive baseline sentinel count:\n%s", report)
	}
	if final != 0 {
		t.Errorf("sentinel remains at final snapshot:\n%s", report)
	}
	checkStoreSentinel(t, dir)
	checkProbeRows(t, closedProbeDB(t, dir), 64)
}

func sentinelCount(t *testing.T, line string) int {
	t.Helper()
	_, value, _ := strings.Cut(line, " sentinel=")
	count, err := strconv.Atoi(value)
	if err != nil || count < 0 {
		t.Fatalf("invalid sentinel count: %q", line)
	}
	return count
}

func checkStoreSentinel(t *testing.T, dir string) {
	t.Helper()
	store := os.DirFS(dir)
	files, err := fs.ReadDir(store, ".")
	if err != nil {
		t.Fatal(err)
	}
	for _, file := range files {
		if !file.Type().IsRegular() {
			t.Fatalf("unexpected non-regular store file %q", file.Name())
		}
		data, err := fs.ReadFile(store, file.Name())
		if err != nil {
			t.Fatal(err)
		}
		if bytes.Contains(data, []byte(sentinel)) {
			t.Errorf("sentinel remains in %q after close", file.Name())
		}
	}
}

func buildProbe(t *testing.T) string {
	t.Helper()
	binDir := t.TempDir()
	build := exec.CommandContext(t.Context(), "go", "install", ".")
	build.Env = append(build.Environ(), "GOBIN="+binDir)
	if output, err := build.CombinedOutput(); err != nil {
		t.Fatalf("build probe: %v\n%s", err, output)
	}
	return filepath.Join(binDir, "sqlite-probe")
}

func probeTestStore(t *testing.T) string {
	t.Helper()
	parent, err := filepath.EvalSymlinks(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	return filepath.Join(parent, "store")
}

func (mode probeTestMode) args(scenario string, dir string) []string {
	return []string{"run", "-scenario", scenario, "-dir", dir, "-journal", mode.journal, "-sync", mode.sync}
}

func runProbe(t *testing.T, args []string, wantLines ...string) string {
	t.Helper()
	var stdout, stderr bytes.Buffer
	if status := command(args, strings.NewReader(""), &stdout, &stderr); status != 0 || stderr.Len() != 0 {
		t.Fatalf("probe exit: %d\nstdout:\n%s\nstderr:\n%s", status, &stdout, &stderr)
	}
	report := stdout.String()
	lines := strings.Split(report, "\n")
	for _, want := range wantLines {
		if !slices.Contains(lines, want) {
			t.Errorf("probe report missing %q:\n%s", want, report)
		}
	}
	return report
}

func closedProbeDB(t *testing.T, dir string) *db.Queries {
	t.Helper()
	// Read the closed database image without creating or changing sidecar files.
	dsn := url.URL{Scheme: "file", Path: filepath.Join(dir, databaseName), RawQuery: "mode=ro&immutable=1"}
	pool, err := sql.Open("sqlite", dsn.String())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if err := pool.Close(); err != nil {
			t.Error(err)
		}
	})
	return db.New(pool)
}

func checkProbeRows(t *testing.T, queries *db.Queries, want int64) {
	t.Helper()
	rows, err := queries.CountEvents(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	if rows != want {
		t.Errorf("store rows = %d, want %d", rows, want)
	}
}

func TestRejectStoreAlias(t *testing.T) {
	parent, err := filepath.EvalSymlinks(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	alias := filepath.Join(t.TempDir(), "alias")
	if err := os.Symlink(parent, alias); err != nil {
		t.Fatal(err)
	}
	dir := filepath.Join(alias, "store")
	var stdout, stderr bytes.Buffer
	status := command(probeTestModes[0].args("commit", dir), strings.NewReader(""), &stdout, &stderr)
	if status != 2 || !strings.Contains(stderr.String(), "symlink") {
		t.Fatalf("alias: exit=%d stderr=%q", status, &stderr)
	}
	if _, err := os.Lstat(dir); !errors.Is(err, os.ErrNotExist) {
		t.Fatalf("alias created store: %v", err)
	}
}
