package main

import (
	"bytes"
	"errors"
	"fmt"
	"io"
	"strings"
	"testing"
	"testing/iotest"
)

const (
	setupBegin  = `7 faccessat(AT_FDCWD</w>, "/dev/null/sqlite-probe-marker/setup/begin", F_OK) = -1 ENOTDIR (Not a directory)`
	setupEnd    = `7 faccessat(AT_FDCWD</w>, "/dev/null/sqlite-probe-marker/setup/end", F_OK) = -1 ENOTDIR (Not a directory)`
	commitBegin = `7 faccessat(AT_FDCWD</w>, "/dev/null/sqlite-probe-marker/commit-1/begin", F_OK) = -1 ENOTDIR (Not a directory)`
	commitEnd   = `7 faccessat(AT_FDCWD</w>, "/dev/null/sqlite-probe-marker/commit-1/end", F_OK) = -1 ENOTDIR (Not a directory)`
	verifyBegin = `7 faccessat(AT_FDCWD</w>, "/dev/null/sqlite-probe-marker/verify/begin", F_OK) = -1 ENOTDIR (Not a directory)`
	verifyEnd   = `7 faccessat(AT_FDCWD</w>, "/dev/null/sqlite-probe-marker/verify/end", F_OK) = -1 ENOTDIR (Not a directory)`
	closeBegin  = `7 faccessat(AT_FDCWD</w>, "/dev/null/sqlite-probe-marker/close/begin", F_OK) = -1 ENOTDIR (Not a directory)`
	closeEnd    = `7 faccessat(AT_FDCWD</w>, "/dev/null/sqlite-probe-marker/close/end", F_OK) = -1 ENOTDIR (Not a directory)`
	mkdir       = `7 mkdirat(AT_FDCWD</w>, "/d", 0700) = 0`
	openDir     = `7 openat(AT_FDCWD</w>, "/d", O_RDONLY) = 3</d>`
	createDB    = `7 openat(3</d>, "probe.db", O_CREAT|O_RDWR, 0600) = 4</d/probe.db>`
	syncDB      = `7 fsync(4</d/probe.db>) = 0`
	closeDB     = `7 close(4</d/probe.db>) = 0`
	closeDir    = `7 close(3</d>) = 0`
	// The last filler line has between one and two times this path length, which is below the line limit of the scanner.
	fillerPathBytes = 30000
)

func baseTrace(commit ...string) string {
	lines := []string{setupBegin, mkdir, openDir, createDB, setupEnd, commitBegin}
	lines = append(lines, commit...)
	lines = append(lines, commitEnd, verifyBegin, verifyEnd, closeBegin, closeDB, closeDir, closeEnd)
	return strings.Join(lines, "\n") + "\n"
}

func requireSummary(t *testing.T, trace string, want ...string) {
	t.Helper()
	var out, diag bytes.Buffer
	status := command([]string{"summarize"}, strings.NewReader(trace), &out, &diag)
	if status != 0 || diag.Len() != 0 {
		t.Fatalf("status=%d diagnostic=%q", status, diag.String())
	}
	for _, line := range want {
		if !strings.Contains("\n"+out.String(), "\n"+line+"\n") {
			t.Errorf("missing %q in:\n%s", line, &out)
		}
	}
}

func TestCommitAttribution(t *testing.T) {
	trace := strings.Join([]string{
		setupBegin, mkdir, openDir, createDB,
		`7 openat(3</d>, "probe.db-wal", O_CREAT|O_RDWR, 0600) = 5</d/probe.db-wal>`, syncDB, setupEnd,
		commitBegin, `7 fdatasync(5</d/probe.db-wal>) = 0`, commitEnd,
		`7 faccessat(AT_FDCWD</w>, "/dev/null/sqlite-probe-marker/commit-2/begin", F_OK) = -1 ENOTDIR (Not a directory)`,
		`7 fsync(4</d/probe.db>) = -1 EIO (Input/output error)`,
		`7 fsync(3</d>) = 0`,
		`7 faccessat(AT_FDCWD</w>, "/dev/null/sqlite-probe-marker/commit-2/end", F_OK) = -1 ENOTDIR (Not a directory)`,
		`7 faccessat(AT_FDCWD</w>, "/dev/null/sqlite-probe-marker/commit-3/begin", F_OK) = -1 ENOTDIR (Not a directory)`,
		`7 fsync(5</d/probe.db-wal>) = 0`,
		syncDB,
		`7 fsync(3</d>) = 0`,
		`7 pwrite64(4</d/probe.db>, ""..., 3, 0) = 3`,
		`7 pwrite64(4</d/probe.db>, ""..., 2, 3) = 2`,
		`7 ftruncate(4</d/probe.db>, 4) = 0`,
		`7 faccessat(AT_FDCWD</w>, "/dev/null/sqlite-probe-marker/commit-3/end", F_OK) = -1 ENOTDIR (Not a directory)`,
		`7 faccessat(AT_FDCWD</w>, "/dev/null/sqlite-probe-marker/commit-4/begin", F_OK) = -1 ENOTDIR (Not a directory)`,
		`7 fsync(5</d/probe.db-wal>) = 0`,
		`7 faccessat(AT_FDCWD</w>, "/dev/null/sqlite-probe-marker/commit-4/end", F_OK) = -1 ENOTDIR (Not a directory)`,
		`7 faccessat(AT_FDCWD</w>, "/dev/null/sqlite-probe-marker/commit-5/begin", F_OK) = -1 ENOTDIR (Not a directory)`,
		`7 faccessat(AT_FDCWD</w>, "/dev/null/sqlite-probe-marker/commit-5/end", F_OK) = -1 ENOTDIR (Not a directory)`,
		`7 faccessat(AT_FDCWD</w>, "/dev/null/sqlite-probe-marker/commit-6/begin", F_OK) = -1 ENOTDIR (Not a directory)`,
		`7 fsync(5</d/probe.db-wal>) = 0`, syncDB,
		`7 faccessat(AT_FDCWD</w>, "/dev/null/sqlite-probe-marker/commit-6/end", F_OK) = -1 ENOTDIR (Not a directory)`,
		verifyBegin, verifyEnd, closeBegin, syncDB, `7 close(5</d/probe.db-wal>) = 0`, closeDB, closeDir, closeEnd,
		`8 write(1</w/report>, ""..., 1) = 1`,
		`7 openat(AT_FDCWD</w>, "/dx/probe.db", O_RDONLY) = 4</dx/probe.db>`,
		`7 fsync(4</dx/probe.db>) = -1 EIO (Input/output error)`,
		`7 close(4</dx/probe.db>) = 0`,
		`7 openat(AT_FDCWD</w>, "/x", O_RDONLY) = 6</x>`,
		`7 close(6</x>) = 0`,
	}, "\n")
	requireSummary(t, trace, "trace.lines=45", "trace.thread=7", "trace.dir=/d", "markers.commit_pairs=6", "commits.one_sync=2", "commits.first_database_sync=3",
		"op=setup lines=1-7 file_syncs=1 dir_syncs=0 failed=0 syncs=fsync(probe.db) writes=none files=create(.),create(probe.db),create(probe.db-wal)",
		"op=commit-2 lines=11-14 file_syncs=0 dir_syncs=1 failed=1 syncs=fsync(.) writes=none files=none",
		"op=commit-3 lines=15-22 file_syncs=2 dir_syncs=1 failed=0 syncs=fsync(probe.db-wal),fsync(probe.db),fsync(.) writes=probe.db:2:5 files=truncate(probe.db)",
		"op=close lines=34-39 file_syncs=1 dir_syncs=0 failed=0 syncs=fsync(probe.db) writes=none files=none",
		"failed line=12 op=commit-2 call=fsync file=probe.db errno=EIO")
}

func TestFileLifetimes(t *testing.T) {
	trace := baseTrace(`7 openat(3</d>, "a", O_CREAT|O_RDWR, 0600) = 5</d/a>`,
		`7 pwrite64(5</d/a>, ""..., 10, 0) = 10`,
		`7 ftruncate(5</d/a>, 4) = 0`,
		`7 pwrite64(5</d/a>, ""..., 2, 1) = 2`,
		`7 openat(3</d>, "a", O_RDONLY) = 6</d/a>`,
		`7 unlinkat(3</d>, "a", 0) = 0`,
		`7 close(5</d/a>(deleted)) = 0`,
		`7 openat(3</d>, "b", O_CREAT|O_RDWR, 0600) = 5</d/b>`,
		`7 pwrite64(5</d/b>, ""..., 20, 2) = 20`,
		`7 close(6</d/a>(deleted)) = 0`,
		`7 openat(3</d>, "a", O_CREAT|O_RDWR, 0600) = 6</d/a>`,
		`7 pwrite64(6</d/a>, ""..., 3, 0) = 3`,
		`7 close(5</d/b>) = 0`,
		`7 openat(3</d>, "b", O_CREAT|O_TRUNC|O_RDWR, 0600) = 5</d/b>`,
		`7 pwrite64(5</d/b>, ""..., 23, 0) = 23`,
		`7 pwrite64(5</d/b>, ""..., 999999, 0) = -1 ENOSPC (No space left on device)`)
	trace = `7 openat(AT_FDCWD</w>, "/x", O_RDONLY) = 9</x>` + "\n" + trace
	requireSummary(t, trace, "peak.bytes=26 line=16 op=commit-1", "peak.descriptors=4 line=12 op=commit-1",
		"file=. creates=1 removes=0 truncates=0 unlinked_open=0 peak_bytes=0 peak_line=0 end=present",
		"file=a creates=2 removes=1 truncates=1 unlinked_open=1 peak_bytes=10 peak_line=9 end=present",
		"file=b creates=1 removes=0 truncates=1 unlinked_open=0 peak_bytes=23 peak_line=22 end=present",
		"op=commit-1 lines=7-24 file_syncs=0 dir_syncs=0 failed=1 syncs=none writes=a:3:15,b:2:43 files=create(a),truncate(a),unlink(a),create(b),create(a),truncate(b)",
		"failed line=23 op=commit-1 call=pwrite64 file=b errno=ENOSPC")
}

func TestFailedCloseReleasesDescriptor(t *testing.T) {
	trace := baseTrace(`7 openat(3</d>, "a", O_CREAT|O_RDWR, 0600) = 5</d/a>`,
		`7 pwrite64(5</d/a>, ""..., 10, 0) = 10`,
		`7 unlinkat(3</d>, "a", 0) = 0`,
		`7 close(5</d/a>(deleted)) = -1 EIO (Input/output error)`,
		`7 pwrite64(4</d/probe.db>, ""..., 20, 0) = 20`,
		`7 openat(3</d>, "b", O_CREAT|O_RDWR, 0600) = 5</d/b>`,
		`7 close(5</d/b>) = 0`)
	requireSummary(t, trace, "peak.bytes=20 line=11 op=commit-1",
		"op=commit-1 lines=6-14 file_syncs=0 dir_syncs=0 failed=1 syncs=none writes=a:1:10,probe.db:1:20 files=create(a),unlink(a),create(b)",
		"failed line=10 op=commit-1 call=close file=a errno=EIO")
}

func TestUnlinkClosedFile(t *testing.T) {
	trace := baseTrace(`7 openat(3</d>, "a", O_CREAT|O_RDWR, 0600) = 5</d/a>`,
		`7 pwrite64(5</d/a>, ""..., 6, 0) = 6`, `7 pwrite64(5</d/a>, ""..., 2, 0) = 2`,
		`7 close(5</d/a>) = 0`, `7 pwrite64(4</d/probe.db>, ""..., 2, 0) = 2`,
		`7 unlinkat(3</d>, "a", 0) = 0`, `7 pwrite64(4</d/probe.db>, ""..., 7, 0) = 7`)
	requireSummary(t, trace, "peak.bytes=8 line=11 op=commit-1",
		"file=a creates=1 removes=1 truncates=0 unlinked_open=0 peak_bytes=6 peak_line=8 end=removed")
}

func TestSetupDirectory(t *testing.T) {
	calls := []string{`7 openat(AT_FDCWD</w>, "/x", O_RDONLY) = 9</real/x>`, `7 mkdirat(AT_FDCWD</w>, "/x", 0700) = -1 EEXIST (File exists)`, mkdir, `7 openat(AT_FDCWD</d>, ".", O_RDONLY) = 9</d>`}
	requireSummary(t, strings.Replace(baseTrace(), mkdir, strings.Join(calls, "\n"), 1), "trace.dir=/d")
}

func TestTraceOutsideContract(t *testing.T) {
	base := baseTrace()
	cases := []struct{ name, trace, why string }{
		{"prefix before thread", baseTrace("!" + syncDB), "line 7: not a call line"},
		{"uppercase call", baseTrace(`7 FSYNC(4</d/probe.db>) = 0`), "line 7: not a call line"},
		{"prefix before arguments", baseTrace(`7 fsync(junk(4</d/probe.db>) = 0`), "line 7: unsupported form of fsync"},
		{"suffix after result", baseTrace(syncDB + " junk"), "line 7: unsupported form of fsync"},
		{"error result", baseTrace(`7 fsync(4</d/probe.db>) = -2 EIO (error)`), "line 7: unsupported form of fsync"},
		{"error name", baseTrace(`7 fsync(4</d/probe.db>) = -1 XIO (error)`), "line 7: unsupported form of fsync"},
		{"relative marker below root", strings.Replace(base, setupBegin, `7 faccessat(AT_FDCWD</dev/null/sqlite-probe-marker>, "setup/begin", F_OK) = -1 ENOTDIR (Not a directory)`, 1), "line 1: not a marker"},
		{"second directory in setup", strings.Replace(base, mkdir, mkdir+"\n"+mkdir, 1), "line 3: mkdirat on directory"},
		{"orphan end", setupEnd + "\n" + base, "line 1: unexpected end: setup"},
		{"mkdir before setup", mkdir + "\n" + base, "line 1: mkdirat outside measured directory: /d"},
		{"mkdir on another thread", strings.Replace(base, "7 mkdirat", "8 mkdirat", 1), "line 2: mkdirat outside measured directory: /d"},
		{"directory alphabet", baseTrace(`7 openat(AT_FDCWD</w+>, "/x", O_RDONLY) = 5</x>`), "line 7: unsupported form of openat"},
		{"unclean open result", baseTrace(`7 openat(AT_FDCWD</w>, "/else/probe.db", O_RDONLY) = 5</w/../d/probe.db>`), "line 7: path is not clean: /w/../d/probe.db"},
		{"unclean descriptor", baseTrace(`7 fsync(9</w/../d/probe.db>) = -1 EIO (Input/output error)`), "line 7: path is not clean: /w/../d/probe.db"},
		{"unclean marker directory", strings.Replace(base, "</w>", "</./w>", 1), "line 1: path is not clean: /./w"},
		{"relative parent", baseTrace(`7 openat(3</d>, "../else", O_RDONLY) = 5</else>`), "line 7: path is not clean: ../else"},
		{"extra argument", baseTrace(`7 fdatasync(4</d/probe.db>, bogus) = 0`), "line 7: unsupported form of fdatasync"},
		{"AT_FDCWD as descriptor", baseTrace(`7 fdatasync(AT_FDCWD</d/probe.db>) = 0`), "line 7: unsupported form of fdatasync"},
		{"bare descriptor", baseTrace(`7 fsync(4) = 0`), "line 7: unsupported form of fsync"},
		{"broken annotation", baseTrace(`7 fsync(4</d/probe.db) = 0`), "line 7: unsupported form of fsync"},
		{"positive sync result", baseTrace(`7 fsync(4</d/probe.db>) = 1`), "line 7: unsupported form of fsync"},
		{"zero-padded thread", strings.ReplaceAll(base, "7 ", "07 "), "line 1: not a call line"},
		{"relative marker directory", strings.Replace(base, "AT_FDCWD</w>", "AT_FDCWD<w>", 1), "line 1: unsupported form of faccessat"},
		{"relative result annotation", baseTrace(`7 openat(AT_FDCWD</w>, "/x", O_RDONLY) = 5<x>`), "line 7: unsupported form of openat"},
		{"relative descriptor annotation", baseTrace(`7 close(9<outside>) = 0`), "line 7: unsupported form of close"},
		{"tracked descriptor, outside path", baseTrace(`7 fsync(4</other/x>) = 0`), "line 7: descriptor 4 names /other/x, not /d/probe.db"},
		{"untracked descriptor, inside path", baseTrace(`7 fsync(9</d/probe.db>) = -1 EIO (Input/output error)`), "line 7: descriptor 9 has no open in trace"},
		{"deleted without unlink", strings.Replace(base, "close(4</d/probe.db>)", "close(4</d/probe.db>(deleted))", 1), "line 11: descriptor 4 (deleted) marker disagrees with link state"},
		{"unlinked without deleted", baseTrace(`7 unlinkat(3</d>, "probe.db", 0) = 0`), "line 12: descriptor 4 (deleted) marker disagrees with link state"},
		{"no database in setup", strings.ReplaceAll(strings.ReplaceAll(base, createDB+"\n", ""), closeDB+"\n", ""), "line 4: setup did not create probe.db in the measured directory"},
		{"append descriptor", baseTrace(`7 openat(3</d>, "probe.db", O_RDWR|O_APPEND) = 5</d/probe.db>`), "line 7: unsupported form of openat"},
		{"create without mode", baseTrace(`7 openat(3</d>, "probe.db", O_CREAT|O_RDWR) = 5</d/probe.db>`), "line 7: O_CREAT without mode"},
		{"open returns 05", baseTrace(`7 openat(3</d>, "probe.db", O_RDONLY) = 05</d/probe.db>`), "line 7: unsupported form of openat"},
		{"ten-digit descriptor", baseTrace(`7 openat(3</d>, "probe.db", O_RDONLY) = 1111111111</d/probe.db>`), "line 7: unsupported form of openat"},
		{"other call", baseTrace(`7 renameat(AT_FDCWD</w>, "old", 3</d>, "new") = 0`), "line 7: call outside the model: renameat"},
		{"sync()", baseTrace(`7 sync() = 0`), "line 7: call outside the model: sync"},
		{"unlisted call", baseTrace(`7 read(4</d/probe.db>, ""..., 1) = 1`), "line 7: call outside the model: read"},
		{"short write", baseTrace(`7 pwrite64(4</d/probe.db>, ""..., 8, 0) = 1`), "line 7: write result differs from length"},
		{"result above length", baseTrace(`7 pwrite64(4</d/probe.db>, ""..., 1, 0) = 8`), "line 7: write result differs from length"},
		{"zero-length write", baseTrace(`7 pwrite64(4</d/probe.db>, ""..., 0, 100) = 0`), "line 7: unsupported form of pwrite64"},
		{"13-digit offset", baseTrace(`7 pwrite64(4</d/probe.db>, ""..., 1, 1000000000000) = 1`), "line 7: unsupported form of pwrite64"},
		{"13-digit write length", baseTrace(`8 write(1</w/report>, ""..., 1000000000000) = 1`), "line 7: unsupported form of write"},
		{"captured write body", baseTrace(`7 pwrite64(4</d/probe.db>, "a"..., 1, 0) = 1`), "line 7: unsupported form of pwrite64"},
		{"write without offset inside", baseTrace(`7 write(4</d/probe.db>, ""..., 1) = 1`), "line 7: write in measured directory"},
		{"second directory", baseTrace(`7 mkdirat(AT_FDCWD</w>, "/d/sub", 0700) = 0`), "line 7: mkdirat in measured directory"},
		{"bad mode", strings.Replace(base, "0700", "0999", 1), "line 2: unsupported form of mkdirat"},
		{"sync outside directory", baseTrace(`7 fsync(9</dx/probe.db>) = 0`), "line 7: fsync outside measured directory: /dx/probe.db"},
		{"positioned write outside directory", baseTrace(`7 pwrite64(9</var/tmp/x>, ""..., 1, 0) = 1`), "line 7: pwrite64 outside measured directory: /var/tmp/x"},
		{"create before setup", `7 openat(AT_FDCWD</w>, "/var/tmp/x", O_RDONLY|O_CREAT, 0600) = 9</var/tmp/x>` + "\n" + base, "line 1: openat with O_CREAT outside measured directory: /var/tmp/x"},
		{"unlink after close", base + `7 unlinkat(AT_FDCWD</w>, "/var/tmp/x", 0) = 0`, "line 14: unlinkat outside measured directory: /var/tmp/x"},
		{"other thread", baseTrace(`8 fsync(4</d/probe.db>) = 0`), "line 7: call outside a workload marker pair"},
		{"outside a pair", strings.Replace(base, setupEnd, setupEnd+"\n"+syncDB, 1), "line 6: call outside a workload marker pair"},
		{"symbolic link", baseTrace(`7 openat(AT_FDCWD</w>, "/d/x", O_RDWR|O_CREAT, 0600) = 5</real/x>`), "line 7: open returned /real/x for /d/x"},
		{"link into the directory", baseTrace(`7 openat(AT_FDCWD</w>, "/else/x", O_RDONLY) = 5</d/x>`), "line 7: open returned /d/x for /else/x"},
		{"open of unknown file", baseTrace(`7 openat(AT_FDCWD</w>, "/d/x", O_RDWR) = 5</d/x>`), "line 7: open of a file the trace did not create"},
		{"descriptor opened twice", baseTrace(`7 openat(AT_FDCWD</w>, "/d/x", O_RDWR|O_CREAT, 0600) = 4</d/x>`), "line 7: descriptor 4 opened twice"},
		{"created again while open", baseTrace(`7 openat(3</d>, "a", O_CREAT|O_RDWR, 0600) = 5</d/a>`, `7 unlinkat(3</d>, "a", 0) = 0`, `7 openat(3</d>, "a", O_CREAT|O_RDWR, 0600) = 6</d/a>`), "line 9: file created again while removed file is open"},
		{"unfinished", baseTrace(`7 fsync(4</d/probe.db> <unfinished ...>`), "line 7: unsupported form of fsync"},
		{"signal line", baseTrace(`7 --- SIGURG {si_signo=SIGURG} ---`), "line 7: not a call line"},
		{"exit line", baseTrace(`7 +++ exited with 0 +++`), "line 7: not a call line"},
		{"padded result", baseTrace(`7 fsync(4</d/probe.db>)     = 0`), "line 7: unsupported form of fsync"},
		{"unknown result", baseTrace(`7 fsync(4</d/probe.db>) = ?`), "line 7: unsupported form of fsync"},
		{"truncate the directory", baseTrace(`7 ftruncate(3</d>, 100) = 0`), "line 7: ftruncate on directory"},
		{"name with a space", baseTrace(`7 openat(AT_FDCWD</w>, "/d/a b", O_RDONLY) = -1 ENOENT (No such file or directory)`), "line 7: unsupported form of openat"},
		{"marker with wrong errno", strings.Replace(base, "ENOTDIR (Not a directory)", "ENOENT (No such file or directory)", 1), "line 1: not a marker"},
		{"marker with R_OK", strings.Replace(base, "F_OK", "R_OK", 1), "line 1: unsupported form of faccessat"},
		{"faccessat not a marker", baseTrace(`7 faccessat(AT_FDCWD</w>, "/tmp", F_OK) = -1 ENOTDIR (Not a directory)`), "line 7: not a marker"},
		{"nested begin", baseTrace(commitBegin), "line 7: unexpected begin: commit-1"},
		{"marker on other thread", strings.Replace(base, commitEnd, strings.Replace(commitEnd, "7 ", "8 ", 1), 1), "line 7: marker on another thread"},
		{"empty", "", "line 1: trace ends before close/end"},
		{"no close pair", strings.Split(base, closeBegin)[0], "line 10: trace ends before close/end"},
		{"missing commit end", strings.Split(base, commitEnd)[0], "line 7: trace ends before close/end"},
		{"empty setup", strings.Replace(base, strings.Join([]string{mkdir, openDir, createDB, ""}, "\n"), "", 1), "line 2: setup did not create probe.db in the measured directory"},
		{"commit-2 first", strings.ReplaceAll(base, "commit-1", "commit-2"), "line 6: unexpected begin: commit-2"},
		{"over budget", base + strings.Repeat("8 close(3</x>) = 0\n", maxTraceLines+1-strings.Count(base, "\n")), fmt.Sprintf("line %d: trace line limit exceeded", maxTraceLines+1)},
		{"joined failures", baseTrace(`7 fsync(9</outside>) = -1 EIO (Input/output error)` + "\t" + `7 fsync(4</d/probe.db>) = -1 ENOSPC (No space left on device)`), "line 7: unsupported form of fsync"},
		{"path-only truncation", baseTrace(`7 openat(3</d>, "probe.db", O_RDONLY|O_TRUNC|O_PATH) = 5</d/probe.db>`), "line 7: unsupported form of openat"},
		{"invalid setup directory", strings.Replace(base, mkdir, `7 mkdirat(AT_FDCWD</w>, "/", 0700) = 0`, 1), "line 2: invalid path: /"},
		{"write-only open outside", baseTrace(`7 openat(AT_FDCWD</w>, "/x", O_WRONLY) = 5</x>`), "line 7: openat with O_WRONLY outside measured directory: /x"},
		{"read-write open outside", baseTrace(`7 openat(AT_FDCWD</w>, "/x", O_RDWR) = 5</x>`), "line 7: openat with O_RDWR outside measured directory: /x"},
		{"truncate on open outside", baseTrace(`7 openat(AT_FDCWD</w>, "/x", O_RDONLY|O_TRUNC) = 5</x>`), "line 7: openat with O_TRUNC outside measured directory: /x"},
		{"verify first", strings.Join([]string{verifyBegin, verifyEnd, closeBegin, closeEnd}, "\n"), "line 1: unexpected begin: verify"},
		{"no commit", strings.Replace(base, commitBegin+"\n"+commitEnd+"\n", "", 1), "line 6: unexpected begin: verify"},
		{"verify after close", base + strings.Join([]string{verifyBegin, verifyEnd, closeBegin, closeEnd}, "\n"), "line 14: unexpected begin: verify"},
		{"verify after verify", strings.Replace(base, closeBegin, verifyBegin+"\n"+verifyEnd+"\n"+closeBegin, 1), "line 10: unexpected begin: verify"},
		{"close after close", base + closeBegin + "\n" + closeEnd, "line 14: unexpected begin: close"},
		{"skipped commit", strings.Replace(base, verifyBegin, strings.ReplaceAll(commitBegin+"\n"+commitEnd, "commit-1", "commit-3")+"\n"+verifyBegin, 1), "line 8: unexpected begin: commit-3"},
		{"second unlink", baseTrace(`7 openat(3</d>, "a", O_RDWR|O_CREAT, 0600) = 5</d/a>`, `7 unlinkat(3</d>, "a", 0) = 0`, `7 unlinkat(3</d>, "a", 0) = 0`), "line 9: unlink of a file the trace did not create"},
		{"unknown edge", strings.Replace(base, "setup/begin", "setup/other", 1), "line 1: unknown marker edge"},
		{"wrong end", strings.Replace(base, commitEnd, verifyEnd, 1), "line 7: unexpected end: verify"},
		{"unlink unknown file", baseTrace(`7 unlinkat(3</d>, "missing", 0) = 0`), "line 7: unlink of a file the trace did not create"},
		{"unlink with nonzero flag", baseTrace(`7 openat(3</d>, "a", O_RDWR|O_CREAT, 0600) = 5</d/a>`, `7 close(5</d/a>) = 0`, `7 unlinkat(3</d>, "a", 1) = 0`), "line 9: unsupported form of unlinkat"},
		{"exclusive create of a linked file", baseTrace(`7 openat(3</d>, "a", O_RDWR|O_CREAT|O_EXCL, 0600) = 5</d/a>`, closeDB, `7 openat(AT_FDCWD</>, "/d/probe.db", O_RDWR|O_CREAT|O_EXCL|O_TRUNC, 0600) = -1 EEXIST (File exists)`, `7 openat(AT_FDCWD</>, "/d/probe.db", O_RDWR|O_CREAT|O_EXCL|O_TRUNC, 0600) = 4</d/probe.db>`), "line 10: O_CREAT with O_EXCL on a file that exists"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			requireRejection(t, tc.trace, tc.why)
		})
	}
}

func requireRejection(t *testing.T, trace string, why string) {
	t.Helper()
	var out, diag bytes.Buffer
	status := command([]string{"summarize"}, strings.NewReader(trace), &out, &diag)
	if status != 1 || out.Len() != 0 || diag.String() != "probe: "+why+"\n" {
		t.Fatalf("status=%d output=%q diagnostic=%q, want %q", status, out.String(), diag.String(), why)
	}
}

// sizedTrace returns a trace of the given size that the reader accepts. The added lines are writes outside the measured directory.
func sizedTrace(size int) string {
	const head, tail = `8 write(1</w`, `>, ""..., 1) = 1` + "\n"
	line := head + strings.Repeat("x", fillerPathBytes) + tail
	base := baseTrace()
	lines := (size-len(base))/len(line) - 1
	last := size - len(base) - lines*len(line) - len(head) - len(tail)
	return base + strings.Repeat(line, lines) + head + strings.Repeat("x", last) + tail
}

func TestTraceByteLimit(t *testing.T) {
	atLimit := sizedTrace(maxTraceBytes)
	requireSummary(t, atLimit, fmt.Sprintf("trace.lines=%d", strings.Count(atLimit, "\n")))
	overLimit := sizedTrace(maxTraceBytes + 1)
	requireRejection(t, overLimit, fmt.Sprintf("line %d: trace byte limit exceeded", strings.Count(overLimit, "\n")))
}

func TestCallForms(t *testing.T) {
	// A shared operand can have a different grammar at each use in a call.
	forms := []string{
		`openat(5</w>, "x", O_RDONLY|O_CLOEXEC, 0600) = 8</r>`,
		`close(5</w>) = 0`, `fsync(5</w>) = 0`, `fdatasync(5</w>) = 0`,
		`ftruncate(5</w>, 14) = 0`, `pwrite64(5</w>, ""..., 12, 14) = 12`, `write(5</w>, ""..., 12) = 12`,
		`unlinkat(5</w>, "x", 0) = 0`, `mkdirat(5</w>, "x", 0600) = 0`, `faccessat(AT_FDCWD</w>, "x", F_OK) = 0`,
	}
	for _, form := range forms {
		name, _, _ := strings.Cut(form, "(")
		for _, change := range []struct{ from, to string }{
			{"</w>", "</w+>"},
			{"</w>", "<w>"},
			{"</r>", "</r+>"},
			{"</r>", "<r>"},
			{`"x"`, `"x+"`},
			{"5<", "05<"},
			{"5<", "1111111111<"},
			{"5<", "AT_OTHER<"},
			{"AT_FDCWD", "AT_OTHER"},
			{"8<", "08<"},
			{"8<", "1111111111<"},
			{"0600", "06000"},
			{"0600", "0800"},
			{"O_RDONLY", "O_PATH"},
			{"O_CLOEXEC", "O_PATH"},
			{", 14)", ", 1000000000000)"},
			{", 12", ", 0"},
			{", 12", ", 1000000000000"},
			{"= 12", "= 1000000000000"},
			{`""...`, `"a"...`},
			{"F_OK", "R_OK"},
			{", 0)", ", 1)"},
			{"= 0", "= 1"},
		} {
			if !strings.Contains(form, change.from) {
				continue
			}
			t.Run(name+"/"+change.from+" to "+change.to, func(t *testing.T) {
				line := "7 " + strings.Replace(form, change.from, change.to, 1)
				requireRejection(t, baseTrace(line), "line 7: unsupported form of "+name)
			})
		}
	}
}

func TestTraceCommandSurface(t *testing.T) {
	const calls = "openat,close,fsync,fdatasync,ftruncate,pwrite64,write,unlinkat,mkdirat,faccessat," +
		"sync_file_range,msync,syncfs,sync,fallocate,renameat,renameat2,linkat,writev,pwritev,fchmod,fchmodat,fchown,fchownat\n"
	for _, tc := range []struct {
		args            string
		input           io.Reader
		status          int
		out, diagnostic string
	}{
		{"", strings.NewReader(""), 2, "", "probe: " + usage + "\n"},
		{"summarize x", strings.NewReader(""), 2, "", "probe: usage: probe summarize < <strace output>\n"},
		{"summarize", io.MultiReader(strings.NewReader(baseTrace()), iotest.ErrReader(errors.New("scan failed"))), 1, "", "probe: line 14: scan failed\n"},
		{"trace-calls", strings.NewReader(""), 0, calls, ""},
		{"trace-calls x", strings.NewReader(""), 2, "", "probe: usage: probe trace-calls\n"},
	} {
		t.Run(tc.args, func(t *testing.T) {
			var out, diag bytes.Buffer
			status := command(strings.Fields(tc.args), tc.input, &out, &diag)
			if status != tc.status || out.String() != tc.out {
				t.Fatalf("status=%d out=%q diagnostic=%q", status, out.String(), diag.String())
			}
			if diag.String() != tc.diagnostic {
				t.Fatalf("diagnostic=%q, want %q", diag.String(), tc.diagnostic)
			}
		})
	}
}

func TestSummaryWriteFailure(t *testing.T) {
	reader, writer := io.Pipe()
	if err := reader.CloseWithError(errors.New("summary write failed")); err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{"summarize", "trace-calls"} {
		var diag bytes.Buffer
		status := command([]string{name}, strings.NewReader(baseTrace()), writer, &diag)
		if status != 1 || diag.String() != "probe: summary write failed\n" {
			t.Fatalf("%s: status=%d diagnostic=%q", name, status, diag.String())
		}
	}
}

func TestDiagnosticWriteFailure(t *testing.T) {
	reader, writer := io.Pipe()
	if err := reader.CloseWithError(errors.New("diagnostic write failed")); err != nil {
		t.Fatal(err)
	}
	var out bytes.Buffer
	if status := command(nil, strings.NewReader(""), &out, writer); status != 1 || out.Len() != 0 {
		t.Fatalf("status=%d output=%q", status, out.String())
	}
}
