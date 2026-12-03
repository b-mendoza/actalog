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

const batchPayloadCapacity = 4 << 20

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
			t.Run("commit", func(t *testing.T) { testProbeCommit(t, mode) })
			t.Run("interrupt_recover", func(t *testing.T) {
				dir := probeTestStore(t)
				interruptProbe(t, binary, dir, mode)
				recovered := invokeProbe(mode.args("recover", dir))
				recovered.requireSuccess(t)
				recovered.requireLine(t, "rows=2 point=verify")
				checkRecoverySnapshots(t, recovered, mode)
				checkProbeRows(t, dir, 2)
			})
			t.Run("privacy", func(t *testing.T) { testProbePrivacy(t, mode) })
		})
	}
	t.Run("invalid_journal_flag", testInvalidJournalFlag)
}

func testProbeCommit(t *testing.T, mode probeTestMode) {
	t.Helper()
	dir := probeTestStore(t)
	const commits = 3
	result := invokeProbe(append(mode.args("commit", dir), "-commits", strconv.Itoa(commits)))
	result.requireSuccess(t)
	result.requireLine(t, "effective.journal_mode="+strings.ToLower(mode.journal))
	result.requireLine(t, "effective.synchronous="+mode.effectiveSync)
	const wantRows = 1 + 64 + commits
	result.requireLine(t, fmt.Sprintf("rows=%d point=verify", wantRows))
	checkCommitMeasurements(t, result.stdout, commits)
	checkProbeRows(t, dir, wantRows)
	checkBatchBodies(t, dir)
	if size := probeFileSize(t, filepath.Join(dir, databaseName)); size < batchPayloadCapacity {
		t.Errorf("closed commit database is %d bytes, want at least %d", size, batchPayloadCapacity)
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
		if line == "event_transactions=1" {
			transactions++
			continue
		}
		op, _, measured := strings.Cut(line, " ns=")
		if measured && isCommitMeasurement(op) {
			got = append(got, fmt.Sprintf("%s transactions=%d", op, transactions))
			transactions = 0
		}
	}
	if !slices.Equal(got, want) {
		t.Errorf("measured commit operations = %v, want %v", got, want)
	}
	probeResult{stdout: report}.requirePrefix(t, fmt.Sprintf("latency_ns count=%d ", commits))
}

func isCommitMeasurement(op string) bool {
	return op == "op=single" || op == "op=batch" || strings.HasPrefix(op, "op=commit-")
}

func checkRecoverySnapshots(t *testing.T, result probeResult, mode probeTestMode) {
	t.Helper()
	for _, point := range recoverySnapshotPoints {
		result.requirePrefix(t, snapshotPath(point, databaseName))
	}
	result.requirePrefix(t, snapshotPath("before-open", databaseName+mode.sidecar))
	if mode.journal == "WAL" {
		result.requirePrefix(t, snapshotPath("before-open", databaseName+"-shm"))
		result.requirePrefix(t, snapshotPath("before-close", databaseName+"-wal"))
		result.requirePrefix(t, snapshotPath("before-close", databaseName+"-shm"))
	}
	for _, suffix := range probeSidecars {
		if result.hasPrefix(snapshotPath("after-close", databaseName+suffix)) {
			t.Errorf("recovery reported %s%s after close", databaseName, suffix)
		}
	}
}

func testInvalidJournalFlag(t *testing.T) {
	t.Helper()
	dir := probeTestStore(t)
	result := invokeProbe([]string{"run", "-scenario", "commit", "-dir", dir, "-journal", "MEMORY", "-sync", "EXTRA"})
	if result.status != 2 {
		t.Fatalf("invalid flag exit = %d, want exit 2\nstdout:\n%s\nstderr:\n%s", result.status, result.stdout, result.stderr)
	}
	if result.stdout != "" || !strings.Contains(result.stderr, "-journal") {
		t.Errorf("invalid journal flag needs a diagnostic only\nstdout:\n%s\nstderr:\n%s", result.stdout, result.stderr)
	}
	if _, err := os.Lstat(dir); !errors.Is(err, os.ErrNotExist) {
		t.Errorf("store must not exist after invalid flag: %v", err)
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
	probeResult{stdout: stdout.String()}.requireLine(t, "rows=2 point=verify")
	checkInterruptedSidecar(t, dir, mode)
}

func checkInterruptedSidecar(t *testing.T, dir string, mode probeTestMode) {
	t.Helper()
	path := filepath.Join(dir, databaseName+mode.sidecar)
	size := probeFileSize(t, path)
	if size == 0 {
		t.Errorf("interrupted sidecar %s is empty", path)
	}
	if mode.journal == "WAL" && size <= 1<<20 {
		t.Errorf("interrupted WAL is %d bytes, want more than 1 MiB of spill", size)
	}
}

func probeFileSize(t *testing.T, path string) int64 {
	t.Helper()
	info, err := os.Stat(path)
	if err != nil {
		t.Fatal(err)
	}
	if !info.Mode().IsRegular() {
		t.Fatalf("%s has mode %s, want a regular file", path, info.Mode())
	}
	return info.Size()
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

type probeResult struct {
	stdout string
	stderr string
	status int
}

func invokeProbe(args []string) probeResult {
	var stdout, stderr bytes.Buffer
	status := command(args, strings.NewReader(""), &stdout, &stderr)
	return probeResult{stdout: stdout.String(), stderr: stderr.String(), status: status}
}

func (result probeResult) requireSuccess(t *testing.T) {
	t.Helper()
	if result.status != 0 || result.stderr != "" {
		t.Fatalf("probe exit: %d\nstdout:\n%s\nstderr:\n%s", result.status, result.stdout, result.stderr)
	}
}

func (result probeResult) requireLine(t *testing.T, want string) {
	t.Helper()
	if !slices.Contains(strings.Split(result.stdout, "\n"), want) {
		t.Errorf("probe report missing %q:\n%s", want, result.stdout)
	}
}

func snapshotPath(point string, name string) string {
	return "file point=" + point + " path=" + name + " present=true "
}

func (result probeResult) requirePrefix(t *testing.T, prefix string) {
	t.Helper()
	if !result.hasPrefix(prefix) {
		t.Errorf("probe report missing line starting with %q:\n%s", prefix, result.stdout)
	}
}

func (result probeResult) hasPrefix(prefix string) bool {
	for line := range strings.SplitSeq(result.stdout, "\n") {
		if strings.HasPrefix(line, prefix) {
			return true
		}
	}
	return false
}

var (
	recoverySnapshotPoints = []string{"before-open", "before-close", "after-close"}
	privacySnapshotPoints  = []string{"baseline", "after-restrict", "after-rewrite"}
	probeSidecars          = []string{"-journal", "-wal", "-shm"}
)

func checkPrivacySnapshots(t *testing.T, result probeResult, mode probeTestMode) {
	t.Helper()
	for _, point := range privacySnapshotPoints {
		result.requirePrefix(t, snapshotPath(point, databaseName))
		if mode.journal == "WAL" {
			result.requirePrefix(t, snapshotPath(point, databaseName+"-wal"))
			result.requirePrefix(t, snapshotPath(point, databaseName+"-shm"))
		}
	}
	prefix := snapshotPath("baseline", databaseName)
	for line := range strings.SplitSeq(result.stdout, "\n") {
		if strings.HasPrefix(line, prefix) {
			checkBaselineCapacity(t, line)
			return
		}
	}
}

func checkBaselineCapacity(t *testing.T, line string) {
	t.Helper()
	_, rest, _ := strings.Cut(line, " bytes=")
	value, _, _ := strings.Cut(rest, " ")
	size, err := strconv.ParseInt(value, 10, 64)
	if err != nil || size < batchPayloadCapacity {
		t.Errorf("baseline database must be at least %d bytes: %s", batchPayloadCapacity, line)
	}
}

func testProbePrivacy(t *testing.T, mode probeTestMode) {
	t.Helper()
	dir := probeTestStore(t)
	result := invokeProbe(mode.args("privacy", dir))
	result.requireSuccess(t)
	result.requireLine(t, "rows=64 point=baseline")
	result.requireLine(t, "rows=64 point=after-restrict")
	result.requireLine(t, "rows=64 point=after-rewrite")
	result.requireLine(t, "rows=64 point=after-checkpoint")
	checkPrivacySnapshots(t, result, mode)
	if !hasBaselineSentinel(t, result.stdout) {
		t.Errorf("privacy report needs a positive baseline sentinel count:\n%s", result.stdout)
	}
	files := checkFinalSnapshot(t, result.stdout)
	if !files[databaseName] {
		t.Error("missing final database sample")
	}
	if mode.journal == "WAL" && (!files[databaseName+"-wal"] || !files[databaseName+"-shm"]) {
		t.Error("missing final WAL or shared memory sample")
	}
	checkStoreSentinel(t, dir)
	checkProbeRows(t, dir, 64)
}

func hasBaselineSentinel(t *testing.T, report string) bool {
	t.Helper()
	for line := range strings.SplitSeq(report, "\n") {
		if strings.HasPrefix(line, "file point=baseline ") && !strings.HasSuffix(line, " present=false") && sentinelCount(t, line) > 0 {
			return true
		}
	}
	return false
}

func checkFinalSnapshot(t *testing.T, report string) map[string]bool {
	t.Helper()
	files := make(map[string]bool)
	for line := range strings.SplitSeq(report, "\n") {
		path, final := strings.CutPrefix(line, "file point=after-checkpoint path=")
		if !final || strings.HasSuffix(line, " present=false") {
			continue
		}
		name, _, _ := strings.Cut(path, " ")
		files[name] = true
		if sentinelCount(t, line) != 0 {
			t.Errorf("sentinel remains at final snapshot: %q", line)
		}
	}
	return files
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
	root, err := os.OpenRoot(dir)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if closeErr := root.Close(); closeErr != nil {
			t.Error(closeErr)
		}
	})
	files, err := fs.ReadDir(root.FS(), ".")
	if err != nil {
		t.Fatal(err)
	}
	for _, file := range files {
		checkFileSentinel(t, root, file)
	}
}

func checkFileSentinel(t *testing.T, root *os.Root, entry fs.DirEntry) {
	t.Helper()
	if !entry.Type().IsRegular() {
		t.Fatalf("unexpected non-regular store file %q", entry.Name())
	}
	data, err := root.ReadFile(entry.Name())
	if err != nil {
		t.Fatal(err)
	}
	if bytes.Contains(data, []byte(sentinel)) {
		t.Errorf("sentinel remains in %q after close", entry.Name())
	}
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

func checkBatchBodies(t *testing.T, dir string) {
	t.Helper()
	n, err := closedProbeDB(t, dir).CountBatchBodies(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	if n != 64 {
		t.Errorf("rows with 65536-byte bodies = %d, want 64", n)
	}
}

func checkProbeRows(t *testing.T, dir string, want int64) {
	t.Helper()
	rows, err := closedProbeDB(t, dir).CountEvents(t.Context())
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
	result := invokeProbe(probeTestModes[0].args("commit", dir))
	if result.status != 2 || !strings.Contains(result.stderr, "symlink") {
		t.Fatalf("alias: exit=%d stderr=%q", result.status, result.stderr)
	}
	if _, err := os.Lstat(dir); !errors.Is(err, os.ErrNotExist) {
		t.Fatalf("alias created store: %v", err)
	}
}
