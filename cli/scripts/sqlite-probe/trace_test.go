package main

import (
	"bytes"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"slices"
	"strconv"
	"strings"
	"testing"
	"testing/iotest"
)

const linuxWantStatus = "DELETE commit exit=0\nDELETE interrupt exit=137\nDELETE recover exit=0\nDELETE privacy exit=0\nDELETE untraced exit=0\n" +
	"WAL commit exit=0\nWAL interrupt exit=137\nWAL recover exit=0\nWAL privacy exit=0\nWAL untraced exit=0\n"

var (
	linuxScenarios = []struct {
		name string
		tx   int
		ops  []string
	}{
		{"commit", 22, []string{"setup", "single", "batch", "commit-1", "commit-2", "commit-3", "commit-4", "commit-5", "commit-6", "commit-7", "commit-8", "commit-9", "commit-10", "commit-11", "commit-12", "commit-13", "commit-14", "commit-15", "commit-16", "commit-17", "commit-18", "commit-19", "commit-20", "verify", "close"}},
		{"interrupt", 2, []string{"setup", "single-1", "single-2", "verify", "pending-batch"}},
		{"recover", 0, []string{"setup", "verify", "close"}},
		{"privacy", 2, []string{"setup", "populate", "baseline", "restrict", "after-restrict", "rewrite", "after-rewrite", "checkpoint", "after-checkpoint", "close"}},
	}
	linuxWantStores = []string{"DELETE-commit", "DELETE-interrupt", "DELETE-privacy", "DELETE-untraced", "WAL-commit", "WAL-interrupt", "WAL-privacy", "WAL-untraced"}
)

func traceMark(tid, at, op, edge string) string {
	return tid + `   faccessat(` + at + `, "` + markerRoot + "/" + op + "/" + edge + `", F_OK) = -1 ENOTDIR (Not a directory)` + "\n"
}

type failWriter struct{ err error }

func (w failWriter) Write([]byte) (int, error) { return 0, w.err }

func TestSummary(t *testing.T) {
	const cwd = "AT_FDCWD</src/dir@1>"
	unrelated := "123   faccessat(" + cwd + `, "/store/probe.db-journal", F_OK) = -1 ENOENT (No such file or directory)` + "\n"
	freshSetup := "123   openat(" + cwd + `, "/proc/self/cgroup", O_RDONLY|O_CLOEXEC) = 3</proc/123/cgroup>` + "\n123   close(3</proc/123/cgroup>) = 0\n" +
		"123   openat(" + cwd + `, "/sys/fs/cgroup/user.slice/session@1.scope/cpu.max", O_RDONLY|O_CLOEXEC) = 3</sys/fs/cgroup/user.slice/session@1.scope/cpu.max>` + "\n" +
		traceMark("123", cwd, "setup", edgeBegin) + unrelated +
		"123   mkdirat(" + cwd + `, "/store", 0700) = 0` + "\n123   openat(" + cwd + `, "/store", O_RDONLY|O_CLOEXEC) = 4</store>` + "\n" +
		`123   openat(4</store>, "probe.db", O_WRONLY|O_CREAT|O_EXCL|O_NOFOLLOW|O_CLOEXEC, 0600) = 5</store/probe.db>` + "\n123   close(5</store/probe.db>) = 0\n" +
		"123   openat(" + cwd + `, "/store/probe.db", O_RDWR|O_LARGEFILE|O_NOFOLLOW|O_CLOEXEC) = 7</store/probe.db>` + "\n" +
		"123   openat(" + cwd + `, "/dev/urandom", O_RDONLY|O_LARGEFILE|O_CLOEXEC) = 5</dev/urandom<char 1:9>>` + "\n123   close(5</dev/urandom<char 1:9>>) = 0\n" +
		traceMark("123", "AT_FDCWD", "setup", edgeEnd) + `123   write(1</out/run.log>, ""..., 20) = 20` + "\n" +
		`124   write(6<{eventfd-count=0, eventfd-id=12, eventfd-semaphore=0}>, ""..., 8) = 8` + "\n"

	committedAndOpen := freshSetup +
		traceMark("123", cwd, "single", edgeBegin) +
		"123   fdatasync(7</store/probe.db>) = 0\n123   fsync(7</store/probe.db>) = 0\n123   fsync(4</store>) = 0\n" +
		traceMark("123", cwd, "single", edgeCommit) +
		traceMark("123", cwd, "batch", edgeBegin) + traceMark("123", cwd, "batch", edgeCommit) +
		traceMark("123", cwd, "verify", edgeBegin) + traceMark("123", cwd, "verify", edgeEnd) +
		traceMark("123", cwd, "verify", edgeBegin) + "123   fdatasync(7</store/probe.db>) = 0\n" + traceMark("123", cwd, "verify", edgeEnd) +
		traceMark("123", cwd, "pending-batch", edgeBegin) + "123   fdatasync(7</store/probe.db>) = 0\n124  ???( <detached ...>\n125  ???( <unfinished ...>\n"
	wantCommittedAndOpen := "event_transactions=2 peak_bytes=0 peak_descriptors=2\n" +
		"file=/store/probe.db scope=inside opens=2 o_creat=1 unlinks=0 requested_modes=0600:1 peak_bytes=0\n" +
		"op=setup event_transactions=0 file_syncs=0 dir_syncs=0\n" +
		"sync op=single call=fdatasync target=/store/probe.db\nsync op=single call=fsync target=/store/probe.db\nsync op=single call=fsync target=/store\n" +
		"op=single event_transactions=1 file_syncs=2 dir_syncs=1\nop=batch event_transactions=1 file_syncs=0 dir_syncs=0\n" +
		"op=verify event_transactions=0 file_syncs=0 dir_syncs=0\nsync op=verify call=fdatasync target=/store/probe.db\n" +
		"op=verify event_transactions=0 file_syncs=1 dir_syncs=0\nsync op=pending-batch call=fdatasync target=/store/probe.db\n" +
		"op=pending-batch event_transactions=0 file_syncs=1 dir_syncs=0 interrupted\n"

	aliases := traceMark("123", cwd, "work", edgeBegin) + "123   mkdirat(" + cwd + `, "/store", 0700) = 0` + "\n" +
		"123   openat(" + cwd + `, "/store/probe.db", O_RDWR|O_CREAT|O_EXCL|O_CLOEXEC, 0600) = 7</store/probe.db>` + "\n" +
		`123   pwrite64(7</store/probe.db>, ""..., 24, 2) = 18` + "\n" + `123   pwrite64(7</store/probe.db>, ""..., 12, 99) = 0` + "\n" +
		"123   openat(" + cwd + `, "/store/probe.db", O_RDWR|O_CLOEXEC) = 8</store/probe.db>` + "\n" +
		"123   ftruncate(8</store/probe.db>, 6) = 0\n" + `123   pwrite64(7</store/probe.db>, ""..., 2, 0) = 2` + "\n" +
		"123   unlinkat(" + cwd + `, "/store/probe.db", 0) = 0` + "\n" +
		"123   openat(" + cwd + `, "/store/probe.db", O_RDWR|O_CREAT|O_CLOEXEC, 0640) = 9</store/probe.db>` + "\n" +
		`123   pwrite64(9</store/probe.db>, ""..., 16, 0) = 16` + "\n" +
		"123   close(7</store/probe.db>(deleted)) = 0\n123   close(8</store/probe.db (deleted)>) = 0\n123   close(9</store/probe.db>) = 0\n" +
		"123   openat(" + cwd + `, "/tmp/probe-tmp", O_RDWR|O_CREAT|O_EXCL|O_CLOEXEC, 0600) = 7</tmp/probe-tmp>` + "\n" +
		`123   pwrite64(7</tmp/probe-tmp>, ""..., 3, 0) = 3` + "\n123   fsync(7</tmp/probe-tmp>) = 0\n123   close(7</tmp/probe-tmp>) = 0\n123   unlinkat(" + cwd + `, "/tmp/probe-tmp", 0) = 0` + "\n" +
		traceMark("123", cwd, "work", edgeEnd)
	wantAliases := "event_transactions=0 peak_bytes=22 peak_descriptors=3\n" +
		"file=/store/probe.db scope=inside opens=3 o_creat=2 unlinks=1 requested_modes=0600:1,0640:1 peak_bytes=20\n" +
		"file=/tmp/probe-tmp scope=outside opens=1 o_creat=1 unlinks=1 requested_modes=0600:1 peak_bytes=3\n" +
		"sync op=work call=fsync target=/tmp/probe-tmp\nop=work event_transactions=0 file_syncs=1 dir_syncs=0\n"

	preexisting := traceMark("123", cwd, "setup", edgeBegin) +
		"123   openat(" + cwd + `, "/store/probe.db", O_RDWR|O_CLOEXEC) = 4</store/probe.db>` + "\n123   openat(" + cwd + `, "/store/probe.db-wal", O_RDWR|O_CREAT|O_CLOEXEC, 0600) = 5</store/probe.db-wal>` + "\n" +
		"123   ftruncate(4</store/probe.db>, 8192) = 0\n123   close(5</store/probe.db-wal>) = 0\n123   unlinkat(" + cwd + `, "/store/probe.db-wal", 0) = 0` + "\n" +
		"123   unlinkat(" + cwd + `, "/store/probe.db-journal", 0) = 0` + "\n" + traceMark("123", cwd, "setup", edgeEnd)
	wantPreexisting := "event_transactions=0 peak_bytes=unknown peak_descriptors=2\n" +
		"file=/store/probe.db scope=inside opens=1 o_creat=0 unlinks=0 requested_modes=unknown peak_bytes=unknown\n" +
		"file=/store/probe.db-journal scope=inside opens=0 o_creat=0 unlinks=1 requested_modes=unknown peak_bytes=unknown\n" +
		"file=/store/probe.db-wal scope=inside opens=1 o_creat=1 unlinks=1 requested_modes=0600:1 peak_bytes=unknown\n" +
		"op=setup event_transactions=0 file_syncs=0 dir_syncs=0\n"

	x86OpenUnlink := traceMark("123", cwd, "work", edgeBegin) +
		`123   access("/store/probe.db-journal", F_OK) = -1 ENOENT (No such file or directory)` + "\n123   mkdirat(" + cwd + `, "/store", 0700) = 0` + "\n" +
		`123   open("/store/probe.db", O_RDWR|O_CREAT|O_EXCL|O_CLOEXEC, 0600) = 4</store/probe.db>` + "\n" + `123   pwrite64(4</store/probe.db>, ""..., 4096, 0) = 4096` + "\n" +
		"123   close(4</store/probe.db>) = 0\n" +
		`123   open("/store/probe.db-journal", O_RDWR|O_CREAT|O_CLOEXEC, 0600) = 5</store/probe.db-journal>` + "\n" + `123   pwrite64(5</store/probe.db-journal>, ""..., 512, 0) = 512` + "\n" +
		"123   close(5</store/probe.db-journal>) = 0\n" + `123   unlink("/store/probe.db-journal") = 0` + "\n" + traceMark("123", cwd, "work", edgeEnd) +
		traceMark("123", cwd, "close", edgeBegin) + traceMark("123", cwd, "close", edgeEnd) + "124  ???( <detached ...>\n125  ???()                            = ?\n126  <... ??? resumed>)                = ?\n"
	wantX86OpenUnlink := "event_transactions=0 peak_bytes=4608 peak_descriptors=1\n" +
		"file=/store/probe.db scope=inside opens=1 o_creat=1 unlinks=0 requested_modes=0600:1 peak_bytes=4096\n" +
		"file=/store/probe.db-journal scope=inside opens=1 o_creat=1 unlinks=1 requested_modes=0600:1 peak_bytes=512\n" +
		"op=work event_transactions=0 file_syncs=0 dir_syncs=0\nop=close event_transactions=0 file_syncs=0 dir_syncs=0\n"

	outsideNonexclusive := traceMark("123", cwd, "work", edgeBegin) + "123   mkdirat(" + cwd + `, "/store", 0700) = 0` + "\n" +
		"123   openat(" + cwd + `, "/tmp/probe-tmp", O_RDWR|O_CREAT|O_CLOEXEC, 0600) = 7</tmp/probe-tmp>` + "\n" + traceMark("123", cwd, "work", edgeEnd)
	wantOutsideNonexclusive := "event_transactions=0 peak_bytes=unknown peak_descriptors=1\n" +
		"file=/tmp/probe-tmp scope=outside opens=1 o_creat=1 unlinks=0 requested_modes=0600:1 peak_bytes=unknown\nop=work event_transactions=0 file_syncs=0 dir_syncs=0\n"

	splitRecords := freshSetup + traceMark("123", cwd, "close", edgeBegin) +
		`123   pwrite64(7</store/probe.db>, ""..., 24, 49472 <unfinished ...>` + "\n" +
		`124   write(6<{eventfd-count=0, eventfd-id=12, eventfd-semaphore=0}>, ""..., 8 <unfinished ...>` + "\n" +
		"123   <... pwrite64 resumed>) = 24\n124   <... write resumed>) = 8\n" +
		"123   close(7</store/probe.db> <unfinished ...>\n" + unrelated + "123   <... close resumed>) = 0\n" +
		traceMark("123", cwd, "close", edgeEnd) + "124  ???( <unfinished ...>\n"
	wantSplitRecords := "event_transactions=0 peak_bytes=49496 peak_descriptors=2\n" +
		"file=/store/probe.db scope=inside opens=2 o_creat=1 unlinks=0 requested_modes=0600:1 peak_bytes=49496\n" +
		"op=setup event_transactions=0 file_syncs=0 dir_syncs=0\nop=close event_transactions=0 file_syncs=0 dir_syncs=0\n"

	splitEventfd := `12534 faccessat(AT_FDCWD</work/cli>, "/dev/null/sqlite-probe-marker/rewrite/begin", F_OK <unfinished ...>` + "\n" +
		`12537 write(7<anon_inode:[eventfd]>, ""..., 8 <unfinished ...>` + "\n" +
		"12534 <... faccessat resumed>)          = -1 ENOTDIR (Not a directory)\n" +
		"12537 <... write resumed>)              = 8\n" + traceMark("12534", cwd, "rewrite", edgeEnd)
	wantSplitEventfd := "event_transactions=0 peak_bytes=0 peak_descriptors=0\nop=rewrite event_transactions=0 file_syncs=0 dir_syncs=0\n"

	failedRuntimeOpens := `123   open("/sys/kernel/mm/transparent_hugepage/hpage_pmd_size", O_RDONLY) = -1 ENOENT (No such file or directory)` + "\n" +
		`123   openat(AT_FDCWD</work>, "/proc/self/cgroup", O_RDONLY|O_CLOEXEC) = -1 EACCES (Permission denied)` + "\n" +
		`123   openat(AT_FDCWD, "/sys/fs/cgroup/user.slice/session@1.scope/cpu.max", O_RDONLY|O_CLOEXEC) = -1 ENOENT` + "\n"

	for _, tc := range []struct{ name, input, want string }{
		{"committed_and_open", committedAndOpen, wantCommittedAndOpen},
		{"aliases", aliases, wantAliases},
		{"preexisting", preexisting, wantPreexisting},
		{"x86_64_open_unlink", x86OpenUnlink, wantX86OpenUnlink},
		{"split_records", splitRecords, wantSplitRecords},
		{"split_anon_eventfd", splitEventfd, wantSplitEventfd},
		{"outside_nonexclusive", outsideNonexclusive, wantOutsideNonexclusive},
		{"failed_runtime_opens", failedRuntimeOpens + preexisting, wantPreexisting},
	} {
		t.Run(tc.name, func(t *testing.T) {
			var out, diag bytes.Buffer
			if status := command([]string{"summarize", "/store"}, strings.NewReader(tc.input), &out, &diag); status != 0 || diag.Len() != 0 || out.String() != tc.want {
				t.Fatalf("status=%d diag=%q\nout:\n%s\nwant:\n%s", status, diag.String(), out.String(), tc.want)
			}
		})
	}

	inOp := freshSetup + traceMark("123", cwd, "sample", edgeBegin)
	recoverOp := traceMark("123", cwd, "setup", edgeBegin)
	for _, tc := range []struct{ name, prefix, bad, reason string }{
		{"missing_begin", "", unrelated, reasonMissing},
		{"invalid_marker", freshSetup, traceMark("123", cwd, "sample", "bad"), reasonMarker},
		{"outside_op", freshSetup, "123   fdatasync(7</store/probe.db>) = 0\n", reasonOutsideOp},
		{"invalid_target", inOp, "123   fsync(4</store2>) = 0\n", reasonTarget},
		{"bad_descriptor", inOp, "123   fdatasync(7</store/other.db>) = 0\n", reasonDescriptor},
		{"bad_number", inOp, "123   ftruncate(7</store/probe.db>, 99999999999999999999) = 0\n", reasonNumber},
		{"unexpected_record", inOp, "123   msync(0x1000, 4096, MS_SYNC) = 0\n", reasonUnexpected},
		{"orphan_resumed", inOp, "123   <... close resumed>) = 0\n", reasonUnexpected},
		{"resumed_wrong_call", inOp + "123   close(7</store/probe.db> <unfinished ...>\n", "123   <... fsync resumed>) = 0\n", reasonUnexpected},
		{"double_unfinished", inOp + "123   close(7</store/probe.db> <unfinished ...>\n", "123   fsync(7</store/probe.db> <unfinished ...>\n123   <... fsync resumed>) = 0\n", reasonUnexpected},
		{"unresumed_eof", inOp, "123   close(7</store/probe.db> <unfinished ...>\n", reasonUnexpected},
		{"unfinished_owner_before_close", inOp, "123  ???( <unfinished ...>\n", reasonUnexpected},
		{"detached_between_ops", freshSetup, "124  ???( <detached ...>\n", reasonUnexpected},
		{"record_after_detached", inOp + "124  ???( <detached ...>\n", "123   fdatasync(7</store/probe.db>) = 0\n", reasonUnexpected},
		{"foreign_tid_sync", inOp, "124   fdatasync(7</store/probe.db>) = 0\n", reasonOwner},
		{"open_outside_op", freshSetup, "123   openat(" + cwd + `, "/store/other.db", O_RDWR|O_CREAT|O_CLOEXEC, 0600) = 8</store/other.db>` + "\n", reasonOutsideOp},
		{"unlink_outside_op", freshSetup, "123   unlinkat(" + cwd + `, "/store/probe.db", 0) = 0` + "\n", reasonOutsideOp},
		{"open_append", inOp, "123   openat(" + cwd + `, "/store/probe.db", O_WRONLY|O_APPEND|O_CLOEXEC) = 8</store/probe.db>` + "\n", reasonUnexpected},
		{"open_trunc", inOp, "123   openat(" + cwd + `, "/store/probe.db", O_RDWR|O_TRUNC|O_CLOEXEC) = 8</store/probe.db>` + "\n", reasonUnexpected},
		{"unlink_failed", inOp, "123   unlinkat(" + cwd + `, "/store/probe.db", 0) = -1 ENOENT (No such file or directory)` + "\n", reasonUnexpected},
		{"ftruncate_failed", inOp, "123   ftruncate(7</store/probe.db>, 0) = -1 EINVAL (Invalid argument)\n", reasonUnexpected},
		{"mkdir_foreign", recoverOp, "123   mkdirat(" + cwd + `, "/elsewhere", 0700) = 0` + "\n", reasonTarget},
		{"unlink_foreign_recover", recoverOp, "123   unlinkat(" + cwd + `, "/tmp/foreign", 0) = 0` + "\n", reasonTarget},
		{"unlink_missing_fresh", inOp, "123   unlinkat(" + cwd + `, "/store/missing.db", 0) = 0` + "\n", reasonTarget},
		{
			"live_sum_overflow", inOp + `123   pwrite64(7</store/probe.db>, ""..., 4096, 0) = 4096` + "\n" +
				"123   openat(" + cwd + `, "/store/other.db", O_RDWR|O_CREAT|O_CLOEXEC, 0600) = 8</store/other.db>` + "\n",
			`123   pwrite64(8</store/other.db>, ""..., 4096, 9223372036854771711) = 4096` + "\n", reasonNumber,
		},
		{"stdout_unclean_write", inOp, `123   write(1</out/../store/probe.db>, ""..., 4096) = 4096` + "\n", reasonUnexpected},
		{"stdout_live_fd", inOp + "123   openat(" + cwd + `, "/tmp/probe-tmp", O_RDWR|O_CREAT|O_EXCL|O_CLOEXEC, 0600) = 1</tmp/probe-tmp>` + "\n", `123   write(1</tmp/probe-tmp>, ""..., 8) = 8` + "\n", reasonUnexpected},
		{"foreign_marker_tid", freshSetup, traceMark("124", cwd, "sample", edgeBegin), reasonOwner},
		{"nested_begin", inOp, traceMark("123", cwd, "nested", edgeBegin), reasonMarker},
		{"mismatched_end", inOp, traceMark("123", cwd, "other", edgeEnd), reasonMarker},
		{"dup_mkdir", inOp, "123   mkdirat(" + cwd + `, "/store", 0700) = 0` + "\n", reasonTarget},
		{"open_excl_live", inOp, "123   openat(" + cwd + `, "/store/probe.db", O_RDWR|O_CREAT|O_EXCL|O_CLOEXEC, 0600) = 8</store/probe.db>` + "\n", reasonTarget},
		{"pwrite64_overflow", inOp, `123   pwrite64(7</store/probe.db>, ""..., 1, 9223372036854775807) = 1` + "\n", reasonNumber},
		{"pwrite64_ret_gt_req", inOp, `123   pwrite64(7</store/probe.db>, ""..., 4, 0) = 8` + "\n", reasonNumber},
		{"eventfd_live_fd", inOp, `124   write(7<{eventfd-count=0}>, ""..., 8) = 8` + "\n", reasonUnexpected},
		{"anon_eventfd_live_fd", inOp, `124   write(7<anon_inode:[eventfd]>, ""..., 8) = 8` + "\n", reasonUnexpected},
		{"other_anon_inode", inOp, `124   write(6<anon_inode:[timerfd]>, ""..., 8) = 8` + "\n", reasonUnexpected},
		{"runtime_open_live_fd", inOp, "123   openat(" + cwd + `, "/dev/urandom", O_RDONLY|O_CLOEXEC) = 7</dev/urandom>` + "\n", reasonDescriptor},
		{"runtime_open_store_arg", inOp, "123   openat(" + cwd + `, "/store/probe.db", O_RDONLY|O_CLOEXEC) = 8</proc/123/cgroup>` + "\n", reasonTarget},
		{"runtime_open_store_ret", inOp, "123   openat(" + cwd + `, "/proc/self/cgroup", O_RDONLY|O_CLOEXEC) = 8</store/probe.db>` + "\n", reasonTarget},
		{"runtime_open_unclean", inOp, "123   openat(" + cwd + `, "/proc/../store/probe.db", O_RDONLY|O_CLOEXEC) = 8</proc/../store/probe.db>` + "\n", reasonTarget},
		{"runtime_fsync", inOp, "123   fsync(3</proc/123/cgroup>) = 0\n", reasonTarget},
		{"runtime_close_live_fd", inOp, "123   close(7</proc/123/cgroup>) = 0\n", reasonTarget},
		{"close_untracked_store", inOp, "123   close(99</store/probe.db>) = 0\n", reasonDescriptor},
		{"foreign_tid_open", inOp, "124   openat(" + cwd + `, "/store/other.db", O_RDWR|O_CREAT|O_CLOEXEC, 0600) = 8</store/other.db>` + "\n", reasonOwner},
		{"foreign_tid_unlink", inOp, "124   unlinkat(" + cwd + `, "/store/probe.db", 0) = 0` + "\n", reasonOwner},
		{"open_unclean_path", inOp, "123   openat(" + cwd + `, "/tmp/../tmp/x", O_RDWR|O_CREAT|O_CLOEXEC, 0600) = 8</tmp/../tmp/x>` + "\n", reasonTarget},
		{"open_bad_dir_fd", inOp, `123   openat(99</store>, "probe.db", O_RDWR|O_CLOEXEC) = 8</store/probe.db>` + "\n", reasonDescriptor},
		{"fsync_nonzero", inOp, "123   fsync(7</store/probe.db>) = 1\n", reasonUnexpected},
		{"pwrite64_bad_off", inOp, `123   pwrite64(7</store/probe.db>, ""..., 1, 99999999999999999999) = 0` + "\n", reasonNumber},
		{"pwrite64_bad_ret", inOp, `123   pwrite64(7</store/probe.db>, ""..., 99999999999999999999, 0) = 99999999999999999999` + "\n", reasonNumber},
		{"marker_bad_mode", freshSetup, "123   faccessat(" + cwd + `, "` + markerRoot + `/sample/begin", R_OK) = -1 ENOTDIR` + "\n", reasonMarker},
		{"marker_bad_result", freshSetup, "123   faccessat(" + cwd + `, "` + markerRoot + `/sample/begin", F_OK) = 0` + "\n", reasonMarker},
		{"dup_live_fd", inOp, "123   openat(" + cwd + `, "/store/other.db", O_RDWR|O_CREAT|O_CLOEXEC, 0600) = 7</store/other.db>` + "\n", reasonDescriptor},
		{"open_creat_no_mode", inOp, "123   openat(" + cwd + `, "/store/other.db", O_RDWR|O_CREAT|O_CLOEXEC) = 8</store/other.db>` + "\n", reasonUnexpected},
		{"open_dir_creat", inOp, "123   openat(" + cwd + `, "/store", O_RDONLY|O_CREAT|O_CLOEXEC, 0600) = 8</store>` + "\n", reasonUnexpected},
		{"open_nested", inOp, "123   openat(" + cwd + `, "/store/sub/probe.db", O_RDWR|O_CREAT|O_CLOEXEC, 0600) = 8</store/sub/probe.db>` + "\n", reasonTarget},
		{"open_missing_fresh", inOp, "123   openat(" + cwd + `, "/store/missing.db", O_RDWR|O_CLOEXEC) = 8</store/missing.db>` + "\n", reasonTarget},
		{"open_foreign_recover", recoverOp, "123   openat(" + cwd + `, "/tmp/foreign", O_RDONLY|O_CLOEXEC) = 8</tmp/foreign>` + "\n", reasonTarget},
		{"unlink_dir", inOp, "123   unlinkat(" + cwd + `, "/store", 0) = 0` + "\n", reasonTarget},
		{"resize_dir", inOp, "123   ftruncate(4</store>, 10) = 0\n", reasonTarget},
		{"failed_store_open", "", `123   open("/store/probe.db", O_RDONLY) = -1 ENOENT (No such file or directory)` + "\n" + preexisting, reasonUnexpected},
		{"failed_runtime_write", "", `123   open("/proc/self/cgroup", O_RDWR) = -1 EACCES (Permission denied)` + "\n" + preexisting, reasonUnexpected},
		{"failed_runtime_create", "", `123   open("/sys/fs/cgroup/cpu.max", O_RDONLY|O_CREAT, 0600) = -1 EROFS (Read-only file system)` + "\n" + preexisting, reasonUnexpected},
		{"failed_runtime_truncate", "", `123   open("/sys/fs/cgroup/cpu.max", O_RDONLY|O_TRUNC) = -1 EROFS (Read-only file system)` + "\n" + preexisting, reasonUnexpected},
		{"failed_runtime_unclean", "", `123   open("/proc/../store/probe.db", O_RDONLY) = -1 ENOENT (No such file or directory)` + "\n" + preexisting, reasonUnexpected},
		{"failed_runtime_between_ops", freshSetup, `123   open("/proc/self/cgroup", O_RDONLY) = -1 EACCES (Permission denied)` + "\n", reasonUnexpected},
	} {
		t.Run("reject_"+tc.name, func(t *testing.T) {
			var out, diag bytes.Buffer
			status := command([]string{"summarize", "/store"}, strings.NewReader(tc.prefix+tc.bad), &out, &diag)
			wantDiag := "probe: unknown: " + tc.reason
			if tc.name != "missing_begin" {
				wantDiag = fmt.Sprintf("probe: line %d: unknown: %s", strings.Count(tc.prefix, "\n")+1, tc.reason)
			}
			if status != 1 || out.Len() != 0 || !strings.Contains(diag.String(), wantDiag) {
				t.Fatalf("status=%d out=%q diag=%q, want 1 with %q and empty stdout", status, out.String(), diag.String(), wantDiag)
			}
		})
	}

	t.Run("io_errors", func(t *testing.T) {
		var out, diag bytes.Buffer
		in := io.MultiReader(strings.NewReader(freshSetup), iotest.ErrReader(errors.New("read failed")))
		if status := command([]string{"summarize", "/store"}, in, &out, &diag); status != 1 || out.Len() != 0 || !strings.Contains(diag.String(), "read failed") {
			t.Fatalf("read error: status=%d out=%q diag=%q", status, out.String(), diag.String())
		}
		diag.Reset()
		if status := command([]string{"summarize", "/store"}, strings.NewReader(freshSetup), failWriter{err: errors.New("write failed")}, &diag); status != 1 || !strings.Contains(diag.String(), "write failed") {
			t.Fatalf("write error: status=%d diag=%q", status, diag.String())
		}
	})
}

func TestLinuxRunner(t *testing.T) {
	if _, err := exec.LookPath("strace"); runtime.GOOS != "linux" || os.Geteuid() == 0 || err != nil {
		t.Skipf("linux.sh requires non-root Linux with strace (goos=%s euid=%d strace=%v)", runtime.GOOS, os.Geteuid(), err)
	}
	parent, outDir := t.TempDir(), t.TempDir()
	var stdout, stderr bytes.Buffer
	cmd := exec.CommandContext(t.Context(), "sh", "linux.sh", parent, outDir)
	cmd.Stdout, cmd.Stderr = &stdout, &stderr
	if err := cmd.Run(); err != nil || stdout.String() != linuxWantStatus {
		t.Fatalf("linux.sh err=%v status=%q want=%q\nstderr:\n%s", err, stdout.String(), linuxWantStatus, stderr.String())
	}
	entries, err := os.ReadDir(outDir)
	must(t, err)
	for _, e := range entries {
		if info, err := e.Info(); err != nil || !info.Mode().IsRegular() || info.Size() == 0 {
			t.Fatalf("output %s invalid: info=%v err=%v", e.Name(), info, err)
		}
	}
	roots, err := os.ReadDir(parent)
	must(t, err)
	storeDirs, err := os.ReadDir(filepath.Join(parent, roots[0].Name()))
	must(t, err)
	gotStores := make([]string, len(storeDirs))
	for i, d := range storeDirs {
		gotStores[i] = d.Name()
	}
	if len(entries) != 26 || len(roots) != 1 || !slices.Equal(gotStores, linuxWantStores) {
		t.Fatalf("entries=%d roots=%d stores=%q, want 26, 1, %q", len(entries), len(roots), gotStores, linuxWantStores)
	}
	readOut := func(name string) string {
		data, err := os.ReadFile(filepath.Join(outDir, name))
		must(t, err)
		return string(data)
	}
	for _, journal := range []string{"DELETE", "WAL"} {
		for _, suffix := range []string{"-commit.run", "-untraced.run"} {
			if body := readOut(journal + suffix); !strings.Contains(body, "rows=85 point=verify\n") || !strings.Contains(body, "latency_ns count=20 ") {
				t.Fatalf("%s%s missing verify or latency_ns count=20", journal, suffix)
			}
		}
		if !strings.Contains(readOut(journal+"-interrupt.run"), "pending=64\n") || !strings.Contains(readOut(journal+"-recover.run"), "rows=2 point=verify\n") {
			t.Fatalf("%s interrupt/recover .run missing expected lines", journal)
		}
		privacyMax := map[string]int64{}
		for line := range strings.SplitSeq(readOut(journal+"-privacy.run"), "\n") {
			var point, name, fmode string
			var size, sent int64
			if n, _ := fmt.Sscanf(line, "file point=%s path=%s mode=%s bytes=%d sentinel=%d", &point, &name, &fmode, &size, &sent); n == 5 && size > privacyMax[name] {
				privacyMax[name] = size
			}
		}
		for _, sc := range linuxScenarios {
			checkLinuxSummary(t, journal, sc.name, sc.tx, sc.ops, readOut(journal+"-"+sc.name+".summary"), privacyMax)
		}
	}
	out, err := exec.CommandContext(t.Context(), "sh", "linux.sh", parent, outDir).CombinedOutput()
	if exit, ok := errors.AsType[*exec.ExitError](err); !ok || exit.ExitCode() != 2 || !strings.Contains(string(out), "empty output directory") {
		t.Fatalf("second run: err=%v output=%q, want exit 2", err, out)
	}
}

func checkLinuxSummary(t *testing.T, journal, scenario string, wantTx int, wantOps []string, body string, privacyMax map[string]int64) {
	t.Helper()
	lines := strings.Split(strings.TrimSuffix(body, "\n"), "\n")
	var gotTx, gotFDs int
	var peakStr string
	if _, err := fmt.Sscanf(lines[0], "event_transactions=%d peak_bytes=%s peak_descriptors=%d", &gotTx, &peakStr, &gotFDs); err != nil || gotTx != wantTx || gotFDs <= 0 {
		t.Fatalf("%s-%s header = %q (err=%v)", journal, scenario, lines[0], err)
	}
	totalPeak, pErr := strconv.ParseInt(peakStr, 10, 64)
	if (scenario == "recover" && peakStr != "unknown") || (scenario != "recover" && (pErr != nil || totalPeak <= 0)) {
		t.Fatalf("%s-%s peak_bytes = %q", journal, scenario, peakStr)
	}
	type fileRow struct {
		oCreat, unlinks int
		modes           string
		peak            int64
	}
	files := map[string]fileRow{}
	var gotOps []string
	var hasSidecarSync bool
	for _, line := range lines[1:] {
		if strings.HasPrefix(line, "file=") {
			var abs, scope, modes, fPeak string
			var opens, oCreat, unlinks int
			_, err := fmt.Sscanf(line, "file=%s scope=%s opens=%d o_creat=%d unlinks=%d requested_modes=%s peak_bytes=%s", &abs, &scope, &opens, &oCreat, &unlinks, &modes, &fPeak)
			must(t, err)
			peak, _ := strconv.ParseInt(fPeak, 10, 64)
			files[filepath.Base(abs)] = fileRow{oCreat, unlinks, modes, peak}
		} else if strings.HasPrefix(line, "sync op=single ") && (strings.HasSuffix(line, "-wal") || strings.HasSuffix(line, "-journal")) {
			hasSidecarSync = true
		} else if opField, ok := strings.CutPrefix(line, "op="); ok {
			op, _, _ := strings.Cut(opField, " ")
			gotOps = append(gotOps, op)
		}
	}
	if !slices.Equal(gotOps, wantOps) || (scenario == "interrupt" && !strings.HasSuffix(lines[len(lines)-1], " interrupted")) {
		t.Fatalf("%s-%s ops = %q, want %q (last=%q)", journal, scenario, gotOps, wantOps, lines[len(lines)-1])
	}
	if scenario == "commit" {
		if db := files[databaseName]; db.peak < 4194304 || !strings.Contains(db.modes, "0600:") || !hasSidecarSync {
			t.Errorf("%s-commit probe.db=%+v sidecarSync=%v", journal, db, hasSidecarSync)
		}
		if journal == "WAL" {
			if wal := files[databaseName+"-wal"]; wal.peak < 4194304 || !strings.Contains(wal.modes, "0600:") || totalPeak < 8388608 {
				t.Errorf("WAL-commit wal=%+v total=%d", wal, totalPeak)
			}
		} else if j := files[databaseName+"-journal"]; j.peak <= 0 || j.oCreat != j.unlinks || j.oCreat < 22 || !strings.Contains(j.modes, "0600:") {
			t.Errorf("DELETE-commit journal=%+v", j)
		}
	}
	if scenario == "privacy" {
		for name, runMax := range privacyMax {
			if row, ok := files[name]; !ok || row.peak < runMax {
				t.Errorf("%s-privacy %s row=%+v, want peak>=%d", journal, name, row, runMax)
			}
		}
	}
}
