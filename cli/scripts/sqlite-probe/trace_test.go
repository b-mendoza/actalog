package main

import (
	"bytes"
	"slices"
	"strings"
	"testing"
)

func traceLine(call string) string { return "123   13:04:21.120000 " + call + " <0.000039>\n" }
func traceMark(op string, edge string) string {
	return traceLine(`faccessat(AT_FDCWD</src>, "` + markerRoot + "/" + op + "/" + edge + `", F_OK) = -1 ENOTDIR (Not a directory)`)
}

func span(op string, calls ...string) string {
	s := []string{traceMark(op, edgeBegin)}
	for _, c := range calls {
		s = append(s, traceLine(c))
	}
	return strings.Join(s, "") + traceMark(op, edgeEnd)
}

const (
	makeDir  = `mkdirat(AT_FDCWD</src>, "/store", 0700) = 0`
	createDB = `openat(4</store>, "db", O_RDWR|O_CREAT|O_EXCL, 0600) = 7</store/db>`
	syncDB   = `fdatasync(7</store/db>) = 0`
)

func checkTrace(t *testing.T, input string, status int, wants ...string) {
	t.Helper()
	var out, diag bytes.Buffer
	got := command([]string{"summarize", "-dir", "/store"}, strings.NewReader(input), &out, &diag)
	if got != status {
		t.Fatalf("status=%d; out=%s diag=%s", got, &out, &diag)
	}
	text := out.String()
	if status != 0 {
		text = diag.String()
	}
	for _, w := range wants {
		if !strings.Contains(text, w) {
			t.Errorf("missing %q in %s", w, text)
		}
	}
}

func TestTraceSyncs(t *testing.T) {
	setup := span("setup", makeDir, createDB, `openat(AT_FDCWD</src>, "/store", O_RDONLY) = 4</store>`)
	checkTrace(t, setup+span("single", syncDB, `fsync(4</store>) = 0`, `fdatasync(7</store/db>) = -1 EIO (I/O error)`, `msync(0x2000, 4096, MS_SYNC) = 0`, `sync_file_range(7</store/db>, 0, 0, 0) = 0`, `syncfs(7</store/db>) = 0`, `sync() = 0`, `flock(7</store/db>, LOCK_SH) = 0`), 0, "file_syncs=1 dir_syncs=1 unknown_syncs=0", "fdatasync(/store/db)=1", "fdatasync(/store/db) failed=EIO=1", "failed line=9 op=single fdatasync(/store/db) EIO", "msync(-)=1", "sync_file_range(/store/db)=1", "syncfs(/store/db)=1", "sync(-)=1", "flock(/store/db)=1")
}

func TestTraceInterruptedAndCollapsed(t *testing.T) {
	setup := span("setup", makeDir, createDB)
	checkTrace(t, setup+span("commit-1", syncDB)+span("commit-2", syncDB)+traceMark("commit-3", edgeBegin)+traceLine(syncDB), 0, "markers.commit_pairs=2", "op=commit-1 count=2", "op=commit-3 interrupted count=1")
}

func TestTraceUnknownPeaks(t *testing.T) {
	for _, tc := range []struct{ call, reason string }{
		{`openat(AT_FDCWD</src>, "/store/old", O_RDWR) = 8</store/old>`, "preexisting /store/old"},
		{`writev(7</store/db>, [{iov_base=""..., iov_len=1}], 1) = 1`, "writev"},
		{`pwritev(7</store/db>, [{iov_base=""..., iov_len=1}], 1, 8) = 1`, "pwritev"},
		{`fallocate(7</store/db>, 0, 0, 4096) = 0`, "fallocate"},
		{`renameat(4</store>, "db", 4</store>, "other") = 0`, "renameat"},
		{`linkat(4</store>, "db", 4</store>, "other", 0) = 0`, "linkat"},
	} {
		t.Run(tc.reason, func(t *testing.T) {
			checkTrace(t, span("setup", makeDir, createDB, tc.call), 0, "peak.bytes=unknown reason="+tc.reason)
		})
	}
}

func TestTracePeaks(t *testing.T) {
	checkTrace(t, span("setup", makeDir, createDB, `pwrite64(7</store/db>, ""..., 12, 2) = 10`, `ftruncate(7</store/db>, 4) = 0`, `unlinkat(4</store>, "db", 0) = 0`, `openat(AT_FDCWD</src>, "/tmp", O_RDWR|O_TMPFILE, 0600) = 9</tmp/#874>(deleted)`, `pwrite64(9</tmp/#874>(deleted), ""..., 16, 0) = 16`, `close(7</store/db>(deleted)) = 0`, `close(9</tmp/#874>(deleted)) = 0`, createDB, `pwrite64(7</store/db>, ""..., 17, 0) = 17`), 0, "peak.bytes=20\n", "peak.descriptors=2\n", "file=/tmp/#874 outside peak.bytes=16 flags_modes_counts=map[0600:1 o_tmpfile:1 opens:1]", "file=/store/db inside peak.bytes=17 flags_modes_counts=map[0600:2 o_creat:2 opens:2 unlinks:1]")
}

func TestTraceOwnership(t *testing.T) {
	setup := span("setup", makeDir, createDB)
	split := "123   13:04:21.120000 fsync(7</store/db> <unfinished ...>\n"
	checkTrace(t, setup+traceMark("single", edgeBegin)+split, 1, "line 6: split syscall")
	checkTrace(t, split+setup, 1, "line 1: split syscall")
	checkTrace(t, setup+traceLine(syncDB), 1, "line 5: store call outside")
	checkTrace(t, traceLine(syncDB)+setup, 1, "line 1: store call outside")
}

func TestTraceReusedStdout(t *testing.T) {
	create := strings.Replace(createDB, "7</store/db>", "1</store/db>", 1)
	checkTrace(t, span("setup", makeDir, create, `write(1</store/db>, ""..., 4096) = 4096`), 0, "peak.bytes=unknown reason=write", "file=/store/db inside peak.bytes=unknown reason=write")
	checkTrace(t, span("setup", `openat(AT_FDCWD</src>, "/out/report", O_WRONLY|O_CREAT|O_EXCL, 0600) = 1</out/report>`, `write(1</out/report>, ""..., 4096) = 4096`), 0, "peak.bytes=0\n")
}

func TestTraceQuotedNonPath(t *testing.T) {
	const label = `prctl(PR_SET_NAME, "/store/worker") = 0`
	checkTrace(t, span("setup", label)+traceLine(label), 0, "prctl(-)=1")
}

func TestTraceUnresolvedWrite(t *testing.T) {
	for _, c := range []string{`write(1, ""..., 4) = 4`, `writev(7, [{iov_base=""..., iov_len=4}], 1) = 4`, `pwrite64(7, ""..., 4, 0) = 4`, `ftruncate(7, 4) = 0`, `fallocate(7, 0, 0, 4) = 0`} {
		name, _, _ := strings.Cut(c, "(")
		t.Run(name, func(t *testing.T) {
			checkTrace(t, span("setup", c), 0, "peak.bytes=unknown reason=unresolved "+name+" path\n")
		})
	}
}

func TestTraceSplitWithoutStorePath(t *testing.T) {
	input := traceMark("single", edgeBegin) + "123   13:04:21.120000 sync( <unfinished ...>\n"
	checkTrace(t, input, 1, "line 2: split syscall")
}

func TestTraceUnequalCommitRows(t *testing.T) {
	input := span("setup", makeDir, createDB) + span("commit-1", syncDB) + span("commit-2", syncDB, syncDB)
	var out, diag bytes.Buffer
	if status := command([]string{"summarize", "-dir", "/store"}, strings.NewReader(input), &out, &diag); status != 0 {
		t.Fatalf("status=%d: %s", status, &diag)
	}
	var rows []string
	for line := range strings.SplitSeq(out.String(), "\n") {
		if strings.HasPrefix(line, "op=") {
			rows = append(rows, line)
		}
	}
	want := []string{"op=setup count=1 file_syncs=0 dir_syncs=0 unknown_syncs=0 mkdirat(/store)=1 openat(/store/db)=1", "op=commit-1 count=1 file_syncs=1 dir_syncs=0 unknown_syncs=0 fdatasync(/store/db)=1", "op=commit-2 count=1 file_syncs=2 dir_syncs=0 unknown_syncs=0 fdatasync(/store/db)=2"}
	if !slices.Equal(rows, want) {
		t.Errorf("ordered rows = %q; want %q", rows, want)
	}
}
