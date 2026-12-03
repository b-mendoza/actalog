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
	"slices"
	"strings"
	"syscall"
	"time"

	_ "modernc.org/sqlite" // Register the SQLite driver.

	"actalog/scripts/sqlite-probe/db"
)

const (
	databaseName    = "probe.db"
	privateFileMode = 0o600
	privateDirMode  = 0o700
	defaultCommits  = 20
	maxCommits      = 4096
	smallBytes      = 200
	batchEvents     = 64
	batchBytes      = 65536
	maxSampleBytes  = 80 << 20
	interruptedRows = 2
	sentinel        = "SQLITE-PROBE-RESTRICTED-EVENT"
	usage           = "usage: probe run -scenario commit|interrupt|recover|privacy -dir <absolute path> -journal DELETE|WAL -sync EXTRA|FULL [-commits N]\n       probe summarize -dir <store> < <strace output>"
)

var (
	directorySyntax = regexp.MustCompile(`^/[A-Za-z0-9_./-]+$`)
	scenarios       = []string{"commit", "interrupt", "recover", "privacy"}
	journalModes    = []string{"DELETE", "WAL"}
	syncModes       = []string{"EXTRA", "FULL"}
	pragmaReads     = []string{"PRAGMA journal_mode", "PRAGMA synchronous", "PRAGMA page_size", "PRAGMA wal_autocheckpoint", "PRAGMA fullfsync", "PRAGMA checkpoint_fullfsync", "PRAGMA secure_delete"}
)

type workload struct {
	scenario string
	dir      string
	journal  string
	syncMode string
	commits  int
	pool     *sql.DB
	conn     *sql.Conn
	out      io.Writer
	report   []byte // Keep report writes outside the SQL and filesystem markers.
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
	w := workload{out: out}
	if err := w.parse(args); err != nil {
		return diagnose(diag, 2, err)
	}
	if err := w.run(context.Background()); err != nil {
		return diagnose(diag, 1, err)
	}
	return 0
}

func diagnose(diag io.Writer, status int, err error) int {
	if _, writeErr := fmt.Fprintln(diag, "probe:", err); writeErr != nil {
		return 1
	}
	return status
}

func (w *workload) parse(args []string) error {
	f := flag.NewFlagSet("run", flag.ContinueOnError)
	f.SetOutput(io.Discard)
	f.StringVar(&w.scenario, "scenario", "", "workload")
	f.StringVar(&w.dir, "dir", "", "absolute store directory")
	f.StringVar(&w.journal, "journal", "", "journal mode")
	f.StringVar(&w.syncMode, "sync", "", "synchronous mode")
	f.IntVar(&w.commits, "commits", defaultCommits, "small transactions in the commit loop")
	if err := f.Parse(args); err != nil {
		return err
	}
	if f.NArg() != 0 {
		return errors.New("unexpected positional argument")
	}
	if !directorySyntax.MatchString(w.dir) || filepath.Clean(w.dir) != w.dir {
		return errors.New("-dir requires a clean absolute directory path")
	}
	if w.commits < 1 || w.commits > maxCommits {
		return fmt.Errorf("-commits must be between 1 and %d", maxCommits)
	}
	if err := w.validateModes(); err != nil {
		return err
	}
	return w.validateStorePath()
}

// strace -yy prints resolved paths. Require the same spelling for the store argument.
func (w *workload) validateStorePath() error {
	path := filepath.Dir(w.dir)
	if w.scenario == "recover" {
		path = w.dir
	}
	resolved, err := filepath.EvalSymlinks(path)
	if err != nil {
		return fmt.Errorf("-dir: %w", err)
	}
	if resolved != path {
		return errors.New("-dir must not contain a symlink; use the resolved path")
	}
	return nil
}

func (w *workload) validateModes() error {
	if !slices.Contains(scenarios, w.scenario) {
		return errors.New("-scenario requires commit, interrupt, recover or privacy")
	}
	if !slices.Contains(journalModes, w.journal) {
		return errors.New("-journal requires DELETE or WAL")
	}
	if !slices.Contains(syncModes, w.syncMode) {
		return errors.New("-sync requires EXTRA or FULL")
	}
	return nil
}

func (w *workload) run(ctx context.Context) error {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	if w.scenario == "recover" {
		if err := w.step("before-open", func() error { return w.snapshot("before-open") }); err != nil {
			return err
		}
	}
	err := w.step(opSetup, func() error { return w.setup(ctx) })
	if err == nil {
		err = w.execute(ctx)
	}
	if w.pool != nil {
		err = errors.Join(err, w.step(opClose, w.close))
	}
	if err == nil && w.scenario == "recover" {
		return w.step("after-close", func() error { return w.snapshot("after-close") })
	}
	return err
}

func (w *workload) execute(ctx context.Context) error {
	switch w.scenario {
	case "commit":
		return w.commit(ctx)
	case "interrupt":
		return w.interrupt(ctx)
	case "privacy":
		return w.privacy(ctx)
	default:
		if err := w.verify(ctx, interruptedRows); err != nil {
			return err
		}
		return w.step("before-close", func() error { return w.snapshot("before-close") })
	}
}

func (w *workload) step(name string, body func() error) error {
	_, err := w.measure(name, body)
	return err
}

func (w *workload) measure(name string, body func() error) (int64, error) {
	if err := mark(name, edgeBegin); err != nil {
		return 0, err
	}
	start := time.Now()
	bodyErr := body()
	ns := time.Since(start).Nanoseconds()
	endErr := mark(name, edgeEnd)
	w.report = fmt.Appendf(w.report, "op=%s ns=%d\n", name, ns)
	_, writeErr := w.out.Write(w.report)
	w.report = w.report[:0]
	return ns, errors.Join(bodyErr, endErr, writeErr)
}

func createDatabase(dir string) error {
	if err := os.Mkdir(dir, privateDirMode); err != nil {
		return err
	}
	root, err := os.OpenRoot(dir)
	if err != nil {
		return err
	}
	f, err := root.OpenFile(databaseName, os.O_CREATE|os.O_EXCL|os.O_WRONLY, privateFileMode)
	if err != nil {
		return errors.Join(err, root.Close())
	}
	return errors.Join(f.Close(), root.Close())
}

func (w *workload) setup(ctx context.Context) error {
	if w.scenario != "recover" {
		if err := createDatabase(w.dir); err != nil {
			return err
		}
	}
	// mode=rw prevents even a recovery with a missing database from creating a new file.
	params := url.Values{
		"mode":    {"rw"},
		"_pragma": {"journal_mode=" + w.journal, "synchronous=" + w.syncMode},
	}
	uri := url.URL{Scheme: "file", Path: filepath.Join(w.dir, databaseName), RawQuery: params.Encode()}
	pool, err := sql.Open("sqlite", uri.String())
	if err != nil {
		return err
	}
	w.pool = pool
	w.conn, err = pool.Conn(ctx)
	if err != nil {
		return err
	}
	if err := w.readPragmas(ctx); err != nil {
		return err
	}
	if w.scenario == "recover" {
		return nil
	}
	return db.New(w.conn).CreateEvents(ctx)
}

// sqlc cannot express PRAGMA reads. Query the same connection that runs the workload.
func (w *workload) readPragmas(ctx context.Context) error {
	for _, query := range pragmaReads {
		var value string
		if err := w.conn.QueryRowContext(ctx, query).Scan(&value); err != nil {
			return err
		}
		w.report = fmt.Appendf(w.report, "effective.%s=%s\n", strings.TrimPrefix(query, "PRAGMA "), value)
	}
	return nil
}

func (w *workload) close() error {
	var err error
	if w.conn != nil {
		err = w.conn.Close()
	}
	return errors.Join(err, w.pool.Close())
}

func (w *workload) transaction(ctx context.Context, body func(*db.Queries) error) error {
	tx, err := w.conn.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	if err := body(db.New(tx)); err != nil {
		return errors.Join(err, tx.Rollback())
	}
	if err := tx.Commit(); err != nil {
		return err
	}
	// Count explicit event transactions only. Schema changes and VACUUM are separate operations.
	w.report = append(w.report, "event_transactions=1\n"...)
	return nil
}

func (w *workload) insert(ctx context.Context, count int, body []byte) error {
	return w.transaction(ctx, func(q *db.Queries) error { return insertEvents(ctx, q, count, body) })
}

func insertEvents(ctx context.Context, q *db.Queries, count int, body []byte) error {
	for range count {
		if err := q.InsertEvent(ctx, body); err != nil {
			return err
		}
	}
	return nil
}

func (w *workload) commit(ctx context.Context) error {
	small := make([]byte, smallBytes)
	batch := make([]byte, batchBytes)
	if err := w.step("single", func() error { return w.insert(ctx, 1, small) }); err != nil {
		return err
	}
	if err := w.step("batch", func() error { return w.insert(ctx, batchEvents, batch) }); err != nil {
		return err
	}
	times := make([]int64, 0, w.commits)
	for n := range w.commits {
		ns, err := w.measure(commitName(n+1), func() error { return w.insert(ctx, 1, small) })
		if err != nil {
			return err
		}
		times = append(times, ns)
	}
	if err := w.latency(times); err != nil {
		return err
	}
	return w.verify(ctx, int64(1+batchEvents+w.commits))
}

func (w *workload) latency(times []int64) error {
	const percent = 100
	const p95 = 95
	slices.Sort(times)
	n := len(times)
	_, err := fmt.Fprintf(w.out, "latency_ns count=%d min=%d p50=%d p95=%d max=%d\n", n, times[0], times[(n-1)/2], times[(p95*n-1)/percent], times[n-1])
	return err
}

func (w *workload) verify(ctx context.Context, want int64) error {
	return w.step(opVerify, func() error { return w.rows(ctx, opVerify, want) })
}

func (w *workload) rows(ctx context.Context, point string, want int64) error {
	n, err := db.New(w.conn).CountEvents(ctx)
	if err != nil {
		return err
	}
	w.report = fmt.Appendf(w.report, "rows=%d point=%s\n", n, point)
	if n != want {
		return fmt.Errorf("%s: got %d rows, want %d", point, n, want)
	}
	return nil
}

func (w *workload) interrupt(ctx context.Context) error {
	small := make([]byte, smallBytes)
	for _, name := range []string{"single-1", "single-2"} {
		if err := w.step(name, func() error { return w.insert(ctx, 1, small) }); err != nil {
			return err
		}
	}
	if err := w.verify(ctx, interruptedRows); err != nil {
		return err
	}
	var tx *sql.Tx
	err := w.step("pending-batch", func() error {
		var beginErr error
		tx, beginErr = w.conn.BeginTx(ctx, nil)
		if beginErr != nil {
			return beginErr
		}
		return insertEvents(ctx, db.New(tx), batchEvents, make([]byte, batchBytes))
	})
	if err == nil {
		err = killBeforeCommit()
	}
	if tx != nil {
		return errors.Join(err, w.step("rollback", tx.Rollback))
	}
	return err
}

// Leave the transaction and the interrupt marker open. Recovery must see a process death, not a rollback.
func killBeforeCommit() error {
	if err := mark("interrupt", edgeBegin); err != nil {
		return err
	}
	if err := syscall.Kill(os.Getpid(), syscall.SIGKILL); err != nil {
		return errors.Join(err, mark("interrupt", edgeEnd))
	}
	select {}
}

func (w *workload) privacy(ctx context.Context) error {
	body := make([]byte, batchBytes)
	copy(body, sentinel)
	steps := []struct {
		operation string
		sample    string
		body      func() error
	}{
		{"populate", "baseline", func() error { return w.insert(ctx, batchEvents, body) }},
		{"restrict", "after-restrict", func() error { return w.transaction(ctx, func(q *db.Queries) error { return q.ClearBodies(ctx) }) }},
		// sqlc cannot express VACUUM.
		{"rewrite", "after-rewrite", func() error { _, err := w.conn.ExecContext(ctx, "VACUUM"); return err }},
		{"checkpoint", "after-checkpoint", func() error { return w.checkpoint(ctx) }},
	}
	for _, s := range steps {
		if err := w.step(s.operation, s.body); err != nil {
			return err
		}
		if err := w.step(s.sample, func() error { return w.inspect(ctx, s.sample) }); err != nil {
			return err
		}
	}
	return nil
}

func (w *workload) checkpoint(ctx context.Context) error {
	if w.journal == "DELETE" {
		w.report = append(w.report, "checkpoint=N/A journal=DELETE\n"...)
		return nil
	}
	// sqlc cannot express the checkpoint PRAGMA.
	var busy, logFrames, doneFrames int
	if err := w.conn.QueryRowContext(ctx, "PRAGMA wal_checkpoint(TRUNCATE)").Scan(&busy, &logFrames, &doneFrames); err != nil {
		return err
	}
	if busy != 0 {
		return fmt.Errorf("checkpoint busy: frames=%d checkpointed=%d", logFrames, doneFrames)
	}
	w.report = fmt.Appendf(w.report, "checkpoint=TRUNCATE frames=%d checkpointed=%d\n", logFrames, doneFrames)
	return nil
}

func (w *workload) inspect(ctx context.Context, point string) error {
	if err := w.rows(ctx, point, batchEvents); err != nil {
		return err
	}
	return w.snapshot(point)
}

func (w *workload) snapshot(point string) error {
	root, err := os.OpenRoot(w.dir)
	if err != nil {
		return err
	}
	entries, err := os.ReadDir(w.dir)
	if err != nil {
		return errors.Join(err, root.Close())
	}
	for _, entry := range entries {
		if err := w.file(root, point, entry.Name()); err != nil {
			return errors.Join(err, root.Close())
		}
	}
	return root.Close()
}

func (w *workload) file(root *os.Root, point string, name string) error {
	info, err := root.Lstat(name)
	if err != nil {
		return err
	}
	if !info.Mode().IsRegular() || info.Size() > maxSampleBytes {
		return fmt.Errorf("%s is not a regular probe file within the size limit", name)
	}
	line := fmt.Sprintf("file point=%s path=%s present=true mode=%04o bytes=%d", point, name, info.Mode().Perm(), info.Size())
	if w.scenario == "privacy" {
		count, err := countSentinel(root, name)
		if err != nil {
			return err
		}
		line += fmt.Sprintf(" sentinel=%d", count)
	}
	w.report = fmt.Appendln(w.report, line)
	return nil
}

func countSentinel(root *os.Root, name string) (int, error) {
	f, err := root.Open(name)
	if err != nil {
		return 0, err
	}
	data, readErr := io.ReadAll(io.LimitReader(f, maxSampleBytes+1))
	if err := errors.Join(readErr, f.Close()); err != nil {
		return 0, err
	}
	if len(data) > maxSampleBytes {
		return 0, errors.New("file exceeds sentinel scan limit")
	}
	return bytes.Count(data, []byte(sentinel)), nil
}
