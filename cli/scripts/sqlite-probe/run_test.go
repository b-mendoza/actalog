package main

import (
	"bytes"
	"context"
	"database/sql"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"runtime/debug"
	"slices"
	"strconv"
	"strings"
	"syscall"
	"testing"
	"time"

	"actalog/scripts/sqlite-probe/db"
)

// A child that hangs fails its own test at this deadline. The wait delay ends the wait when a process below the child keeps a pipe open.
const (
	childDeadline  = 2 * time.Minute
	childWaitDelay = 10 * time.Second
)

func privateParent(t *testing.T) string {
	t.Helper()
	parent, err := filepath.EvalSymlinks(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	if !regexp.MustCompile(`^/[A-Za-z0-9_./-]+$`).MatchString(parent) || filepath.Clean(parent) != parent {
		t.Fatalf("invalid test parent %q", parent)
	}
	return parent
}

func runArgs(dir string, pragmas ...string) []string {
	args := []string{"run", "-dir", dir, "-commits", "2", "-events", "3", "-body-bytes", "12", "-max-total-bytes", "1048576"}
	if len(pragmas) == 0 {
		pragmas = []string{"journal_mode=WAL"}
	}
	for _, pragma := range pragmas {
		args = append(args, "-pragma", pragma)
	}
	return args
}

func TestRunWorkload(t *testing.T) {
	for _, tc := range []struct{ journal, sync, effectiveJournal, effectiveSync string }{
		{"DELETE", "EXTRA", "delete", "3"},
		{"WAL", "FULL", "wal", "2"},
	} {
		t.Run(tc.journal, func(t *testing.T) {
			dir := filepath.Join(privateParent(t), "store")
			args := runArgs(dir, "journal_mode="+tc.journal, "synchronous="+tc.sync)
			var out, diag bytes.Buffer
			status := command(args, strings.NewReader(""), &out, &diag)
			if status != 0 || diag.Len() != 0 {
				t.Fatalf("status=%d: %s", status, &diag)
			}
			report := out.String()
			checkReportLines(t, report, func(rest string) bool { return rest == "" },
				"bounds.commits=2", "bounds.events_per_commit=3", "bounds.body_bytes=12", "bounds.max_total_bytes=1048576",
				"requested.pragma=journal_mode="+tc.journal, "requested.pragma=synchronous="+tc.sync,
				"effective.journal_mode="+tc.effectiveJournal, "effective.synchronous="+tc.effectiveSync,
				"transactions.completed=2", "events.committed=6", "rows.stored=6")
			checkReportLines(t, report, func(value string) bool { return value != "" },
				"probe.go=", "probe.os_arch=", "probe.sqlite=", "descriptors.baseline_start=", "descriptors.baseline_end=",
				"effective.wal_autocheckpoint=", "effective.fullfsync=", "effective.checkpoint_fullfsync=")
			version := regexp.MustCompile(`^\d+\.\d+\.\d+$`)
			checkReportLines(t, report, version.MatchString, "probe.driver="+driverModule+" v")
			uid := " uid=" + strconv.Itoa(os.Getuid()) + " "
			const first, second, closed = "stat point=commit-1 path=", "stat point=commit-2 path=", "stat point=after-close path="
			checkReportLines(t, report, func(value string) bool { return strings.HasPrefix(value, "present=true type=dir mode=0700"+uid) },
				first+". ", second+". ", closed+". ")
			checkReportLines(t, report, func(value string) bool { return strings.HasPrefix(value, "present=true type=file mode=0600"+uid) },
				first+"probe.db ", second+"probe.db ", closed+"probe.db ")
			checkReportLines(t, report, func(value string) bool {
				return value == "present=false" || strings.HasPrefix(value, "present=true type=file mode=")
			},
				first+"probe.db-journal ", second+"probe.db-journal ", closed+"probe.db-journal ",
				first+"probe.db-wal ", second+"probe.db-wal ", closed+"probe.db-wal ",
				first+"probe.db-shm ", second+"probe.db-shm ", closed+"probe.db-shm ")
			checkOnDisk(t, dir, os.ModeDir|0o700)
			path := filepath.Join(dir, "probe.db")
			checkOnDisk(t, path, 0o600)
			checkStoredBodies(t, path)
			checkEntries(t, dir, []string{databaseName})
		})
	}
	if os.Geteuid() != 0 {
		t.Run("unreadable directory", func(t *testing.T) { checkCreateFailure(t, 0o777, "directory") })
		t.Run("unwritable directory", func(t *testing.T) { checkCreateFailure(t, 0o200, "database") })
	}
	if runtime.GOOS == "linux" {
		t.Run("inherited set-group-ID", runInheritedMode)
	}
}

func checkCreateFailure(t *testing.T, mask int, target string) {
	t.Helper()
	dir := filepath.Join(privateParent(t), "store")
	defer syscall.Umask(syscall.Umask(mask))
	var out, diag bytes.Buffer
	status := command(runArgs(dir), strings.NewReader(""), &out, &diag)
	want := "probe: openat probe.db: permission denied\n"
	if target == "directory" {
		want = "probe: open " + dir + ": permission denied\n"
	}
	if status != 1 || diag.String() != want || strings.Contains(out.String(), "transactions.completed=") {
		t.Fatalf("status=%d diagnostic=%q report=%s", status, diag.String(), &out)
	}
}

func runInheritedMode(t *testing.T) {
	parent := privateParent(t)
	if err := os.Chmod(parent, os.ModeSetgid|0o700); err != nil {
		t.Fatal(err)
	}
	dir := filepath.Join(parent, "store")
	var out, diag bytes.Buffer
	status := command(runArgs(dir), strings.NewReader(""), &out, &diag)
	if status != 0 || diag.Len() != 0 {
		t.Fatalf("status=%d: %s", status, &diag)
	}
	info, err := os.Stat(dir)
	if err != nil {
		t.Fatal(err)
	}
	if info.Mode() != os.ModeDir|os.ModeSetgid|0o700 {
		t.Fatalf("directory did not inherit the expected mode: %v", info.Mode())
	}
	if !strings.Contains(out.String(), "\nstat point=after-close path=. present=true type=dir mode=2700 ") {
		t.Fatalf("missing inherited directory mode in report:\n%s", &out)
	}
}

func checkOnDisk(t *testing.T, path string, mode os.FileMode) {
	t.Helper()
	info, err := os.Lstat(path)
	if err != nil {
		t.Fatal(err)
	}
	stat, ok := info.Sys().(*syscall.Stat_t)
	if !ok || info.Mode() != mode || strconv.FormatUint(uint64(stat.Uid), 10) != strconv.Itoa(os.Getuid()) {
		t.Fatalf("invalid metadata for %s: %v", path, info)
	}
}

func checkStoredBodies(t *testing.T, path string) {
	t.Helper()
	const wantCount, wantBytes = 6, 12
	// The workload has closed this private database. Read it without creating WAL sidecars.
	pool, err := sql.Open("sqlite", "file:"+path+"?mode=ro&immutable=1")
	if err != nil {
		t.Fatal(err)
	}
	bodies, err := db.New(pool).ListEventBodies(t.Context())
	if readErr := errors.Join(err, pool.Close()); readErr != nil {
		t.Fatal(readErr)
	}
	if len(bodies) != wantCount {
		t.Fatalf("got %d event bodies, want %d", len(bodies), wantCount)
	}
	for i, body := range bodies {
		if len(body) != wantBytes {
			t.Errorf("event body %d has %d bytes, want %d", i+1, len(body), wantBytes)
		}
	}
}

func checkReportLines(t *testing.T, report string, valid func(string) bool, prefixes ...string) {
	t.Helper()
	for _, prefix := range prefixes {
		matches := slices.DeleteFunc(strings.Split(report, "\n"), func(line string) bool { return !strings.HasPrefix(line, prefix) })
		if len(matches) != 1 || !valid(strings.TrimPrefix(matches[0], prefix)) {
			t.Errorf("expected one valid report line starting with %q, got %q", prefix, matches)
		}
	}
}

type invalidCase struct {
	name  string
	flag  string
	value string
	why   string
}

func TestRunInvalidInput(t *testing.T) {
	cases := []invalidCase{
		{"relative", "-dir", "relative", "-dir requires a clean absolute directory path"},
		{"forbidden", "-dir", "bad?name", "-dir requires a clean absolute directory path"},
		{"unclean", "-dir", "./store", "-dir requires a clean absolute directory path"},
		{"missing-pragma", "-pragma", "", "missing -pragma"},
		{"separator", "-pragma", "journal_mode=WAL;x", `invalid value "journal_mode=WAL;x" for flag -pragma: unsupported pragma "journal_mode=WAL;x"`},
		{"unknown-pragma", "-pragma", "absent=ON", `invalid value "absent=ON" for flag -pragma: unsupported pragma "absent=ON"`},
		{"repeated-pragma", "append", "-pragma journal_mode=DELETE", `invalid value "journal_mode=DELETE" for flag -pragma: repeated pragma journal_mode`},
		{"missing-number", "-events", "", "-events must be between 1 and 64"},
		{"unknown-flag", "append", "-bogus", "flag provided but not defined: -bogus"},
		{"positional", "append", "extra", "unexpected positional argument"},
	}
	for _, n := range []struct {
		flag string
		max  int
	}{
		{"-commits", maxCommits},
		{"-events", maxEvents},
		{"-body-bytes", maxBody},
		{"-max-total-bytes", maxStorage},
	} {
		why := fmt.Sprintf("%s must be between 1 and %d", n.flag, n.max)
		cases = append(cases, invalidCase{n.flag + "-zero", n.flag, "0", why}, invalidCase{n.flag + "-over", n.flag, strconv.Itoa(n.max + 1), why})
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			parent := privateParent(t)
			t.Chdir(parent)
			args := tc.args(parent)
			var out, diag bytes.Buffer
			status := command(args, strings.NewReader(""), &out, &diag)
			checkFailure(t, status, 2, diag.String())
			if diag.String() != "probe: "+tc.why+"\n" {
				t.Fatalf("diagnostic=%q, want %q", diag.String(), tc.why)
			}
			if out.Len() != 0 {
				t.Fatalf("unexpected report: %s", &out)
			}
			checkEntries(t, parent, nil)
		})
	}
}

func (tc invalidCase) args(parent string) []string {
	args := runArgs(filepath.Join(parent, "store"))
	if tc.flag == "append" {
		return append(args, strings.Fields(tc.value)...)
	}
	i := slices.Index(args, tc.flag)
	if tc.value == "" {
		return slices.Delete(args, i, i+2)
	}
	args[i+1] = tc.value
	if tc.flag == "-dir" && tc.name != "relative" {
		args[i+1] = parent + "/" + tc.value
	}
	return args
}

func checkFailure(t *testing.T, status int, want int, diag string) {
	t.Helper()
	if status != want || strings.Count(diag, "\n") != 1 || strings.TrimSpace(diag) == "" {
		t.Fatalf("status=%d want=%d diagnostic=%q", status, want, diag)
	}
}

func checkEntries(t *testing.T, parent string, want []string) {
	t.Helper()
	entries, err := os.ReadDir(parent)
	if err != nil {
		t.Fatal(err)
	}
	var names []string
	for _, entry := range entries {
		names = append(names, entry.Name())
	}
	if !slices.Equal(names, want) {
		t.Fatalf("entries=%v, want %v", names, want)
	}
}

func TestFlagErrorDoesNotLeakToProcessStderr(t *testing.T) {
	// The child calls command with its own diagnostic buffer. Its stderr must remain empty.
	ctx, cancel := context.WithTimeout(t.Context(), childDeadline)
	defer cancel()
	child := exec.CommandContext(ctx, "go", "test", "-v", "-count=1", "-run=^TestRunInvalidInput$/^unknown-flag$", ".")
	child.WaitDelay = childWaitDelay
	output, err := child.CombinedOutput()
	if err != nil || !bytes.Contains(output, []byte("PASS: TestRunInvalidInput/unknown-flag")) || bytes.Contains(output, []byte("flag provided but not defined")) {
		t.Fatalf("flag error: %v, output=%q", err, output)
	}
}

func TestMainRunsCommand(t *testing.T) {
	ctx, cancel := context.WithTimeout(t.Context(), childDeadline)
	defer cancel()
	child := exec.CommandContext(ctx, "go", "run", ".", "trace-calls", "x")
	child.WaitDelay = childWaitDelay
	var out, diag bytes.Buffer
	child.Stdout, child.Stderr = &out, &diag
	// go run prints the exit status of the program at the end of its own stderr.
	if err := child.Run(); err == nil || out.Len() != 0 || !strings.HasSuffix(diag.String(), "probe: usage: probe trace-calls\nexit status 2\n") {
		t.Fatalf("go run: %v, stdout=%q stderr=%q", err, out.String(), diag.String())
	}
}

func TestDriverVersionMissing(t *testing.T) {
	version, err := driverVersionIn([]*debug.Module{{Path: "example.org/unrelated"}})
	want := "module " + driverModule + " is not in the build information"
	if version != "" || err == nil || err.Error() != want {
		t.Fatalf("version=%q error=%v, want empty version and %q", version, err, want)
	}
}

const identityEnv = "SQLITE_PROBE_TEST_IDENTITY_ERROR"

func TestRunDriverIdentity(t *testing.T) {
	if why := os.Getenv(identityEnv); why != "" {
		runWithoutIdentity(t, why)
		return
	}
	// The build information belongs to a binary, so a child builds one test binary for each case.
	for _, tc := range []struct{ name, flag, why string }{
		{"no build information", "-ldflags=-X=runtime.modinfo=", "build information is absent"},
		{"replaced driver", "-modfile=" + replacedModfile(t), "module " + driverModule + " has a replacement"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			ctx, cancel := context.WithTimeout(t.Context(), childDeadline)
			defer cancel()
			child := exec.CommandContext(ctx, "go", "test", "-v", "-count=1", "-timeout=30s", "-run=^TestRunDriverIdentity$", ".")
			child.WaitDelay = childWaitDelay
			child.Env = append(os.Environ(), identityEnv+"="+tc.why, "GOFLAGS="+os.Getenv("GOFLAGS")+" "+tc.flag)
			output, err := child.CombinedOutput()
			if err != nil || !bytes.Contains(output, []byte("--- PASS: TestRunDriverIdentity")) {
				t.Fatalf("child: %v, output:\n%s", err, output)
			}
		})
	}
}

// replacedModfile returns a copy of go.mod that replaces the driver module with the same version of that module.
func replacedModfile(t *testing.T) string {
	t.Helper()
	ctx, cancel := context.WithTimeout(t.Context(), childDeadline)
	defer cancel()
	list := exec.CommandContext(ctx, "go", "list", "-m", "-f", "replace {{.Path}} => {{.Path}} {{.Version}}", driverModule)
	list.WaitDelay = childWaitDelay
	replace, listErr := list.Output()
	mod, modErr := os.ReadFile("go.mod")
	sum, sumErr := os.ReadFile("go.sum")
	dir := privateParent(t)
	root, rootErr := os.OpenRoot(dir)
	if err := errors.Join(listErr, modErr, sumErr, rootErr); err != nil {
		t.Fatal(err)
	}
	// The go command reads go.sum from the directory of the -modfile argument.
	if err := errors.Join(root.WriteFile("go.mod", append(mod, replace...), 0o600), root.WriteFile("go.sum", sum, 0o600), root.Close()); err != nil {
		t.Fatal(err)
	}
	return filepath.Join(dir, "go.mod")
}

func runWithoutIdentity(t *testing.T, why string) {
	t.Helper()
	parent := privateParent(t)
	var out, diag bytes.Buffer
	status := command(runArgs(filepath.Join(parent, "store")), strings.NewReader(""), &out, &diag)
	if status != 1 || diag.String() != "probe: "+why+"\n" || out.Len() != 0 {
		t.Fatalf("status=%d diagnostic=%q report=%s", status, diag.String(), &out)
	}
	checkEntries(t, parent, nil)
}

func TestRunWithoutBaseline(t *testing.T) {
	args := runArgs(filepath.Join(privateParent(t), "store"))
	var limit syscall.Rlimit
	if err := syscall.Getrlimit(syscall.RLIMIT_NOFILE, &limit); err != nil {
		t.Fatal(err)
	}
	if err := syscall.Setrlimit(syscall.RLIMIT_NOFILE, &syscall.Rlimit{Max: limit.Max}); err != nil {
		t.Fatal(err)
	}
	var out, diag bytes.Buffer
	status := command(args, strings.NewReader(""), &out, &diag)
	if err := syscall.Setrlimit(syscall.RLIMIT_NOFILE, &limit); err != nil {
		t.Fatal(err)
	}
	if status != 1 || diag.String() != "probe: open /dev/fd: too many open files\n" || strings.Contains(out.String(), "descriptors.baseline_start=") {
		t.Fatalf("status=%d diagnostic=%q report=%s", status, diag.String(), &out)
	}
}

func TestRunConnectionError(t *testing.T) {
	args := runArgs(filepath.Join(privateParent(t), "store"), "synchronous=SELECT")
	var out, diag bytes.Buffer
	status := command(args, strings.NewReader(""), &out, &diag)
	if status != 1 || diag.String() != "probe: SQL logic error: near \"SELECT\": syntax error (1)\n" || strings.Contains(out.String(), "effective.") {
		t.Fatalf("status=%d diagnostic=%q report=%s", status, diag.String(), &out)
	}
}

func TestRunExistingDirectory(t *testing.T) {
	dir := privateParent(t)
	const content = "synthetic sentinel"
	file := filepath.Join(dir, "sentinel")
	if err := os.WriteFile(file, []byte(content), 0o600); err != nil {
		t.Fatal(err)
	}
	var out, diag bytes.Buffer
	status := command(runArgs(dir), strings.NewReader(""), &out, &diag)
	checkFailure(t, status, 1, diag.String())
	if !strings.Contains(diag.String(), dir) {
		t.Errorf("missing directory: %s", &diag)
	}
	checkEntries(t, dir, []string{"sentinel"})
	root, err := os.OpenRoot(dir)
	if err != nil {
		t.Fatal(err)
	}
	data, err := root.ReadFile("sentinel")
	if closeErr := root.Close(); closeErr != nil {
		t.Fatal(closeErr)
	}
	if err != nil || string(data) != content {
		t.Fatalf("sentinel changed: %q %v", data, err)
	}
}

func TestRunAtStorageLimit(t *testing.T) {
	parent := privateParent(t)
	args := []string{"run", "-dir", filepath.Join(parent, "control"), "-pragma", "journal_mode=DELETE", "-commits", "1", "-events", "1", "-body-bytes", "65536", "-max-total-bytes", "1048576"}
	var out, diag bytes.Buffer
	if status := command(args, strings.NewReader(""), &out, &diag); status != 0 || diag.Len() != 0 {
		t.Fatalf("control status=%d: %s", status, &diag)
	}
	limit := peakSample(t, out.String())
	args[2] = filepath.Join(parent, "limited")
	args[len(args)-1] = strconv.FormatInt(limit, 10)
	out.Reset()
	if status := command(args, strings.NewReader(""), &out, &diag); status != 0 || diag.Len() != 0 || !strings.HasSuffix(out.String(), "rows.stored=1\n") {
		t.Fatalf("at limit %d: status=%d diagnostic=%q report=%s", limit, status, diag.String(), &out)
	}
}

func peakSample(t *testing.T, report string) int64 {
	t.Helper()
	sums := make(map[string]int64)
	var peak int64
	for _, m := range regexp.MustCompile(`(?m)^stat point=(\S+) path=\S+ present=true type=file [^\n]* size=(\d+)$`).FindAllStringSubmatch(report, -1) {
		size, err := strconv.ParseInt(m[2], 10, 64)
		if err != nil {
			t.Fatal(err)
		}
		sums[m[1]] += size
		peak = max(peak, sums[m[1]])
	}
	return peak
}

func TestRunAfterCloseStorageLimit(t *testing.T) {
	dir := filepath.Join(privateParent(t), "store")
	args := []string{"run", "-dir", dir, "-pragma", "journal_mode=DELETE", "-pragma", "synchronous=EXTRA", "-commits", "1", "-events", "1", "-body-bytes", "65536", "-max-total-bytes", "32768"}
	var out, diag bytes.Buffer
	status := command(args, strings.NewReader(""), &out, &diag)
	checkFailure(t, status, 1, diag.String())
	info, err := os.Stat(filepath.Join(dir, databaseName))
	if err != nil {
		t.Fatal(err)
	}
	want := fmt.Sprintf("probe: storage limit exceeded: %d > 32768\n", info.Size())
	if info.Size() <= 32768 || diag.String() != want || !strings.Contains(out.String(), "stat point=after-close path=probe.db present=true") {
		t.Fatalf("diagnostic=%q, final size=%d, report:\n%s", diag.String(), info.Size(), &out)
	}
}

const (
	fileLimitEnv   = "SQLITE_PROBE_TEST_FILE_LIMIT"
	fileLimitBytes = 1 << 20
)

func TestRunInsertFailure(t *testing.T) {
	if os.Getenv(fileLimitEnv) != "" {
		runUnderFileLimit(t)
		return
	}
	// The limit is for a whole process, so a child takes it. The timeout of the child stops a run that hangs.
	ctx, cancel := context.WithTimeout(t.Context(), childDeadline)
	defer cancel()
	child := exec.CommandContext(ctx, "go", "test", "-v", "-count=1", "-timeout=30s", "-run=^TestRunInsertFailure$", ".")
	child.WaitDelay = childWaitDelay
	child.Env = append(os.Environ(), fileLimitEnv+"=1")
	output, err := child.CombinedOutput()
	if err != nil || !bytes.Contains(output, []byte("--- PASS: TestRunInsertFailure")) {
		t.Fatalf("child: %v, output:\n%s", err, output)
	}
}

func runUnderFileLimit(t *testing.T) {
	t.Helper()
	dir := filepath.Join(privateParent(t), "store")
	// One transaction of this size is above the page cache of SQLite, so an insert writes the database file past the limit.
	args := []string{"run", "-dir", dir, "-pragma", "journal_mode=DELETE", "-pragma", "synchronous=EXTRA", "-commits", "1", "-events", strconv.Itoa(maxEvents), "-body-bytes", strconv.Itoa(maxBody), "-max-total-bytes", strconv.Itoa(maxStorage)}
	var limit syscall.Rlimit
	if err := syscall.Getrlimit(syscall.RLIMIT_FSIZE, &limit); err != nil {
		t.Fatal(err)
	}
	limit.Cur = fileLimitBytes
	if err := syscall.Setrlimit(syscall.RLIMIT_FSIZE, &limit); err != nil {
		t.Fatal(err)
	}
	var out, diag bytes.Buffer
	status := command(args, strings.NewReader(""), &out, &diag)
	want := "probe: disk I/O error (778)\nSQL logic error: cannot rollback - no transaction is active (1)\n"
	if status != 1 || diag.String() != want {
		t.Fatalf("status=%d diagnostic=%q report=%s", status, diag.String(), &out)
	}
	for _, field := range []string{"stat point=", "descriptors.baseline_end=", "transactions.completed=", "events.committed=", "rows.stored="} {
		if strings.Contains(out.String(), field) {
			t.Fatalf("failed run printed %s", field)
		}
	}
}

func TestRunClosesDatabase(t *testing.T) {
	// With no collection, a finalizer cannot close a descriptor that the command left open.
	defer debug.SetGCPercent(debug.SetGCPercent(-1))
	dir := filepath.Join(privateParent(t), "store")
	var out, diag bytes.Buffer
	if status := command(runArgs(dir), strings.NewReader(""), &out, &diag); status != 0 || diag.Len() != 0 {
		t.Fatalf("status=%d: %s", status, &diag)
	}
	checkNoDescriptor(t, filepath.Join(dir, databaseName))
}

func checkNoDescriptor(t *testing.T, path string) {
	t.Helper()
	var file, open syscall.Stat_t
	if err := syscall.Stat(path, &file); err != nil {
		t.Fatal(err)
	}
	entries, err := os.ReadDir("/dev/fd")
	if err != nil {
		t.Fatal(err)
	}
	for _, entry := range entries {
		fd, parseErr := strconv.Atoi(entry.Name())
		if parseErr != nil {
			t.Fatal(parseErr)
		}
		// The descriptor of the listing itself is closed now, so its Fstat fails.
		if syscall.Fstat(fd, &open) == nil && open.Dev == file.Dev && open.Ino == file.Ino {
			t.Fatalf("descriptor %d of %s is open after the run", fd, path)
		}
	}
}

func TestRunStorageLimit(t *testing.T) {
	args := runArgs(filepath.Join(privateParent(t), "store"))
	args[slices.Index(args, "-max-total-bytes")+1] = "1"
	var out, diag bytes.Buffer
	status := command(args, strings.NewReader(""), &out, &diag)
	checkFailure(t, status, 1, diag.String())
	want := fmt.Sprintf("probe: storage limit exceeded: %d > 1\n", peakSample(t, out.String()))
	if diag.String() != want || !strings.Contains(out.String(), "stat point=commit-1 ") {
		t.Fatalf("%s\n%s", &diag, &out)
	}
	for _, field := range []string{"stat point=commit-2 ", "stat point=after-close ", "transactions.completed=", "events.committed=", "rows.stored="} {
		if strings.Contains(out.String(), field) {
			t.Fatalf("failed run printed %s", field)
		}
	}
}
