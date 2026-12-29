# SQLite journal probe

Compare Linux ordinary commits, file and directory syncs, transient file lifetimes, peak bytes and descriptors, crash recovery, linked-file residue, and untraced commit latency for `DELETE`/`EXTRA` and `WAL`/`FULL`.
Run one writer on private, disposable, resolved store paths. Do not change store paths during capture.

```text
probe commit <DELETE|WAL> <N> <absolute-store>
probe <interrupt|recover|privacy> <DELETE|WAL> <absolute-store>
probe summarize <absolute-store> < <strace output>
sh linux.sh <store-parent> <out-dir>
```

`DELETE` sets `synchronous=EXTRA` (`3`). `WAL` sets `synchronous=FULL` (`2`).
`N` is a decimal integer from `1` through `4096` for extra 200-byte single commits after one 200-byte single commit and one 64 × 65,536-byte batch commit. `linux.sh` runs `N=20`.
The probe returns 0 on success, 2 for usage and path errors, and 1 for runtime, trace or output errors. The interrupt case ends with SIGKILL (shell status 137). The Linux runner expects that status. Its explicit guard and evidence checks exit 2. Other failed shell commands can return their own status.
Four store lifetimes apply per journal: `commit`, shared `interrupt`/`recover`, `privacy`, and separate `untraced`.

## Run on Linux

Start at the repository root. Use a disposable volume and an empty output directory.
The script builds the probe and runs as a non-root user.

```sh
set -eu
p=cli/scripts/sqlite-probe
image=$(awk 'toupper($1)=="FROM"{i=2;while(i<=NF&&$i~/^--/)i++; if($i~/^golang:[^@]+@sha256:/&&!s[$i]++){n++;p=$i}} END{if(n!=1)exit 1;print p}' cli/Dockerfile)
out=.handoffs/ACT-299/$(date -u +%Y%m%dT%H%M%SZ)
mkdir -p "${out%/*}"
mkdir "$out"
volume=$(docker volume create)
rc=0
docker run --rm -v "$volume":/store -v "$PWD/$p":/probe:ro -v "$PWD/$out":/out \
  -e GOCACHE=/tmp/go-build -e GOMODCACHE=/tmp/gomod "$image" sh -ec '
    apk add --no-cache strace >/dev/null
    chown nobody:nobody /store /out
    chmod 0700 /store
    su -s /bin/sh nobody -c "sh /probe/linux.sh /store /out"
  ' || rc=$?
printf 'exit=%s\n' "$rc"
docker volume rm "$volume" && [ "$rc" -eq 0 ]
```

Run sqlc only when the SQL changes. Use the same `image` and `p`.

```sh
docker run --rm -v "$PWD/$p":/probe -w /probe "$image" sh -ec '
  CGO_ENABLED=0 GOBIN=/tmp/bin go install github.com/sqlc-dev/sqlc/cmd/sqlc@v1.31.1
  /tmp/bin/sqlc generate
'
```

## Read the evidence

- `linux.sh` prints ten status lines (`DELETE` then `WAL`, each with `commit`, `interrupt`, `recover`, `privacy`, `untraced`) and writes 26 files: eight `<J>-<S>.{run,trace,summary}` triples plus two `<J>-untraced.run` files.
- Operations appear in order: `commit` (`setup`, `single`, `batch`, `commit-1` … `commit-20`, `verify`, `close`), `interrupt` (`setup`, `single-1`, `single-2`, `verify`, `pending-batch`), `recover` (`setup`, `verify`, `close`), and `privacy` (`setup`, `populate`, `baseline`, `restrict`, `after-restrict`, `rewrite`, `after-rewrite`, `checkpoint`, `after-checkpoint`, `close`).
- Each `.run` starts with `effective.journal_mode`, `effective.synchronous`, and `effective.secure_delete`. Successful event transactions emit `op=NAME event_transactions=1` (with ` ns=D` in `commit`). `commit` emits `latency_ns count=N min=D p50=D p95=D max=D` for the `N` loop singles only (lower median and nearest-rank p95); never infer latency from traced output. `interrupt` prints `pending=64` before `SIGKILL`. `recover` prints pre-open `file point=before-open path=NAME mode=OOOO bytes=D` observations after the headers. `privacy` prints four `rows=64 point=POINT` samples with `file point=POINT path=NAME mode=OOOO bytes=D sentinel=D` rows; `checkpoint` is a marked no-op for `DELETE`.
- Each `.summary` starts with `event_transactions=T peak_bytes=B peak_descriptors=D`, then lexical non-directory `file=ABS scope=inside|outside opens=D o_creat=D unlinks=D requested_modes=M peak_bytes=B` rows, then `sync op=NAME call=CALL target=TARGET` detail rows immediately before their `op=NAME event_transactions=0|1 file_syncs=D dir_syncs=D` row (with ` interrupted` on a final open span).
- Join evidence by run directory, journal, scenario, and operation name. Sum `op=` rows once; do not add `sync` detail rows to operation totals. Reuse the single `commit` trace for both single and batch commits, pair `interrupt` with `recover`, then read `privacy` and the separate `untraced` run.
- `faccessat` (or `access` on x86_64) calls to `/dev/null/sqlite-probe-marker/NAME/EDGE` (`begin`, `end`, `commit`, returning `ENOTDIR`) bound each operation on one marker thread. Only `commit` increments `event_transactions`.
- `file_syncs` counts successful `fsync` and `fdatasync` calls on direct store children and tracked outside named temp files. `dir_syncs` counts successful calls on the store directory itself. Before the first operation, the strict reader ignores a failed `open` or `openat` call on `/dev/urandom` or on a clean path under `/proc/` or `/sys/`. The call must use `O_RDONLY`, optionally with `O_CLOEXEC`. The Go runtime makes these calls at startup and continues when they fail. The strict reader joins `<unfinished ...>` and matching `<... NAME resumed>` records per TID, and rejects `msync`, `sync_file_range`, `syncfs`, `sync`, `O_TMPFILE`, and any other failed, unresumed, or unmatched record with `probe: line L: unknown: REASON` (status `1`, no summary), except `???( <detached ...>`, `???( <unfinished ...>`, `???() = ?` or `<... ??? resumed>) = ?` records after final `close`, or from a sibling thread in an open operation. A SIGKILL causes those records. After such a record in an open operation, only more of them are accepted. Record `unknown` for a candidate whose summary stopped.
- An open final span alone does not prove a crash or trace completeness. `linux.sh` checks exit status, `pending=64` for `interrupt`, the summary header transaction count and format, and the final `op=` row before publishing `.summary`.
- Compare candidate peaks against the capture-contract reference budgets (`83,886,080` bytes and `32` descriptors in `cli/docs/capture-contract.md`). These are reference budgets, not pass criteria, and `unknown` is not below a limit.
- `O_CREAT` counts successful creating opens even when a link already exists; it is not a new-file count. Requested open modes are not proof of effective modes on vanished files; `.run` reports observed stat modes. Preexisting files (such as recovery) leave logical byte peaks `unknown`; a missing file row is not zero. Byte peaks track logical length, not allocated blocks. `peak_descriptors` is a tracked lower bound: `fcntl(F_DUPFD)`, `copy_file_range`, `sendfile`, and `splice` are not traced, and `dup` is rejected rather than accounted.

## Historical Linux comparison (2026-12-03)

The table below comes from one run on 2026-12-03 with an earlier commit workload (one event, a 64 × 64 KiB batch, and 20 more single-event commits) and an untraced latency run.
The raw output is not in the repository, and these numbers are not expectations for new runs.
`J`, `S`, and `W` mean the `probe.db-journal`, `probe.db-shm`, and `probe.db-wal` files. File counts use
`O_CREAT` opens and successful unlinks, in that order. An `O_CREAT` open can reuse a file.
Mode values come from traced open arguments or file snapshots.
Sentinel counts list `probe.db`, `S`, `W` in that order. A dash means no linked file.

| Measure                                                          | DELETE/EXTRA                        | WAL/FULL                              |
| ---------------------------------------------------------------- | ----------------------------------- | ------------------------------------- |
| Commit: event transactions / rows                                | 22 / 85                             | 22 / 85                               |
| Commit: file syncs (all / single / batch)                        | 71 / 3 / 5                          | 32 / 1 / 3                            |
| Commit: directory syncs (all / single / batch)                   | 46 / 2 / 2                          | 2 / 0 / 0                             |
| Commit: other sync calls                                         | 0                                   | 0                                     |
| Commit: transient files inside / outside                         | J 23/23 / none                      | J, S, W each 1/1 / none               |
| Commit: file modes                                               | `0600`                              | `0600`                                |
| Commit: peak bytes / descriptors                                 | 4252176 / 3                         | 8552816 / 4                           |
| Interrupt: event transactions                                    | 2                                   | 2                                     |
| Interrupt: file syncs (all / pending batch)                      | 11 / 2                              | 7 / 0                                 |
| Interrupt: directory syncs (all / pending batch)                 | 7 / 1                               | 2 / 0                                 |
| Interrupt: other sync calls                                      | 0                                   | 0                                     |
| Interrupt: transient files inside / outside                      | J 4/3 / none                        | J 1/1; S, W each 1/0 / none           |
| Interrupt: file modes                                            | `0600`                              | `0600`                                |
| Interrupt: peak bytes / descriptors                              | 2483712 / 3                         | 2529496 / 4                           |
| Recover: event transactions                                      | 0                                   | 0                                     |
| Recover: file syncs (setup / verify / close)                     | 2 / 0 / 0                           | 0 / 0 / 2                             |
| Recover: directory syncs (setup / verify / close)                | 0 / 0 / 0                           | 0 / 0 / 1                             |
| Recover: other sync calls                                        | 0                                   | 0                                     |
| Recover: transient files inside / outside                        | J 0/1 / none                        | S, W each 1/1 (already linked) / none |
| Recover: file modes                                              | `0600`                              | `0600`                                |
| Recover: peak bytes / descriptors                                | unknown / 3                         | unknown / 5                           |
| Recover: outcome                                                 | 2 rows; J gone before close         | 2 rows; S and W gone after close      |
| Privacy: event transactions / rows at each step                  | 2 / 64                              | 2 / 64                                |
| Privacy: file syncs (all / restrict / rewrite / checkpoint)      | 14 / 3 / 3 / 0                      | 13 / 2 / 1 / 2                        |
| Privacy: directory syncs (all / restrict / rewrite / checkpoint) | 8 / 2 / 2 / 0                       | 2 / 0 / 0 / 0                         |
| Privacy: other sync calls                                        | 0                                   | 0                                     |
| Privacy: transient files inside / outside                        | J 4/4 / none                        | J, S, W each 1/1 / none               |
| Privacy: file modes                                              | `0600`                              | `0600`                                |
| Privacy: peak bytes / descriptors                                | 4280920 / 3                         | 8536384 / 5                           |
| Privacy: sentinels at baseline                                   | 72 / — / —                          | 72 / 0 / 72                           |
| Privacy: sentinels after restriction                             | 72 / — / —                          | 72 / 0 / 136                          |
| Privacy: sentinels after rewrite                                 | 0 / — / —                           | 72 / 0 / 136                          |
| Privacy: sentinels after checkpoint step                         | 0 / — / —                           | 0 / 0 / 0                             |
| Untraced commit: min / p50 / p95 / max (ns)                      | 689916 / 763750 / 1585209 / 2228083 | 78291 / 106042 / 308209 / 396125      |

## Limits

This probe does not prove resource bounds or select a production policy.
Docker Desktop uses a Linux VM, not native hardware. A process kill is not power loss.
The historical latency row is one sample per candidate; an earlier run gave a DELETE p50 about 4.6 times higher.
In that historical run, preexisting files made recovery byte peaks unknown, Linux reported `effective.fullfsync=0` for both candidates, and TRUNCATE and PERSIST journal modes were not measured.
The privacy scan checks linked regular files only; it excludes freed blocks and unnamed `O_TMPFILE` copies.
The summarizer cannot detect missing complete records or syscalls outside the `strace` filter. Linux pragma output does not prove macOS behavior.

## Native Mac trace (prepared, not run)

Run from `cli/scripts/sqlite-probe` on an isolated native `arm64` Mac.
Prerequisites: Go matching `go.mod`, Xcode command line tools, macOS SDK, `xcrun`, `csrutil`, authorized administrator access, DTrace syscall probes, and `fds[].fi_pathname` support.
The traced command may run as root; use a trusted local build and a fresh resolved path without spaces. Do not change SIP or request credentials. If any prerequisite fails, stop and report `unknown`.

```sh
set -eu
sw_vers
test "$(uname -m)" = arm64
csrutil status
go version
sdk=$(xcrun --sdk macosx --show-sdk-path)
grep -E '^#define[[:space:]]+F_FULLFSYNC[[:space:]]+51([[:space:]]|$)' "$sdk/usr/include/sys/fcntl.h"
sudo dtrace -l -n 'syscall::fsync*:entry' -n 'syscall::fcntl*:entry' -n syscall::access:entry -n syscall::faccessat:entry
work=$(mktemp -d /private/tmp/sqlite-probe.XXXXXXXX)
printf 'work=%s\n' "$work"
CGO_ENABLED=0 GOWORK=off go build -buildvcs=false -o "$work/probe" .
for j in DELETE WAL; do
  sudo dtrace -q -o "$work/$j.trace" -n '
syscall::fsync*:entry /pid == $target/ {
    printf("ts=%llu thread=%d call=%s cmd=fsync fd=%d path=%s\n", timestamp, tid, probefunc, (int)arg0, fds[arg0].fi_pathname);
}
syscall::fcntl*:entry /pid == $target && arg1 == 51/ {
    printf("ts=%llu thread=%d call=%s cmd=F_FULLFSYNC fd=%d path=%s\n", timestamp, tid, probefunc, (int)arg0, fds[arg0].fi_pathname);
}
syscall::access:entry /pid == $target/ {
    printf("ts=%llu thread=%d call=access marker=%s\n", timestamp, tid, copyinstr(arg0));
}
syscall::faccessat:entry /pid == $target/ {
    printf("ts=%llu thread=%d call=faccessat marker=%s\n", timestamp, tid, copyinstr(arg1));
}
' -c "$work/probe commit $j 20 $work/$j" >"$work/$j.run"
done
```

Fields: `ts` (timestamp), `thread` (TID), `call` (syscall probe name), `cmd` (`fsync` or `F_FULLFSYNC`), `fd`, `path`, and `marker`.
Order lines by `ts` on the marker thread and match `access` or `faccessat` markers to `begin` and `commit` or `end`.
An `fcntl` family entry with `cmd=F_FULLFSYNC` is a full-flush request; an `fsync` family entry with `cmd=fsync` is an ordinary sync request. Entry probes do not prove syscall success.
Missing probes, paths, markers, DTrace errors, or drops make attribution `unknown`. No probe option enables `fullfsync`. Do not run the Linux `summarize` reader on DTrace output.
