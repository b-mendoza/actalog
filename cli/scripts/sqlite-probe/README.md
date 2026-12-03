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

## Limits

Docker Desktop uses a Linux VM, not native hardware. A process kill is not power loss.
Preexisting files make the recovery byte peaks unknown. TRUNCATE and PERSIST journal modes
were not measured. Their behavior is unknown.

The privacy probe commits a logical restriction, then rewrites with `VACUUM`.
The scan excludes freed blocks and unnamed `O_TMPFILE` copies.
