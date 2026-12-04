package main

import (
	"bytes"
	"context"
	"database/sql"
	"errors"
	"flag"
	"fmt"
	"io"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"runtime"
	"runtime/debug"
	"slices"
	"strings"
	"syscall"

	_ "modernc.org/sqlite" // Register the pure Go SQLite driver.
	sqlite3 "modernc.org/sqlite/lib"

	"actalog/scripts/sqlite-probe/db"
)

const (
	privateDirMode  = 0o700
	privateFileMode = 0o600
	statModeMask    = 0o7777
	maxCommits      = 4096     // Capture contract: item count.
	maxEvents       = 64       // Capture contract: queue items.
	maxBody         = 65536    // Capture contract: item size.
	maxStorage      = 83886080 // Capture contract: disk allowance.
	databaseName    = "probe.db"
	driverModule    = "modernc.org/sqlite"
	usage           = "usage:\n  probe run -dir <new absolute directory> -pragma <name=value> [-pragma <name=value>]... -commits <n> " +
		"-events <n> -body-bytes <n> -max-total-bytes <n>\n  probe summarize < <strace output>\n  probe trace-calls"
)

var (
	directorySyntax = regexp.MustCompile("^/" + pathChar + "+$")
	pragmaSyntax    = regexp.MustCompile(`^[a-z_]+=[A-Za-z0-9_]+$`)
	observedPaths   = []string{".", databaseName, databaseName + "-journal", databaseName + "-wal", databaseName + "-shm"}
	bodySeed        = []byte{'x'}
)

type workload struct {
	dir       string
	pragmas   []string
	commits   int
	events    int
	bodyBytes int
	storage   int
	pool      *sql.DB
	conn      *sql.Conn
	report    []byte
	completed int
	committed int
	rows      int64
}

func command(args []string, in io.Reader, out io.Writer, diag io.Writer) int {
	if len(args) == 0 {
		return diagnose(diag, 2, errors.New(usage))
	}
	switch args[0] {
	case "trace-calls":
		if len(args) != 1 {
			return diagnose(diag, 2, errors.New("usage: probe trace-calls"))
		}
		if _, err := fmt.Fprintln(out, strings.Join(traceCalls, ",")); err != nil {
			return diagnose(diag, 1, err)
		}
		return 0
	case "summarize":
		return summarize(args[1:], in, out, diag)
	case "run":
		return runCommand(args[1:], out, diag)
	default:
		return diagnose(diag, 2, errors.New(usage))
	}
}

func runCommand(args []string, out io.Writer, diag io.Writer) int {
	var w workload
	if err := w.parse(args); err != nil {
		return diagnose(diag, 2, err)
	}
	err := w.run()
	_, writeErr := out.Write(w.report)
	if failure := errors.Join(err, writeErr); failure != nil {
		return diagnose(diag, 1, failure)
	}
	return 0
}

func diagnose(diag io.Writer, status int, err error) int {
	if _, writeErr := fmt.Fprintln(diag, "probe:", err); writeErr != nil {
		return 1
	}
	return status
}

func validDirectory(dir string) error {
	if !directorySyntax.MatchString(dir) || filepath.Clean(dir) != dir {
		return errors.New("-dir requires a clean absolute directory path")
	}
	return nil
}

func (w *workload) parse(args []string) error {
	f := flag.NewFlagSet("run", flag.ContinueOnError)
	f.SetOutput(io.Discard)
	f.StringVar(&w.dir, "dir", "", "new absolute directory")
	f.Func("pragma", "name=value", w.addPragma)
	f.IntVar(&w.commits, "commits", 0, "transaction count")
	f.IntVar(&w.events, "events", 0, "events per transaction")
	f.IntVar(&w.bodyBytes, "body-bytes", 0, "event body size")
	f.IntVar(&w.storage, "max-total-bytes", 0, "sampled storage limit")
	if err := f.Parse(args); err != nil {
		return err
	}
	if f.NArg() != 0 {
		return errors.New("unexpected positional argument")
	}
	if len(w.pragmas) == 0 {
		return errors.New("missing -pragma")
	}
	for _, err := range []error{
		validDirectory(w.dir),
		bound("commits", w.commits, maxCommits),
		bound("events", w.events, maxEvents),
		bound("body-bytes", w.bodyBytes, maxBody),
		bound("max-total-bytes", w.storage, maxStorage),
	} {
		if err != nil {
			return err
		}
	}
	return nil
}

func bound(name string, n int, limit int) error {
	if n < 1 || n > limit {
		return fmt.Errorf("-%s must be between 1 and %d", name, limit)
	}
	return nil
}

func (w *workload) addPragma(value string) error {
	name, _, _ := strings.Cut(value, "=")
	if !pragmaSyntax.MatchString(value) || !slices.Contains(pragmaReads, "PRAGMA "+name) {
		return fmt.Errorf("unsupported pragma %q", value)
	}
	for _, p := range w.pragmas {
		if strings.HasPrefix(p, name+"=") {
			return fmt.Errorf("repeated pragma %s", name)
		}
	}
	w.pragmas = append(w.pragmas, value)
	return nil
}

// The report names the driver only when the build information identifies the module that the binary holds.
func driverVersion() (string, error) {
	info, ok := debug.ReadBuildInfo()
	if !ok {
		return "", errors.New("build information is absent")
	}
	return driverVersionIn(info.Deps)
}

func driverVersionIn(deps []*debug.Module) (string, error) {
	for _, dep := range deps {
		if dep.Path != driverModule {
			continue
		}
		if dep.Replace != nil {
			return "", fmt.Errorf("module %s has a replacement", driverModule)
		}
		return dep.Version, nil
	}
	return "", fmt.Errorf("module %s is not in the build information", driverModule)
}

func (w *workload) header() error {
	driver, err := driverVersion()
	if err != nil {
		return err
	}
	w.report = fmt.Appendf(
		w.report,
		"probe.go=%s\nprobe.os_arch=%s/%s\nprobe.driver=%s %s\nprobe.sqlite=%s\nbounds.commits=%d\n"+
			"bounds.events_per_commit=%d\nbounds.body_bytes=%d\nbounds.max_total_bytes=%d\n",
		runtime.Version(),
		runtime.GOOS,
		runtime.GOARCH,
		driverModule,
		driver,
		sqlite3.SQLITE_VERSION,
		w.commits,
		w.events,
		w.bodyBytes,
		w.storage,
	)
	for _, p := range w.pragmas {
		w.report = append(w.report, ("requested.pragma=" + p + "\n")...)
	}
	return nil
}

func (w *workload) baseline(point string) error {
	entries, err := os.ReadDir("/dev/fd")
	if err != nil {
		return err
	}
	w.report = fmt.Appendf(w.report, "descriptors.baseline_%s=%d\n", point, len(entries)-1)
	return nil
}

func (w *workload) run() error {
	if err := w.header(); err != nil {
		return err
	}
	if err := w.baseline("start"); err != nil {
		return err
	}
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	ctx := context.Background()
	if err := w.operations(ctx); err != nil {
		return errors.Join(err, w.close())
	}
	if err := w.sample("after-close"); err != nil {
		return err
	}
	if err := w.baseline("end"); err != nil {
		return err
	}
	w.report = fmt.Appendf(w.report, "transactions.completed=%d\nevents.committed=%d\nrows.stored=%d\n", w.completed, w.committed, w.rows)
	return nil
}

func marked(name string, body func() error) error {
	if err := mark(name, edgeBegin); err != nil {
		return err
	}
	if err := body(); err != nil {
		return err
	}
	return mark(name, edgeEnd)
}

func (w *workload) operations(ctx context.Context) error {
	if err := marked(opSetup, func() error { return w.setup(ctx) }); err != nil {
		return err
	}
	body := bytes.Repeat(bodySeed, w.bodyBytes)
	for n := range w.commits {
		op := commitName(n + 1)
		if err := marked(op, func() error { return w.transaction(ctx, op, body) }); err != nil {
			return err
		}
		w.completed++
		w.committed += w.events
	}
	if err := marked(opVerify, func() error { rows, err := db.New(w.conn).CountEvents(ctx); w.rows = rows; return err }); err != nil {
		return err
	}
	return marked(opClose, w.close)
}

func createDatabase(dir string) error {
	if err := os.Mkdir(dir, privateDirMode); err != nil {
		return err
	}
	root, err := os.OpenRoot(dir)
	if err != nil {
		return err
	}
	file, openErr := root.OpenFile(databaseName, os.O_WRONLY|os.O_CREATE|os.O_EXCL, privateFileMode)
	if openErr != nil {
		return errors.Join(openErr, root.Close())
	}
	return errors.Join(file.Close(), root.Close())
}

func (w *workload) setup(ctx context.Context) error {
	if err := createDatabase(w.dir); err != nil {
		return err
	}
	dsn := filepath.Join(w.dir, databaseName) + "?" + url.Values{"_pragma": w.pragmas}.Encode()
	pool, err := sql.Open("sqlite", dsn)
	if err != nil {
		return err
	}
	w.pool = pool
	w.conn, err = pool.Conn(ctx)
	if err != nil {
		return err
	}
	if readErr := readPragmas(ctx, w.conn, &w.report); readErr != nil {
		return readErr
	}
	return db.New(w.conn).CreateEvents(ctx)
}

func (w *workload) close() error {
	var connErr, poolErr error
	if w.conn != nil {
		connErr = w.conn.Close()
		w.conn = nil
	}
	if w.pool != nil {
		poolErr = w.pool.Close()
	}
	return errors.Join(connErr, poolErr)
}

func (w *workload) transaction(ctx context.Context, point string, body []byte) error {
	tx, err := w.conn.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	queries := db.New(w.conn).WithTx(tx)
	if err = w.insert(ctx, queries, body); err != nil {
		return errors.Join(err, tx.Rollback())
	}
	if err := w.sample(point); err != nil {
		return errors.Join(err, tx.Rollback())
	}
	return tx.Commit()
}

func (w *workload) insert(ctx context.Context, queries *db.Queries, body []byte) error {
	for range w.events {
		if err := queries.InsertEvent(ctx, body); err != nil {
			return err
		}
	}
	return nil
}

func (w *workload) sample(point string) error {
	var sum int64
	for _, name := range observedPaths {
		size, err := w.observe(point, name)
		if err != nil {
			return err
		}
		sum += size
	}
	if sum > int64(w.storage) {
		return fmt.Errorf("storage limit exceeded: %d > %d", sum, w.storage)
	}
	return nil
}

func (w *workload) observe(point string, name string) (int64, error) {
	prefix := "stat point=" + point + " path=" + name
	info, err := os.Lstat(filepath.Join(w.dir, name))
	if errors.Is(err, os.ErrNotExist) {
		w.report = append(w.report, (prefix + " present=false\n")...)
		return 0, nil
	}
	if err != nil {
		return 0, err
	}
	stat, ok := info.Sys().(*syscall.Stat_t)
	if !ok {
		return 0, errors.New("stat metadata unavailable")
	}
	w.report = fmt.Appendf(
		w.report,
		"%s present=true type=%s mode=%04o uid=%d gid=%d size=%d\n",
		prefix,
		fileKind(info.Mode()),
		stat.Mode&statModeMask,
		stat.Uid,
		stat.Gid,
		info.Size(),
	)
	if info.IsDir() {
		return 0, nil
	}
	return info.Size(), nil
}

func fileKind(mode os.FileMode) string {
	switch {
	case mode.IsDir():
		return "dir"
	case mode.IsRegular():
		return "file"
	default:
		return "other"
	}
}
