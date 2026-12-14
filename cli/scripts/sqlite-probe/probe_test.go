package main

import (
	"bytes"
	"context"
	"database/sql"
	"errors"
	"fmt"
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

var (
	probeTestModes = []struct {
		journal, sync, sidecar string
		minSidecar             int64
	}{{"DELETE", "3", "-journal", 1}, {"WAL", "2", "-wal", 1<<20 + 1}}
	commitWantOps = []string{"single", "batch", "commit-1", "commit-2", "commit-3"}
	privacyPoints = []string{"baseline", "after-restrict", "after-rewrite", "after-checkpoint"}
)

func must(t *testing.T, err error) {
	t.Helper()
	if err != nil {
		t.Fatal(err)
	}
}

func expectReject(t *testing.T, want int, substr, absent string, args ...string) {
	t.Helper()
	var out, diag bytes.Buffer
	if status := command(args, strings.NewReader(""), &out, &diag); status != want || out.Len() != 0 || diag.Len() == 0 || !strings.Contains(diag.String(), substr) {
		t.Fatalf("exit=%d stdout=%q stderr=%q, want %d with %q", status, out.String(), diag.String(), want, substr)
	}
	if _, err := os.Lstat(absent); absent != "" && !errors.Is(err, os.ErrNotExist) {
		t.Fatalf("unexpected path %s: %v", absent, err)
	}
}

func TestProbe(t *testing.T) {
	binary := buildProbe(t)
	for _, mode := range probeTestModes {
		t.Run(mode.journal+"/commit", func(t *testing.T) {
			dir := probeTestStore(t)
			lines := runReport(t, binary, mode.journal, mode.sync, "commit", mode.journal, "3", dir)
			if len(lines) != len(commitWantOps)+2 {
				t.Fatalf("commit lines (%d) = %q", len(lines), lines)
			}
			var loopNS []int64
			for i, op := range commitWantOps {
				raw, ok := strings.CutPrefix(lines[i], fmt.Sprintf("op=%s event_transactions=1 ns=", op))
				ns, err := strconv.ParseInt(raw, 10, 64)
				if !ok || err != nil || ns < 0 {
					t.Fatalf("commit op line = %q, want op=%s with nonnegative ns", lines[i], op)
				}
				if i >= 2 {
					loopNS = append(loopNS, ns)
				}
			}
			slices.Sort(loopNS)
			wantLat := fmt.Sprintf("latency_ns count=3 min=%d p50=%d p95=%d max=%d", loopNS[0], loopNS[1], loopNS[2], loopNS[2])
			if lines[5] != wantLat || lines[6] != "rows=68 point=verify" {
				t.Errorf("commit tail = %q, want [%q rows=68 point=verify]", lines[5:], wantLat)
			}
			q := closedProbeDB(t, dir)
			checkProbeRows(t, q, 68)
			if bodies, err := q.CountBatchBodies(t.Context()); err != nil || bodies != 64 {
				t.Errorf("closed commit batch bodies = %d, want 64 (err: %v)", bodies, err)
			}
		})

		t.Run(mode.journal+"/interrupt_recover", func(t *testing.T) {
			dir := probeTestStore(t)
			stdout, stderr, err := execProbe(t, binary, "interrupt", mode.journal, dir)
			if exit, ok := errors.AsType[*exec.ExitError](err); !ok || stderr != "" {
				t.Fatalf("interrupt err=%v stderr=%q\nstdout:\n%s", err, stderr, stdout)
			} else if st, ok := exit.Sys().(syscall.WaitStatus); !ok || !st.Signaled() || st.Signal() != syscall.SIGKILL {
				t.Fatalf("interrupt wait status = %v, want SIGKILL", exit.Sys())
			}
			if rest, want := reportBody(t, stdout, mode.journal, mode.sync), []string{"op=single-1 event_transactions=1", "op=single-2 event_transactions=1", "rows=2 point=verify", "pending=64"}; !slices.Equal(rest, want) {
				t.Errorf("interrupt lines = %q, want %q", rest, want)
			}
			if info, err := os.Stat(filepath.Join(dir, databaseName+mode.sidecar)); err != nil || !info.Mode().IsRegular() || info.Size() < mode.minSidecar {
				t.Fatalf("sidecar err=%v info=%v, want regular >= %d", err, info, mode.minSidecar)
			}
			must(t, os.Chmod(filepath.Join(dir, databaseName), 0o640))
			entries, err := os.ReadDir(dir)
			must(t, err)
			wantRecover := make([]string, 0, len(entries)+1)
			for _, e := range entries {
				info, err := os.Lstat(filepath.Join(dir, e.Name()))
				must(t, err)
				wantRecover = append(wantRecover, fmt.Sprintf("file point=before-open path=%s mode=%04o bytes=%d", e.Name(), info.Mode().Perm(), info.Size()))
			}
			wantRecover = append(wantRecover, "rows=2 point=verify")
			if rest := runReport(t, binary, mode.journal, mode.sync, "recover", mode.journal, dir); !slices.Equal(rest, wantRecover) {
				t.Errorf("recover lines = %q, want %q", rest, wantRecover)
			}
			checkProbeRows(t, closedProbeDB(t, dir), 2)
		})

		t.Run(mode.journal+"/privacy", func(t *testing.T) {
			dir := probeTestStore(t)
			lines := runReport(t, binary, mode.journal, mode.sync, "privacy", mode.journal, dir)
			seen, point, idx, baselineTotal := map[string]bool{}, "", 0, 0
			var ops []string
			for _, line := range lines {
				switch {
				case strings.HasPrefix(line, "op="):
					ops = append(ops, line)
					if idx > 1 {
						t.Fatalf("unexpected op row %q after sample %d", line, idx)
					}
				case strings.HasPrefix(line, "rows="):
					if idx >= len(privacyPoints) || line != "rows=64 point="+privacyPoints[idx] {
						t.Fatalf("unexpected sample header %q", line)
					}
					point, idx = privacyPoints[idx], idx+1
				default:
					var name, fmode string
					var size, count int64
					if _, err := fmt.Sscanf(line, "file point="+point+" path=%s mode=%s bytes=%d sentinel=%d", &name, &fmode, &size, &count); err != nil ||
						point == "" || fmode != "0600" || size < 0 || count < 0 || strings.Contains(name, "/") || seen[point+"/"+name] {
						t.Fatalf("malformed or duplicate privacy line: %q", line)
					}
					seen[point+"/"+name] = true
					if point == "baseline" {
						baselineTotal += int(count)
					} else if point == "after-checkpoint" && count != 0 {
						t.Errorf("after-checkpoint %s sentinel = %d, want 0", name, count)
					}
				}
			}
			if want := []string{"op=populate event_transactions=1", "op=restrict event_transactions=1"}; !slices.Equal(ops, want) || idx != len(privacyPoints) || baselineTotal <= 0 || !seen["baseline/"+databaseName] || !seen["after-checkpoint/"+databaseName] {
				t.Fatalf("ops=%q samples=%d baselineTotal=%d seen=%v", ops, idx, baselineTotal, seen)
			}
			if mode.journal == "WAL" && (!seen["baseline/"+databaseName+"-wal"] || !seen["after-rewrite/"+databaseName+"-wal"]) {
				t.Errorf("WAL privacy missing -wal: %q", lines)
			}
			q := closedProbeDB(t, dir)
			checkProbeRows(t, q, 64)
			if bodies, err := q.CountBatchBodies(t.Context()); err != nil || bodies != 0 {
				t.Errorf("closed privacy batch bodies = %d, want 0 (err: %v)", bodies, err)
			}
		})
	}
}

func runReport(t *testing.T, binary, journal, sync string, args ...string) []string {
	t.Helper()
	stdout, stderr, err := execProbe(t, binary, args...)
	if err != nil || stderr != "" {
		t.Fatalf("probe %v err=%v stderr=%q\nstdout:\n%s", args, err, stderr, stdout)
	}
	return reportBody(t, stdout, journal, sync)
}

func reportBody(t *testing.T, report, journal, sync string) []string {
	t.Helper()
	lines := strings.Split(strings.TrimSuffix(report, "\n"), "\n")
	if !strings.HasSuffix(report, "\n") || len(lines) < 3 ||
		lines[0] != "effective.journal_mode="+strings.ToLower(journal) || lines[1] != "effective.synchronous="+sync {
		t.Fatalf("unexpected report header:\n%s", report)
	}
	if v, ok := strings.CutPrefix(lines[2], "effective.secure_delete="); !ok || v == "" || strings.Trim(v, "0123456789") != "" {
		t.Fatalf("unexpected secure_delete line: %q", lines[2])
	}
	return lines[3:]
}

func execProbe(t *testing.T, binary string, args ...string) (string, string, error) {
	t.Helper()
	ctx, cancel := context.WithTimeout(t.Context(), 30*time.Second)
	defer cancel()
	var stdout, stderr bytes.Buffer
	cmd := exec.CommandContext(ctx, binary, args...)
	cmd.Stdout, cmd.Stderr = &stdout, &stderr
	err := cmd.Run()
	must(t, ctx.Err())
	return stdout.String(), stderr.String(), err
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
	must(t, err)
	return filepath.Join(parent, "store")
}

func closedProbeDB(t *testing.T, dir string) *db.Queries {
	t.Helper()
	pool, err := sql.Open("sqlite", (&url.URL{Scheme: "file", Path: filepath.Join(dir, databaseName), RawQuery: "mode=ro&immutable=1"}).String())
	must(t, err)
	t.Cleanup(func() { must(t, pool.Close()) })
	return db.New(pool)
}

func checkProbeRows(t *testing.T, queries *db.Queries, want int64) {
	t.Helper()
	if rows, err := queries.CountEvents(t.Context()); err != nil || rows != want {
		t.Fatalf("store rows = %d, want %d (err: %v)", rows, want, err)
	}
}

func TestLatency(t *testing.T) {
	var out bytes.Buffer
	w := workload{out: &out}
	must(t, errors.Join(w.latency([]int64{20, 19, 18, 17, 16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1}), w.latency([]int64{42})))
	if want := "latency_ns count=20 min=1 p50=10 p95=19 max=20\nlatency_ns count=1 min=42 p50=42 p95=42 max=42\n"; out.String() != want {
		t.Fatalf("latency = %q, want %q", out.String(), want)
	}
}

func TestEventRollback(t *testing.T) {
	dir := probeTestStore(t)
	must(t, createDatabase(dir))
	pool, err := sql.Open("sqlite", filepath.Join(dir, databaseName))
	must(t, err)
	conn, err := pool.Conn(t.Context())
	must(t, err)
	t.Cleanup(func() { must(t, errors.Join(conn.Close(), pool.Close())) })
	must(t, db.New(conn).CreateEvents(t.Context()))
	var out bytes.Buffer
	var edges []string
	sentinelErr := errors.New("abort transaction")
	w := &workload{scenario: "commit", conn: conn, out: &out, mark: func(op, edge string) error {
		edges = append(edges, op+"/"+edge)
		return mark(op, edge)
	}}
	_, err = w.event(t.Context(), "single", func(q *db.Queries) error {
		return errors.Join(q.InsertEvent(t.Context(), []byte("row")), sentinelErr)
	})
	if !errors.Is(err, sentinelErr) || out.Len() != 0 || !slices.Equal(edges, []string{"single/begin", "single/end"}) {
		t.Fatalf("event err=%v stdout=%q edges=%q, want %v, empty, [single/begin single/end]", err, out.String(), edges, sentinelErr)
	}
	checkProbeRows(t, db.New(conn), 0)
}

func TestUsage(t *testing.T) {
	dir := probeTestStore(t)
	for _, tc := range []struct {
		name, substr, path string
		args               []string
	}{
		{"missing_workload_arg", "usage:", "", []string{"interrupt", "DELETE"}},
		{"unknown_scenario", "usage:", dir, []string{"unknown", "DELETE", dir}},
		{"commit_missing_n", "usage:", dir, []string{"commit", "DELETE", dir}},
		{"commit_nondecimal", "usage:", dir, []string{"commit", "DELETE", "abc", dir}},
		{"commit_zero", "usage:", dir, []string{"commit", "DELETE", "0", dir}},
		{"commit_over_max", "usage:", dir, []string{"commit", "DELETE", "4097", dir}},
		{"commit_max_missing_parent", "store:", dir, []string{"commit", "DELETE", "4096", filepath.Join(dir, "missing", "store")}},
		{"unknown_journal", "usage:", dir, []string{"privacy", "OTHER", dir}},
		{"relative_path", "usage:", "", []string{"privacy", "DELETE", "relative/store"}},
		{"unclean_path", "usage:", dir, []string{"privacy", "DELETE", dir + "/."}},
		{"missing_summary_store", "usage:", "", []string{"summarize"}},
		{"summary_relative_path", "usage:", "", []string{"summarize", "relative/store"}},
		{"summary_unclean_path", "usage:", "", []string{"summarize", dir + "/."}},
	} {
		t.Run(tc.name, func(t *testing.T) { expectReject(t, 2, tc.substr, tc.path, tc.args...) })
	}
}

func TestRejectStore(t *testing.T) {
	seed := func(t *testing.T) string {
		dir := probeTestStore(t)
		must(t, createDatabase(dir))
		pool, err := sql.Open("sqlite", filepath.Join(dir, databaseName))
		must(t, err)
		q := db.New(pool)
		must(t, errors.Join(q.CreateEvents(t.Context()), q.InsertEvent(t.Context(), []byte("row")), q.InsertEvent(t.Context(), []byte("row")), pool.Close()))
		return dir
	}
	alias := filepath.Join(filepath.Dir(probeTestStore(t)), "alias")
	must(t, os.Symlink(filepath.Dir(probeTestStore(t)), alias))
	t.Run("privacy_alias", func(t *testing.T) {
		expectReject(t, 2, "symlink", filepath.Join(alias, "store"), "privacy", "DELETE", filepath.Join(alias, "store"))
	})
	t.Run("recover_alias", func(t *testing.T) { expectReject(t, 2, "symlink", "", "recover", "DELETE", alias) })
	t.Run("recover_missing_db", func(t *testing.T) {
		dir := filepath.Dir(probeTestStore(t))
		expectReject(t, 1, "", filepath.Join(dir, databaseName), "recover", "DELETE", dir)
	})
	t.Run("recover_symlink_sidecar", func(t *testing.T) {
		dir, external := seed(t), filepath.Join(t.TempDir(), "outside")
		link := filepath.Join(dir, databaseName+"-journal")
		must(t, errors.Join(os.WriteFile(external, []byte("untouched"), 0o600), os.Symlink(external, link)))
		expectReject(t, 1, "regular", "", "recover", "DELETE", dir)
		if gotLink, err := os.Readlink(link); err != nil || gotLink != external {
			t.Fatalf("link=%q (%v)", gotLink, err)
		}
		if gotBody, err := os.ReadFile(external); err != nil || string(gotBody) != "untouched" {
			t.Fatalf("body=%q (%v)", gotBody, err)
		}
	})
	t.Run("recover_oversized_sidecar", func(t *testing.T) {
		p := filepath.Join(seed(t), databaseName+"-journal")
		must(t, errors.Join(os.WriteFile(p, nil, 0o600), os.Truncate(p, (80<<20)+1)))
		expectReject(t, 1, "size limit", "", "recover", "DELETE", filepath.Dir(p))
	})
}
