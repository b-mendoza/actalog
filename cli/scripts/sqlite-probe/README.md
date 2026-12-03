# SQLite journal probe

Compare DELETE/EXTRA and WAL/FULL with one writer on bounded test files.
The commit run writes one event, a batch of 64 items at 64 KiB each (4 MiB),
and 20 more single-event commits. The capture profile budgets 80 MiB and 32 descriptors.
This probe does not prove those bounds or select a production policy.

## Run on Linux

Start at the repository root. Use a disposable volume and an empty output directory.
The script builds the probe and runs as a non-root user. It checks exit codes and
row counts, not sync counts. The untraced run uses a separate store for latency.
`probe run` exits 2 if `-dir` contains a symbolic link.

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

- Count `event_transactions=1` lines in `.run`. Schema work and `VACUUM` do not count.
- Read `.summary` by operation. Multiply a per-operation count by `count` for grouped commits.
- `file_syncs` and `dir_syncs` count successful `fsync` or `fdatasync` calls by target type.
  `unknown_syncs` has no known target type. `syscall(path)=N` counts successes only.
  Failures use `syscall(path) failed=ERRNO=M`.
- `peak.bytes` tracks logical file lengths. A successful sizing call with no resolved path makes it unknown.
  `peak.descriptors` counts tracked descriptors. `unknown reason=` is not a pass.
- `interrupted` marks an operation with no end marker. `interrupt` leaves the store
  after `SIGKILL` (exit 137). Run `recover` on that store. The first pragma read in
  `setup` triggers hot-journal or WAL recovery. `verify` counts the surviving rows.

## Linux comparison

The table comes from one run on 2026-12-03. The raw output is not in the repository. `J`, `S`, and `W` mean the
`probe.db-journal`, `probe.db-shm`, and `probe.db-wal` files. File counts use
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

Docker Desktop uses a Linux VM, not native hardware. A process kill is not power loss.
Latency is one sample per candidate. An earlier run gave a DELETE p50 about 4.6 times higher.
Preexisting files make the recovery byte peaks unknown. Linux reports
`effective.fullfsync=0` for both candidates. TRUNCATE and PERSIST journal modes
were not measured. Their behavior is unknown.

The privacy probe commits a logical restriction, then rewrites with `VACUUM`.
WAL still had sentinel bytes in linked files until the truncate checkpoint.
The scan excludes freed blocks and unnamed `O_TMPFILE` copies. This run saw no `O_TMPFILE` open.

## Native Mac trace (NOT RUN)

Use a native arm64 Mac with the Go toolchain, macOS SDK, and root access.
Check `csrutil status` for DTrace access. The local SDK had `#define F_FULLFSYNC 51` on line 260.
Run from the probe module. Use a disposable store whose path has no spaces.

```sh
sw_vers
csrutil status
sdk=$(xcrun --show-sdk-path)
grep -n '^#define[[:space:]]*F_FULLFSYNC[[:space:]]' "$sdk/usr/include/sys/fcntl.h"
sudo dtrace -l -n syscall::fsync:entry -n syscall::fcntl:entry -n syscall::access:entry -n syscall::faccessat:entry
work=$(mktemp -d /tmp/sqlite-probe.XXXXXXXX)
GOOS=darwin GOARCH=arm64 CGO_ENABLED=0 GOWORK=off go build -buildvcs=false -o "$work/probe" .
for pair in DELETE:EXTRA WAL:FULL; do
  j=${pair%:*}; s=${pair#*:}
  sudo dtrace -q -o "$work/$j.trace" -n '
syscall::fsync:entry /pid == $target/ {
    printf("thread=%d call=fsync cmd=fsync fd=%d path=%s\n", tid, (int)arg0, fds[arg0].fi_pathname);
}
syscall::fcntl:entry /pid == $target && arg1 == 51/ {
    printf("thread=%d call=fcntl cmd=F_FULLFSYNC fd=%d path=%s\n", tid, (int)arg0, fds[arg0].fi_pathname);
}
syscall::access:entry /pid == $target/ {
    printf("thread=%d call=access marker=%s\n", tid, copyinstr(arg0));
}
syscall::faccessat:entry /pid == $target/ {
    printf("thread=%d call=faccessat marker=%s\n", tid, copyinstr(arg1));
}
' -c "$work/probe run -scenario commit -dir $work/$j -journal $j -sync $s -commits 20" > "$work/$j.run"
done
```

Match `/dev/null/sqlite-probe-marker/<operation>/<edge>` by thread. Either `access` or `faccessat` can mark it.
A `fcntl` entry with `cmd=F_FULLFSYNC` shows a full-flush request. An `fsync` entry shows an ordinary sync request.
Entry probes do not show success. Missing probes or markers make attribution unknown.
The probe has no flag to enable fullfsync. This trace checks the current configuration only.
`sudo -n` needs a password on this host. The script was not run or syntax-checked.
