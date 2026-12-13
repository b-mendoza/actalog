package main

import (
	"bytes"
	"context"
	"database/sql"
	"errors"
	"fmt"
	"io"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"runtime"
	"slices"
	"strconv"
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
	smallBytes      = 200
	batchEvents     = 64
	batchBytes      = 65536
	maxCommits      = 4096
	maxSampleBytes  = 80 << 20
	interruptedRows = 2
	sentinel        = "SQLITE-PROBE-RESTRICTED-EVENT"
	usage           = "usage: probe commit <DELETE|WAL> <N> <absolute-store>\n       probe <interrupt|recover|privacy> <DELETE|WAL> <absolute-store>\n       probe summarize <absolute-store> < <strace output>"
)

var (
	directorySyntax = regexp.MustCompile(`^/[A-Za-z0-9_./-]+$`)
	modes           = map[string]struct{ sync, effective string }{
		"DELETE": {sync: "EXTRA", effective: "3"},
		"WAL":    {sync: "FULL", effective: "2"},
	}
)

type workload struct {
	scenario, journal, dir string
	commits                int
	pool                   *sql.DB
	conn                   *sql.Conn
	out                    io.Writer
	mark                   func(string, string) error
}

func command(args []string, in io.Reader, out, diag io.Writer) int {
	if len(args) == 0 {
		return diagnose(diag, 2, errors.New(usage))
	}
	w := workload{scenario: args[0], out: out}
	switch w.scenario {
	case "summarize":
		if len(args) != 2 {
			return diagnose(diag, 2, errors.New(usage))
		}
		if !cleanTrackedPath(args[1]) {
			return diagnose(diag, 2, fmt.Errorf("store requires a clean absolute path\n%s", usage))
		}
		if err := summarize(args[1], in, out); err != nil {
			return diagnose(diag, 1, err)
		}
		return 0
	case "commit":
		if len(args) != 4 {
			return diagnose(diag, 2, errors.New(usage))
		}
		n, err := strconv.ParseUint(args[2], 10, 16)
		if err != nil || n < 1 || n > maxCommits {
			return diagnose(diag, 2, fmt.Errorf("commits requires an integer from 1 to %d\n%s", maxCommits, usage))
		}
		w.journal, w.commits, w.dir = args[1], int(n), args[3]
	case "interrupt", "recover", "privacy":
		if len(args) != 3 {
			return diagnose(diag, 2, errors.New(usage))
		}
		w.journal, w.dir = args[1], args[2]
	default:
		return diagnose(diag, 2, fmt.Errorf("workload requires commit, interrupt, recover or privacy\n%s", usage))
	}
	if _, ok := modes[w.journal]; !ok {
		return diagnose(diag, 2, fmt.Errorf("journal requires DELETE or WAL\n%s", usage))
	}
	if !cleanTrackedPath(w.dir) {
		return diagnose(diag, 2, fmt.Errorf("store requires a clean absolute path\n%s", usage))
	}
	if err := w.validateStorePath(); err != nil {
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

// strace -yy prints resolved paths. Require the same spelling for the store argument.
func (w *workload) validateStorePath() error {
	path := filepath.Dir(w.dir)
	if w.scenario == "recover" {
		path = w.dir
	}
	if resolved, err := filepath.EvalSymlinks(path); err != nil {
		return fmt.Errorf("store: %w", err)
	} else if resolved != path {
		return errors.New("store must not contain a symlink; use the resolved path")
	}
	return nil
}

func (w *workload) run(ctx context.Context) error {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	err := step("setup", func() error { return w.setup(ctx) })
	if err == nil {
		switch w.scenario {
		case "commit":
			err = w.commit(ctx)
		case "interrupt":
			err = w.interrupt(ctx)
		case "recover":
			err = step("verify", func() error { return w.rows(ctx, "verify", interruptedRows, false) })
		case "privacy":
			err = w.privacy(ctx)
		}
	}
	if w.pool != nil {
		err = errors.Join(err, mark("close", edgeBegin), w.close(), mark("close", edgeEnd))
	}
	return err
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
	var before bytes.Buffer
	if w.scenario == "recover" {
		if err := w.scan("before-open", &before); err != nil {
			return err
		}
	} else if err := createDatabase(w.dir); err != nil {
		return err
	}
	// mode=rw prevents even a recovery with a missing database from creating a new file.
	params := url.Values{
		"mode":    {"rw"},
		"_pragma": {"journal_mode=" + w.journal, "synchronous=" + modes[w.journal].sync},
	}
	uri := url.URL{Scheme: "file", Path: filepath.Join(w.dir, databaseName), RawQuery: params.Encode()}
	var err error
	if w.pool, err = sql.Open("sqlite", uri.String()); err != nil {
		return err
	}
	if w.conn, err = w.pool.Conn(ctx); err != nil {
		return err
	}
	if err := w.readPragmas(ctx); err != nil || w.scenario == "recover" {
		if err != nil {
			return err
		}
		_, err = before.WriteTo(w.out)
		return err
	}
	return db.New(w.conn).CreateEvents(ctx)
}

// sqlc cannot express PRAGMA reads. Query the same connection that runs the workload.
func (w *workload) readPragmas(ctx context.Context) error {
	var journalMode, synchronous, secureDelete string
	for _, p := range []struct {
		query string
		dst   *string
	}{{"PRAGMA journal_mode", &journalMode}, {"PRAGMA synchronous", &synchronous}, {"PRAGMA secure_delete", &secureDelete}} {
		if err := w.conn.QueryRowContext(ctx, p.query).Scan(p.dst); err != nil {
			return err
		}
	}
	if want := strings.ToLower(w.journal); journalMode != want {
		return fmt.Errorf("effective journal_mode=%q, want %q", journalMode, want)
	}
	if want := modes[w.journal].effective; synchronous != want {
		return fmt.Errorf("effective synchronous=%q, want %q", synchronous, want)
	}
	_, err := fmt.Fprintf(w.out, "effective.journal_mode=%s\neffective.synchronous=%s\neffective.secure_delete=%s\n", journalMode, synchronous, secureDelete)
	return err
}

func (w *workload) close() error {
	if w.conn == nil {
		return w.pool.Close()
	}
	return errors.Join(w.conn.Close(), w.pool.Close())
}

func (w *workload) markEdge(op, edge string) error {
	if w.mark != nil {
		return w.mark(op, edge)
	}
	return mark(op, edge)
}

func (w *workload) event(ctx context.Context, name string, apply func(*db.Queries) error) (int64, error) {
	if err := w.markEdge(name, edgeBegin); err != nil {
		return 0, err
	}
	start := time.Now()
	tx, err := w.conn.BeginTx(ctx, nil)
	if err != nil {
		return 0, errors.Join(err, w.markEdge(name, edgeEnd))
	}
	if err := apply(db.New(tx)); err != nil {
		return 0, errors.Join(err, tx.Rollback(), w.markEdge(name, edgeEnd))
	}
	if err := tx.Commit(); err != nil {
		return 0, errors.Join(err, w.markEdge(name, edgeEnd))
	}
	ns := time.Since(start).Nanoseconds()
	if err := w.markEdge(name, edgeCommit); err != nil {
		return 0, err
	}
	timing := ""
	if w.scenario == "commit" {
		timing = fmt.Sprintf(" ns=%d", ns)
	}
	_, err = fmt.Fprintf(w.out, "op=%s event_transactions=1%s\n", name, timing)
	return ns, err
}

func insertBatch(ctx context.Context, q *db.Queries, body []byte) error {
	for range batchEvents {
		if err := q.InsertEvent(ctx, body); err != nil {
			return err
		}
	}
	return nil
}

func (w *workload) commit(ctx context.Context) error {
	smallBody := make([]byte, smallBytes)
	batchBody := make([]byte, batchBytes)
	single := func(q *db.Queries) error { return q.InsertEvent(ctx, smallBody) }
	if _, err := w.event(ctx, "single", single); err != nil {
		return err
	}
	if _, err := w.event(ctx, "batch", func(q *db.Queries) error { return insertBatch(ctx, q, batchBody) }); err != nil {
		return err
	}
	times := make([]int64, w.commits)
	for i := range w.commits {
		ns, err := w.event(ctx, fmt.Sprintf("commit-%d", i+1), single)
		if err != nil {
			return err
		}
		times[i] = ns
	}
	if err := w.latency(times); err != nil {
		return err
	}
	return step("verify", func() error { return w.rows(ctx, "verify", int64(1+batchEvents+w.commits), true) })
}

func (w *workload) latency(times []int64) error {
	sorted := slices.Clone(times)
	slices.Sort(sorted)
	n := len(sorted)
	_, err := fmt.Fprintf(w.out, "latency_ns count=%d min=%d p50=%d p95=%d max=%d\n",
		n, sorted[0], sorted[(n-1)/2], sorted[(95*n-1)/100], sorted[n-1])
	return err
}

func (w *workload) interrupt(ctx context.Context) error {
	smallBody := make([]byte, smallBytes)
	single := func(q *db.Queries) error { return q.InsertEvent(ctx, smallBody) }
	if _, err := w.event(ctx, "single-1", single); err != nil {
		return err
	}
	if _, err := w.event(ctx, "single-2", single); err != nil {
		return err
	}
	if err := step("verify", func() error { return w.rows(ctx, "verify", interruptedRows, false) }); err != nil {
		return err
	}
	return step("pending-batch", func() error { return w.pending(ctx) })
}

func (w *workload) pending(ctx context.Context) error {
	tx, err := w.conn.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	if err := insertBatch(ctx, db.New(tx), make([]byte, batchBytes)); err != nil {
		return errors.Join(err, tx.Rollback())
	}
	if _, err := fmt.Fprintf(w.out, "pending=%d\n", batchEvents); err != nil {
		return errors.Join(err, tx.Rollback())
	}
	// Leave the transaction and pending-batch marker open. Recovery must see process death, not rollback.
	if err := syscall.Kill(os.Getpid(), syscall.SIGKILL); err != nil {
		return errors.Join(err, tx.Rollback())
	}
	select {}
}

func (w *workload) privacy(ctx context.Context) error {
	body := make([]byte, batchBytes)
	copy(body, sentinel)
	sample := func(point string) error {
		return step(point, func() error {
			if err := w.rows(ctx, point, batchEvents, point == "baseline"); err != nil {
				return err
			}
			return w.scan(point, w.out)
		})
	}
	if _, err := w.event(ctx, "populate", func(q *db.Queries) error { return insertBatch(ctx, q, body) }); err != nil {
		return err
	}
	if err := sample("baseline"); err != nil {
		return err
	}
	if _, err := w.event(ctx, "restrict", func(q *db.Queries) error { return q.ClearBodies(ctx) }); err != nil {
		return err
	}
	if err := sample("after-restrict"); err != nil {
		return err
	}
	// sqlc cannot express VACUUM.
	if err := step("rewrite", func() error { _, err := w.conn.ExecContext(ctx, "VACUUM"); return err }); err != nil {
		return err
	}
	if err := sample("after-rewrite"); err != nil {
		return err
	}
	if err := step("checkpoint", func() error { return w.checkpoint(ctx) }); err != nil {
		return err
	}
	return sample("after-checkpoint")
}

func (w *workload) checkpoint(ctx context.Context) error {
	if w.journal == "DELETE" {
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
	return nil
}

func (w *workload) rows(ctx context.Context, point string, want int64, checkBatchBodies bool) error {
	queries := db.New(w.conn)
	n, err := queries.CountEvents(ctx)
	if err != nil {
		return err
	}
	if n != want {
		return fmt.Errorf("%s: got %d rows, want %d", point, n, want)
	}
	if checkBatchBodies {
		if bodies, err := queries.CountBatchBodies(ctx); err != nil {
			return err
		} else if bodies != batchEvents {
			return fmt.Errorf("%s: got %d batch bodies, want %d", point, bodies, batchEvents)
		}
	}
	_, err = fmt.Fprintf(w.out, "rows=%d point=%s\n", n, point)
	return err
}

func (w *workload) scan(point string, out io.Writer) (err error) {
	root, err := os.OpenRoot(w.dir)
	if err != nil {
		return err
	}
	defer func() { err = errors.Join(err, root.Close()) }()
	entries, err := os.ReadDir(w.dir)
	if err != nil {
		return err
	}
	for _, entry := range entries {
		name := entry.Name()
		info, err := root.Lstat(name)
		if err != nil {
			return err
		}
		if !info.Mode().IsRegular() {
			return fmt.Errorf("%s is not a regular probe file", name)
		}
		if info.Size() > maxSampleBytes {
			return fmt.Errorf("%s exceeds the %d-byte size limit", name, maxSampleBytes)
		}
		tail := "\n"
		if w.scenario == "privacy" {
			count, err := countSentinel(root, name)
			if err != nil {
				return err
			}
			tail = fmt.Sprintf(" sentinel=%d\n", count)
		}
		if _, err := fmt.Fprintf(out, "file point=%s path=%s mode=%04o bytes=%d%s", point, name, info.Mode().Perm(), info.Size(), tail); err != nil {
			return err
		}
	}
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
