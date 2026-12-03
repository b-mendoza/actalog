# Linux SQLite commit probe

Compare DELETE/EXTRA and WAL/FULL on a real file with one writer. In the ordinary cases, batching eight events did not change the sync count: DELETE used five syncs per transaction and WAL used one. The WAL checkpoint changed that result. This experiment does not select a production policy.

## How to read the results

Read the commit rows, not just the run status. **meets** means the observation met the criterion. A commit that needed extra syncs is a **miss**. An observed violation is a **failure**. A missing, ambiguous, or unsupported observation is **unknown, not passing**. An observed failure takes precedence. A sampled maximum is not an established bound.

## Commands

Start at the repository root. Select the unique digest-pinned Go image from the build manifest.

```sh
p=cli/scripts/sqlite-probe
image=$(awk '
  toupper($1) == "FROM" {
    i = 2; while (i <= NF && $i ~ /^--/) i++
    if ($i ~ /^golang:[^@]+@sha256:[[:xdigit:]]{64}$/ && !seen[$i]++) { n++; pin = $i }
  }
  END { if (n != 1) exit 1; print pin }
' cli/Dockerfile) || exit 1
printf 'image=%s\n' "$image"
```

Generate the typed methods only when the SQL changes. Do not regenerate them to repeat the measurement.

```sh
docker run --rm -v "$PWD/$p":/probe -w /probe -e GOCACHE=/tmp/go-build "$image" \
  sh -ec 'CGO_ENABLED=0 GOBIN=/tmp/bin go install github.com/sqlc-dev/sqlc/cmd/sqlc@v1.31.1; /tmp/bin/sqlc version; /tmp/bin/sqlc generate'
```

Record the source identity before the run. The digest includes the repository-relative names but does not cover symbolic links. The `find` command with `-type l` must print nothing. `linux.sh` stops if it finds a symbolic link.

```sh
git rev-parse HEAD
git status --short cli/scripts/sqlite-probe
find cli/scripts/sqlite-probe -type l
find cli/scripts/sqlite-probe -type f ! -path cli/scripts/sqlite-probe/README.md -exec shasum -a 256 {} + | LC_ALL=C sort | shasum -a 256
```

Give the non-root container user write access to the dedicated output directory. Do not change source permissions. Use a new named volume and trusted parent directories. The wrapper requires a new run directory. It builds the probe before tracing: `(cd "$probe_dir" && CGO_ENABLED=0 GOWORK=off go build -buildvcs=false -o "$work/probe" .)`.

```sh
mkdir -p .handoffs/ACT-299 || exit 1
volume=$(docker volume create) || exit 1
[ -n "$volume" ] || exit 1
run_exit=0
docker run --rm \
  -v "$volume":/probe-store -v "$PWD":/src:ro \
  -v "$PWD/.handoffs/ACT-299":/src/.handoffs/ACT-299 -w /src \
  -e GOCACHE=/tmp/go-build "$image" sh -ec 'apk add --no-cache strace && chown nobody:nobody /probe-store && chmod 0700 /probe-store && su -s /bin/sh nobody -c "sh cli/scripts/sqlite-probe/linux.sh commits"' || run_exit=$?
printf 'exit=%s\n' "$run_exit"
docker volume rm "$volume" || exit 1
[ "$run_exit" -eq 0 ] || exit "$run_exit"
```

The script checks two things per case: `markers.commit_pairs` and `transactions.completed` must both equal the planned count; `rows.stored` must equal `events.committed`. A nonzero probe or reader status also stops the run from passing. These are not sync-target checks. The clean run exited 0 with twelve `PASS` checks. In scratch break run `20261202T073828Z`, each check failed independently. A nonzero tool status failed the run even with complete output and both checks at `PASS` (exit 1). See `checks/49-eighth-set-runs.txt` under `.handoffs/ACT-299/task-1/`.

Break checks B7 and B8 stopped the script before the first case. In B7, `df` returned exit 7 after it printed its output. The script produced no case output. In B8, a symbolic link in the source caused exit 2 and no run directory. See `checks/37-third-set-runs.txt`. Those checks used source digest `f8d866526a7ade3dcc526c8f22d4ee70cdd83b8792d293d3b73f334b71f6cd6d` and `linux.sh` with SHA-256 `78669d053cff59a82ac3f7e1429961f16b29b7bf9b9aed03bcadc085403b3ed2`. The current `linux.sh` has SHA-256 `2c0ee77eeda6f1db25ee52a3d2f474482ff8450fe8127c18f766ac9d7c5e0cf2`. The Linux run set did not repeat B7 or B8 after the change to `linux.sh`.

Replay one trace without a database or a directory argument. Check its output against the retained summary.

```sh
d=.handoffs/ACT-299/task-1/20261202T073904Z
work=$(mktemp -d) || exit 1
go -C "$p" build -o "$work/probe" . || exit 1
"$work/probe" summarize < "$d/wal-full-single.strace" > "$work/replay" && diff "$d/wal-full-single.summary.txt" "$work/replay"
```

Check the nested module separately in the pinned image as a non-root user. One subtest runs only on Linux. Two tests run only on macOS. No one command runs all the tests. Run the lint and analyzer commands on the host.

```sh
docker run --rm -v "$PWD":/src:ro -w /src/cli/scripts/sqlite-probe \
  -e GOCACHE=/tmp/go-build -e GOFLAGS=-buildvcs=false "$image" \
  su -s /bin/sh nobody -c 'set -ex; id; go version; go mod download; go mod verify; go mod tidy -diff; go build -o /tmp/probe .; go vet ./...; test -z "$(gofmt -l .)"; go test -count=1 -v ./...; go list -m modernc.org/sqlite'
lint_bin=$(go -C cli tool -n golangci-lint)
tools=$(mktemp -d) || exit 1
go -C cli build -o "$tools/analyzers" ./lint/cmd/analyzers
(cd "$p" && "$lint_bin" run --config ../../.golangci.yml ./...)
(cd "$p" && "$lint_bin" fmt --config ../../.golangci.yml --diff ./...)
(cd "$p" && "$tools/analyzers" .)
(cd "$p" && "$tools/analyzers" ./db) # Generated-code findings; see below.
```

## Tested source identity

Run `20261202T073904Z` used HEAD `0a08c13188122c9eca3c5c9d0482232fe438d9ec`. Scoped status: `?? cli/scripts/sqlite-probe/`. No commit held the probe files at run time. The host digest was `d144c3f0f4c862b143472f203e6c76cdc937922e57af49a422d5c48438989beb`. It matches `source_sha256` in `environment.txt`, the digest of `source.sha256`. Commit `d639a5b508541b6eb393c03f86a1e15c8d77964b` on the branch of pull request 328 holds the same probe files. The digest command above gives the recorded digest for that commit.

Later changes add `ListEventBodies` to `queries.sql` and add its generated method. They move the dependency-list decision from `driverVersion` to `driverVersionIn`. They make the reader release the descriptor of a failed `close`. They also add tests. The recorded digest, traces, test counts, and mutation record describe the source before these changes.

Each ID below cites one trace in `$d`. An ID alone cites the complete marker span. A pair name cites its `/begin` and `/end` lines, inclusive. Read the `.report.txt` of the same stem for settings, samples and completed transactions. Read its `.summary.txt` for replay results. `sha256.txt` covers all six traces and both sets of companion files.

| ID  | Trace file                    | setup/begin to close/end | Trace SHA-256                                                    |
| --- | ----------------------------- | ------------------------ | ---------------------------------------------------------------- |
| DS  | delete-extra-single.strace    | 10-64                    | 636e1ef3db928ca5d7aeebfaa9b6248cf4a7190a68accde5e3b6b84d15fa52bd |
| DB  | delete-extra-batch.strace     | 10-64                    | dc4c8d323521b23bf724b8e7aa5a027fbf476d048cabc9439023f8fe106f70a3 |
| DT  | delete-extra-threshold.strace | 10-26498                 | 0c2f7279b9ff10dc3af92f60968fa8299b9fc04d33a022670fec2338f921a195 |
| WS  | wal-full-single.strace        | 10-71                    | 21ed5d4d27e37157110cead4c09a7e3975b06a42eb149e254ad56505a9ad2bdc |
| WB  | wal-full-batch.strace         | 10-71                    | 7cd0a923c9d8ae7ba23623976be5455c4d7b23cb4abfd25399ac52e76227dc02 |
| WT  | wal-full-threshold.strace     | 10-5862                  | ac28f757cf69591db97da114b4b74c525515e4014593d12331576e14d98218a1 |

## Environment and versions

Docker Desktop on macOS ran `golang:1.27.4-alpine@sha256:70bd7ddea8b6cbe5d6943cde279d6b67feb10cc924fb9100d1d8757c1575b280`. `environment.txt` records `Linux 7.0.14-linuxkit aarch64`, `strace -- version 6.19`, `uid=65534(nobody) gid=65534(nobody) groups=65534(nobody)`, and umask `0022`. Each report identifies `go1.27.4`, `linux/arm64`, the pure Go driver `modernc.org/sqlite v1.64.0`, and SQLite `3.54.1`. The generator was sqlc `v1.31.1`.

All cases used the same ext4 volume. `mount.txt` contains this `/proc/mounts` line:

```text
/dev/vda1 /probe-store ext4 rw,relatime,discard,noauto_da_alloc 0 0
```

## Candidates and effective settings

The DSN sets `_pragma` for `journal_mode` and `synchronous`. The probe reads back all five settings on the writer connection. EXTRA reads as `3`; FULL reads as `2`. Linux did not set `fullfsync`. The automatic checkpoint setting is in pages.

The expected readback is `delete` for DELETE and `wal` for WAL, `3` for EXTRA and `2` for FULL, `1000` for `wal_autocheckpoint`, and `0` for `fullfsync` and `checkpoint_fullfsync` on Linux. Settings agreement is a manual check: read the table below against these values. `linux.sh` does not compare them. A different value gives the agreement result `no`. Each row of that case is then **unknown, not passing**, unless other evidence shows a violation. A violation stays a **failure**. All six readbacks agree with the requested mode and durability, so the agreement result of each case is `yes`.

| Trace · pair · lines | Requested mode/sync | journal_mode | synchronous | wal_autocheckpoint | fullfsync | checkpoint_fullfsync |
| -------------------- | ------------------- | ------------ | ----------- | ------------------ | --------- | -------------------- |
| DS · setup · 10-35   | DELETE/EXTRA        | delete       | 3           | 1000               | 0         | 0                    |
| DB · setup · 10-35   | DELETE/EXTRA        | delete       | 3           | 1000               | 0         | 0                    |
| DT · setup · 10-35   | DELETE/EXTRA        | delete       | 3           | 1000               | 0         | 0                    |
| WS · setup · 10-52   | WAL/FULL            | wal          | 2           | 1000               | 0         | 0                    |
| WB · setup · 10-52   | WAL/FULL            | wal          | 2           | 1000               | 0         | 0                    |
| WT · setup · 10-52   | WAL/FULL            | wal          | 2           | 1000               | 0         | 0                    |

## Workload and declared bounds

Each case starts with a new directory (`0700`) and an empty regular database (`0600`). The probe creates the file before SQLite opens it. One connection creates the schema, inserts fixed synthetic bodies through a bound parameter, counts the rows, then closes. Each commit uses one transaction. The batch is not eight transactions. The threshold run is not one large transaction.

| Trace · span · lines        | Commits × events/commit × bytes/event | Run limit (bytes) | Committed events | Completed transactions | Stored rows |
| --------------------------- | ------------------------------------- | ----------------- | ---------------- | ---------------------- | ----------- |
| DS · setup…close · 10-64    | 1 × 1 × 200                           | 8388608           | 1                | 1                      | 1           |
| DB · setup…close · 10-64    | 1 × 8 × 200                           | 8388608           | 8                | 1                      | 8           |
| DT · setup…close · 10-26498 | 1100 × 1 × 200                        | 8388608           | 1100             | 1100                   | 1100        |
| WS · setup…close · 10-71    | 1 × 1 × 200                           | 8388608           | 1                | 1                      | 1           |
| WB · setup…close · 10-71    | 1 × 8 × 200                           | 8388608           | 8                | 1                      | 8           |
| WT · setup…close · 10-5862  | 1100 × 1 × 200                        | 8388608           | 1100             | 1100                   | 1100        |

The run limit is 8 MiB. It is not the relay disk allowance. The capture contract allows 80 MiB for the store including a rewrite file. The runs do not exercise its 16 MiB pending payload, 4096 pending items, 64 KiB item size or 8192 retained records. See `cli/docs/capture-contract.md:19–32,233–235`.

## Counting rules

`linux.sh` gets `calls` from `probe trace-calls`. The filter follows threads and records descriptor paths, not payload bytes. Each of the six traces contains one thread ID and no split, signal or exit line. The thread IDs are DS `1766`, DB `1785`, DT `1804`, WS `1832`, WB `1851`, and WT `1870`. The capture command and arguments inside the case loop are:

```sh
strace -f -y -s 0 -a 0 --quiet=attach,personality,exit --signal=none -e trace="$calls" -o "$out/$name.strace" \
  "$work/probe" run -dir "$dir" -pragma "journal_mode=$journal_mode" -pragma "synchronous=$synchronous" \
  -commits "$commits" -events "$events" -body-bytes "$body_bytes" -max-total-bytes "$max_total_bytes" > "$out/$name.report.txt"
```

The reader matches each complete call, including its result, against the call table in `trace.go`. Each marker is a `faccessat` on `/dev/null/sqlite-probe-marker/<operation>/<edge>` that returns `ENOTDIR`; pairs on one thread must follow `setup`, consecutive commits, `verify`, `close`. The first successful `mkdirat` on that thread in `setup` identifies the measured directory. Before `setup/end`, the trace must show the creation of `probe.db` in that directory. Each call in scope must occur on the same thread inside a pair. A descriptor number has at most nine digits and no leading zero unless it is `0`. For a tracked descriptor, the kernel path must match its file record. The `(deleted)` marker must appear exactly when the file is no longer linked.

`strace_calls` in `environment.txt` lists the decoded calls (`openat,close,fsync,fdatasync,ftruncate,pwrite64,write,unlinkat,mkdirat,faccessat`) followed by guard calls (`sync_file_range,msync,syncfs,sync,fallocate,renameat,renameat2,linkat,writev,pwritev,fchmod,fchmodat,fchown,fchownat`). A guard call anywhere stops the reader.

- On any thread, even outside a pair or before setup identifies the directory, the reader stops on a successful `pwrite64`, `ftruncate`, `fsync`, `fdatasync`, `unlinkat`, `mkdirat`, or `openat` with `O_CREAT`, `O_WRONLY`, `O_RDWR`, or `O_TRUNC` outside the measured directory. It permits `write` (for report output), `close`, `openat` without those flags, and failed calls outside the directory.
- Count only successful `fsync` and `fdatasync` calls in scope. Total = file syncs + directory syncs. `fsync(.)` is one directory sync, not also a file sync. Tables use `D` = `probe.db`, `J` = `probe.db-journal`, `W` = `probe.db-wal`, and `S` = `probe.db-shm`.
- Keep each failed call in scope with its line, operation, path and errno. It does not count as a sync. It is a **failure**. It does not change the model, except that a failed `close` releases its tracked descriptor. Linux releases a valid descriptor before it reports a late `close` error. The intentional marker result is not a failed store call. No case had a failed store call in the capture.
- Compare each event transaction with “one transaction with one sync.” One successful sync and no failure **meets** the target. More than one is a **miss**. Zero is a **failure**. Never charge setup, verification or close to an event transaction.
- Find the first WAL commit pair with a successful database sync. Keep its automatic checkpoint inside the pair. Report the next commit too. For DELETE use the same ordinals, not its first database sync.
- Replay `mkdirat` and successful `openat` with `O_CREAT` on an unlinked path as creations. A successful `openat` in scope must include a mode with `O_CREAT`. The reader accepts only the open flags `O_RDONLY`, `O_WRONLY`, `O_RDWR`, `O_CREAT`, `O_EXCL`, `O_CLOEXEC`, `O_NOFOLLOW`, `O_DIRECTORY`, `O_LARGEFILE`, and `O_TRUNC`. Each other flag stops the reader. Examples are `O_APPEND`, which makes a write append even when it specifies an offset, and `O_PATH`, which makes Linux ignore `O_TRUNC`. Reopening a linked file does not create it. If a successful `openat` has both `O_CREAT` and `O_EXCL` on a path that the replay knows as linked, the reader stops. `unlinkat` removes the name. Creation and removal identify a transient path. `ftruncate` and `O_TRUNC` count as truncations, not removals.
- The probe samples with `Lstat` after the inserts in each transaction, before commit. It samples again after close. If the sum of sampled file sizes exceeds `-max-total-bytes`, the probe reports the excess and exits 1. The reported mode includes the setuid, setgid and sticky bits. Private access requires the current UID, a directory at `0700` or a regular file at `0600`. A wrong sample is a **failure**; no present sample is **unknown, not passing**. A creation mode is not an actual mode.
- For a successful `pwrite64`, require the returned length to equal the requested length. Take the larger of the old size and offset plus length. `ftruncate` sets the size; `O_TRUNC` sets it to zero. Sum logical sizes at the same trace line. Keep the bytes of an open unlinked file until its last close. Do not add independent path peaks.
- Count successful opens minus descriptor releases in the directory, including the directory descriptor. Track reuse and open unlinked files. Keep process baselines separate: before setup and after close, count `/dev/fd` entries minus the descriptor for the listing. The relay budget of 32 covers the whole process. It is not a store allocation. A store peak above 32 alone would be a **failure**; a smaller peak cannot prove the relay fits.
- Give each bound row its observed peak, workload, growth rule and result. A measured excess is a **failure**. Below the limit, report **unknown, not passing** unless the workload reaches a documented worst case. A settings mismatch or a case without a summary is **unknown, not passing**, not evidence of zero cost. If other evidence shows a violation, the result is a **failure**. On rejected input the reader emits no summary, writes `probe: line <n>: <reason>` to standard error and exits 1.

## Ordinary commits

| Trace · pair · lines  | Events | Transactions | Syncs in order                                   | File | Directory | Total | Failed | Target    |
| --------------------- | ------ | ------------ | ------------------------------------------------ | ---- | --------- | ----- | ------ | --------- |
| DS · commit-1 · 36-59 | 1      | 1            | fsync(J), fsync(.), fsync(J), fsync(D), fsync(.) | 3    | 2         | 5     | 0      | **miss**  |
| DB · commit-1 · 36-59 | 8      | 1            | fsync(J), fsync(.), fsync(J), fsync(D), fsync(.) | 3    | 2         | 5     | 0      | **miss**  |
| WS · commit-1 · 53-57 | 1      | 1            | fsync(W)                                         | 1    | 0         | 1     | 0      | **meets** |
| WB · commit-1 · 53-57 | 8      | 1            | fsync(W)                                         | 1    | 0         | 1     | 0      | **meets** |

## Threshold workload

WAL crossed at **903 of 1100**, the first commit to sync `probe.db`. Commit 904 was the next single-event transaction. DELETE has no WAL checkpoint. Its rows below use the same positions. Each DT commit had the five-call sequence below. Each WT commit except 903 and 904 had one `fsync(W)` and no directory sync. Thus the counts cover every commit, not just the selected two.

| Trace · commit pairs · lines         | Events | Transactions | Meets | Miss | Syncs across commit pairs                   | Directory (included) |
| ------------------------------------ | ------ | ------------ | ----- | ---- | ------------------------------------------- | -------------------- |
| DT · commit-1…commit-1100 · 36-26493 | 1100   | 1100         | 0     | 1100 | 2200 fsync(.), 1100 fsync(D), 2200 fsync(J) | 2200                 |
| WT · commit-1…commit-1100 · 53-5837  | 1100   | 1100         | 1098  | 2    | 1 fsync(D), 1102 fsync(W)                   | 0                    |

| Trace · pair · lines          | Events | Transactions | Syncs in order                                   | File | Directory | Total | Failed | Target   | DB writes: calls/bytes | DB truncations |
| ----------------------------- | ------ | ------------ | ------------------------------------------------ | ---- | --------- | ----- | ------ | -------- | ---------------------- | -------------- |
| DT · commit-903 · 21732-21755 | 1      | 1            | fsync(J), fsync(.), fsync(J), fsync(D), fsync(.) | 3    | 2         | 5     | 0      | **miss** | 2/8192                 | 0              |
| DT · commit-904 · 21756-21779 | 1      | 1            | fsync(J), fsync(.), fsync(J), fsync(D), fsync(.) | 3    | 2         | 5     | 0      | **miss** | 2/8192                 | 0              |
| WT · commit-903 · 4753-4810   | 1      | 1            | fsync(W), fsync(W), fsync(D)                     | 3    | 0         | 3     | 0      | **miss** | 50/204800              | 1              |
| WT · commit-904 · 4811-4817   | 1      | 1            | fsync(W), fsync(W)                               | 2    | 0         | 2     | 0      | **miss** | 0/0                    | 0              |

To reproduce the sync totals, count successful syncs within commit pairs, not the syncs in setup or close:

```sh
for s in "$d"/*-threshold.summary.txt; do
  printf '%s\n' "$s"
  awk '/^op=commit-/ { sub(/^syncs=/,"",$6); n=split($6,c,","); for (i=1;i<=n;i++) count[c[i]]++ } END { for (k in count) print count[k], k }' "$s" | sort
done
```

The simultaneous file peaks were 254480 bytes for DT and 4398560 bytes for WT. Both stayed inside the declared 8388608 bytes. See **File inventory** for each peak line, workload, growth rule and bound result. The [automatic checkpoint threshold](https://www.sqlite.org/wal.html) is a trigger, not a size cap. There is no separate checkpoint marker. The counts describe one checkpoint cycle, not a long-run rate.

The ordinary WAL single-event commit wrote 4120 bytes to `probe.db-wal` (WS · commit-1 · 53-57). [SQLite documents the trigger](https://www.sqlite.org/wal.html): “By default, SQLite will automatically checkpoint whenever a COMMIT occurs that causes the WAL file to be 1000 pages or more in size, or when the last database connection on a database file closes.” The trace gives this call order for the crossing row and the next row. In commit 903 (lines 4753-4810), two `pwrite64` calls put 4120 bytes in total into `probe.db-wal`, and two `fsync` calls on that file followed. Then 50 `pwrite64` calls put 204800 bytes in total into `probe.db`, one `ftruncate` set the length of `probe.db`, and one `fsync` of `probe.db` followed. In commit 904 (lines 4811-4817), one `pwrite64` call put 32 bytes at offset 0 of `probe.db-wal`, and one `fsync` of that file followed. Then two `pwrite64` calls put 24 and 4096 bytes into that file, and a second `fsync` of that file followed. This call order is an observation. The trace does not show its cause.

## Setup and close costs

These operations complete no event transactions. `verify` counts rows. In WAL, close syncs the WAL and the database after the last event transaction. The ordered changes below distinguish truncation from removal.

| Trace · pair · lines      | Events | Event transactions | Syncs in order                                                       | File | Directory | Total | Failed | Path changes in order                                                         |
| ------------------------- | ------ | ------------------ | -------------------------------------------------------------------- | ---- | --------- | ----- | ------ | ----------------------------------------------------------------------------- |
| DS · setup · 10-35        | 0      | 0                  | fsync(J), fsync(.), fsync(J), fsync(D), fsync(.)                     | 3    | 2         | 5     | 0      | create(.), create(D), create(J), unlink(J)                                    |
| DS · verify · 60-61       | 0      | 0                  | none                                                                 | 0    | 0         | 0     | 0      | none                                                                          |
| DS · close · 62-64        | 0      | 0                  | none                                                                 | 0    | 0         | 0     | 0      | none                                                                          |
| DB · setup · 10-35        | 0      | 0                  | fsync(J), fsync(.), fsync(J), fsync(D), fsync(.)                     | 3    | 2         | 5     | 0      | create(.), create(D), create(J), unlink(J)                                    |
| DB · verify · 60-61       | 0      | 0                  | none                                                                 | 0    | 0         | 0     | 0      | none                                                                          |
| DB · close · 62-64        | 0      | 0                  | none                                                                 | 0    | 0         | 0     | 0      | none                                                                          |
| DT · setup · 10-35        | 0      | 0                  | fsync(J), fsync(.), fsync(J), fsync(D), fsync(.)                     | 3    | 2         | 5     | 0      | create(.), create(D), create(J), unlink(J)                                    |
| DT · verify · 26494-26495 | 0      | 0                  | none                                                                 | 0    | 0         | 0     | 0      | none                                                                          |
| DT · close · 26496-26498  | 0      | 0                  | none                                                                 | 0    | 0         | 0     | 0      | none                                                                          |
| WS · setup · 10-52        | 0      | 0                  | fsync(J), fsync(.), fsync(J), fsync(D), fsync(W), fsync(.), fsync(W) | 5    | 2         | 7     | 0      | create(.), create(D), create(J), unlink(J), create(W), create(S), truncate(S) |
| WS · verify · 58-59       | 0      | 0                  | none                                                                 | 0    | 0         | 0     | 0      | none                                                                          |
| WS · close · 60-71        | 0      | 0                  | fsync(W), fsync(D)                                                   | 2    | 0         | 2     | 0      | truncate(D), unlink(S), unlink(W)                                             |
| WB · setup · 10-52        | 0      | 0                  | fsync(J), fsync(.), fsync(J), fsync(D), fsync(W), fsync(.), fsync(W) | 5    | 2         | 7     | 0      | create(.), create(D), create(J), unlink(J), create(W), create(S), truncate(S) |
| WB · verify · 58-59       | 0      | 0                  | none                                                                 | 0    | 0         | 0     | 0      | none                                                                          |
| WB · close · 60-71        | 0      | 0                  | fsync(W), fsync(D)                                                   | 2    | 0         | 2     | 0      | truncate(D), unlink(S), unlink(W)                                             |
| WT · setup · 10-52        | 0      | 0                  | fsync(J), fsync(.), fsync(J), fsync(D), fsync(W), fsync(.), fsync(W) | 5    | 2         | 7     | 0      | create(.), create(D), create(J), unlink(J), create(W), create(S), truncate(S) |
| WT · verify · 5838-5839   | 0      | 0                  | none                                                                 | 0    | 0         | 0     | 0      | none                                                                          |
| WT · close · 5840-5862    | 0      | 0                  | fsync(W), fsync(D)                                                   | 2    | 0         | 2     | 0      | truncate(D), unlink(S), unlink(W)                                             |

## Attributable example

In DS, descriptor 5 first names the journal and later names the directory. The two directory syncs are distinct: one occurs before the database sync, the other after journal removal. Show only the calls inside `commit-1` that establish the order:

```sh
grep -nE 'sqlite-probe-marker|fsync\(|fdatasync\(|unlinkat\(|ftruncate\(' "$d/delete-extra-single.strace" | awk -F: '$1 >= 36 && $1 <= 59'
```

```text
36:1766  faccessat(AT_FDCWD</src>, "/dev/null/sqlite-probe-marker/commit-1/begin", F_OK) = -1 ENOTDIR (Not a directory)
45:1766  fsync(5</probe-store/20261202T073904Z/delete-extra-single/probe.db-journal>) = 0
47:1766  fsync(8</probe-store/20261202T073904Z/delete-extra-single>) = 0
50:1766  fsync(5</probe-store/20261202T073904Z/delete-extra-single/probe.db-journal>) = 0
53:1766  fsync(4</probe-store/20261202T073904Z/delete-extra-single/probe.db>) = 0
55:1766  unlinkat(AT_FDCWD</src>, "/probe-store/20261202T073904Z/delete-extra-single/probe.db-journal", 0) = 0
57:1766  fsync(5</probe-store/20261202T073904Z/delete-extra-single>) = 0
59:1766  faccessat(AT_FDCWD</src>, "/dev/null/sqlite-probe-marker/commit-1/end", F_OK) = -1 ENOTDIR (Not a directory)
```

## File inventory

Paths are relative to `trace.dir`. An ID cites the full marker span in the trace index. The operation columns locate each change within that span. If two rows have the same trace and path, read the setup journal and the commit journals separately. The counts and the private access result apply only to the journals in that row. A dash means no such operation. `Open at unlink` counts removals while at least one descriptor was open. All directories and databases survived clean close. A path is transient in a run when the trace shows both its creation and its removal; see `Transient?`. The journals, WALs and shared-memory files were transient. The reader stops on a successful positioned write, sync, creation, removal, or truncation outside the measured directory. A summary shows that none of those calls occurred anywhere else in the trace.

| Trace span | Path             | Create in            | Unlink in            | Truncate in       | Creates/removes/truncates | Open at unlink | Actual type/mode/UID/GID | Present commit samples | Transient? | After close | Private access           |
| ---------- | ---------------- | -------------------- | -------------------- | ----------------- | ------------------------- | -------------- | ------------------------ | ---------------------- | ---------- | ----------- | ------------------------ |
| DS         | .                | setup                | —                    | —                 | 1/0/0                     | 0              | dir/0700/65534/65534     | 1                      | no         | yes         | **meets**                |
| DS         | probe.db         | setup                | —                    | —                 | 1/0/0                     | 0              | file/0600/65534/65534    | 1                      | no         | yes         | **meets**                |
| DS         | probe.db-journal | setup                | setup                | —                 | 1/1/0                     | 0              | not sampled              | 0                      | yes        | no          | **unknown, not passing** |
| DS         | probe.db-journal | commit-1             | commit-1             | —                 | 1/1/0                     | 0              | file/0600/65534/65534    | 1                      | yes        | no          | **meets**                |
| DB         | .                | setup                | —                    | —                 | 1/0/0                     | 0              | dir/0700/65534/65534     | 1                      | no         | yes         | **meets**                |
| DB         | probe.db         | setup                | —                    | —                 | 1/0/0                     | 0              | file/0600/65534/65534    | 1                      | no         | yes         | **meets**                |
| DB         | probe.db-journal | setup                | setup                | —                 | 1/1/0                     | 0              | not sampled              | 0                      | yes        | no          | **unknown, not passing** |
| DB         | probe.db-journal | commit-1             | commit-1             | —                 | 1/1/0                     | 0              | file/0600/65534/65534    | 1                      | yes        | no          | **meets**                |
| DT         | .                | setup                | —                    | —                 | 1/0/0                     | 0              | dir/0700/65534/65534     | 1100                   | no         | yes         | **meets**                |
| DT         | probe.db         | setup                | —                    | —                 | 1/0/0                     | 0              | file/0600/65534/65534    | 1100                   | no         | yes         | **meets**                |
| DT         | probe.db-journal | setup                | setup                | —                 | 1/1/0                     | 0              | not sampled              | 0                      | yes        | no          | **unknown, not passing** |
| DT         | probe.db-journal | commit-1…commit-1100 | commit-1…commit-1100 | —                 | 1100/1100/0               | 0              | file/0600/65534/65534    | 1100                   | yes        | no          | **meets**                |
| WS         | .                | setup                | —                    | —                 | 1/0/0                     | 0              | dir/0700/65534/65534     | 1                      | no         | yes         | **meets**                |
| WS         | probe.db         | setup                | —                    | close             | 1/0/1                     | 0              | file/0600/65534/65534    | 1                      | no         | yes         | **meets**                |
| WS         | probe.db-journal | setup                | setup                | —                 | 1/1/0                     | 0              | not sampled              | 0                      | yes        | no          | **unknown, not passing** |
| WS         | probe.db-shm     | setup                | close                | setup             | 1/1/1                     | 1              | file/0600/65534/65534    | 1                      | yes        | no          | **meets**                |
| WS         | probe.db-wal     | setup                | close                | —                 | 1/1/0                     | 0              | file/0600/65534/65534    | 1                      | yes        | no          | **meets**                |
| WB         | .                | setup                | —                    | —                 | 1/0/0                     | 0              | dir/0700/65534/65534     | 1                      | no         | yes         | **meets**                |
| WB         | probe.db         | setup                | —                    | close             | 1/0/1                     | 0              | file/0600/65534/65534    | 1                      | no         | yes         | **meets**                |
| WB         | probe.db-journal | setup                | setup                | —                 | 1/1/0                     | 0              | not sampled              | 0                      | yes        | no          | **unknown, not passing** |
| WB         | probe.db-shm     | setup                | close                | setup             | 1/1/1                     | 1              | file/0600/65534/65534    | 1                      | yes        | no          | **meets**                |
| WB         | probe.db-wal     | setup                | close                | —                 | 1/1/0                     | 0              | file/0600/65534/65534    | 1                      | yes        | no          | **meets**                |
| WT         | .                | setup                | —                    | —                 | 1/0/0                     | 0              | dir/0700/65534/65534     | 1100                   | no         | yes         | **meets**                |
| WT         | probe.db         | setup                | —                    | commit-903, close | 1/0/2                     | 0              | file/0600/65534/65534    | 1100                   | no         | yes         | **meets**                |
| WT         | probe.db-journal | setup                | setup                | —                 | 1/1/0                     | 0              | not sampled              | 0                      | yes        | no          | **unknown, not passing** |
| WT         | probe.db-shm     | setup                | close                | setup             | 1/1/1                     | 1              | file/0600/65534/65534    | 1100                   | yes        | no          | **meets**                |
| WT         | probe.db-wal     | setup                | close                | —                 | 1/1/0                     | 0              | file/0600/65534/65534    | 1100                   | yes        | no          | **meets**                |

In each case, setup created and removed a rollback journal before the first transaction sample. The `openat` on line 19 requested `0600`. The umask was `0022`. Neither value proves the actual mode or owner. Show the setup creation lines:

```sh
grep -nE 'openat\(.*probe\.db-journal", .*O_CREAT' "$d"/*.strace | awk -F: '$2 == 19'
```

In each of the six traces, line 13 creates `probe.db` with `O_CREAT|O_EXCL` and mode `0600`. At line 16, SQLite opens the same file with `O_CREAT` and mode `0644`. That call creates nothing, because the file exists, so its mode argument has no effect. The actual mode is the sampled value: each sample of `probe.db` in each report shows mode `0600`. Show both calls:

```sh
grep -nE 'openat\(.*probe\.db", .*O_CREAT' "$d"/*.strace
```

The WAL and shared-memory files remain from the first WAL write until clean close here. [SQLite states](https://www.sqlite.org/wal.html): “Usually, the WAL file is deleted automatically when the last connection to the database closes. However, if the last process to have the database open exits without cleanly shutting down the database connection, or if the SQLITE_FCNTL_PERSIST_WAL file control is used, then the WAL file might be retained on disk after all connections to the database have been closed.” Once SQLite creates these files, a relay that keeps its WAL connection open can keep them for the rest of the life of the process. Their removal at close in these runs is not a property of a WAL commit.

**File bytes.** The directory contributes no bytes to the sum. Each row gives the first line at the observed peak. The growth-rule keys refer to the following documentation, not to extrapolations from the run:

- **D:** The [database file format](https://www.sqlite.org/fileformat2.html) uses pages. File size depends on page size and page count, not just body bytes.
- **J:** The [rollback journal](https://www.sqlite.org/fileformat2.html#the_rollback_journal) holds original pages that a transaction changes, with headers and page records.
- **W:** The [WAL](https://www.sqlite.org/wal.html) grows by frames. A checkpoint normally allows reuse without truncation. Readers can prevent a checkpoint from completing.
- **S:** The [WAL index](https://www.sqlite.org/walformat.html) grows in blocks as frames need more index space.
- **sum:** Add live file sizes. No documented worst-case sum for this SQLite workload follows from the 8 MiB run limit or the 80 MiB relay allowance. Neither limit is a per-file growth rule.

| Trace · pair · lines (peak line)       | Path or sum      | Peak bytes | Commits × events × bytes | Growth rule | Bound                    |
| -------------------------------------- | ---------------- | ---------- | ------------------------ | ----------- | ------------------------ |
| DS · setup · 10-35 (28)                | probe.db         | 8192       | 1 × 1 × 200              | D           | **unknown, not passing** |
| DS · commit-1 · 36-59 (44)             | probe.db-journal | 8720       | 1 × 1 × 200              | J           | **unknown, not passing** |
| DS · commit-1 · 36-59 (44)             | simultaneous sum | 16912      | 1 × 1 × 200              | sum         | **unknown, not passing** |
| DB · setup · 10-35 (28)                | probe.db         | 8192       | 1 × 8 × 200              | D           | **unknown, not passing** |
| DB · commit-1 · 36-59 (44)             | probe.db-journal | 8720       | 1 × 8 × 200              | J           | **unknown, not passing** |
| DB · commit-1 · 36-59 (44)             | simultaneous sum | 16912      | 1 × 8 × 200              | sum         | **unknown, not passing** |
| DT · commit-1084 · 26085-26109 (26102) | probe.db         | 245760     | 1100 × 1 × 200           | D           | **unknown, not passing** |
| DT · commit-1 · 36-59 (44)             | probe.db-journal | 8720       | 1100 × 1 × 200           | J           | **unknown, not passing** |
| DT · commit-1084 · 26085-26109 (26102) | simultaneous sum | 254480     | 1100 × 1 × 200           | sum         | **unknown, not passing** |
| WS · close · 60-71 (63)                | probe.db         | 8192       | 1 × 1 × 200              | D           | **unknown, not passing** |
| WS · setup · 10-52 (20)                | probe.db-journal | 512        | 1 × 1 × 200              | J           | **unknown, not passing** |
| WS · setup · 10-52 (41)                | probe.db-shm     | 32768      | 1 × 1 × 200              | S           | **unknown, not passing** |
| WS · commit-1 · 53-57 (55)             | probe.db-wal     | 12392      | 1 × 1 × 200              | W           | **unknown, not passing** |
| WS · close · 60-71 (63)                | simultaneous sum | 53352      | 1 × 1 × 200              | sum         | **unknown, not passing** |
| WB · close · 60-71 (63)                | probe.db         | 8192       | 1 × 8 × 200              | D           | **unknown, not passing** |
| WB · setup · 10-52 (20)                | probe.db-journal | 512        | 1 × 8 × 200              | J           | **unknown, not passing** |
| WB · setup · 10-52 (41)                | probe.db-shm     | 32768      | 1 × 8 × 200              | S           | **unknown, not passing** |
| WB · commit-1 · 53-57 (55)             | probe.db-wal     | 12392      | 1 × 8 × 200              | W           | **unknown, not passing** |
| WB · close · 60-71 (63)                | simultaneous sum | 53352      | 1 × 8 × 200              | sum         | **unknown, not passing** |
| WT · close · 5840-5862 (5854)          | probe.db         | 245760     | 1100 × 1 × 200           | D           | **unknown, not passing** |
| WT · setup · 10-52 (20)                | probe.db-journal | 512        | 1100 × 1 × 200           | J           | **unknown, not passing** |
| WT · setup · 10-52 (41)                | probe.db-shm     | 32768      | 1100 × 1 × 200           | S           | **unknown, not passing** |
| WT · commit-903 · 4753-4810 (4755)     | probe.db-wal     | 4120032    | 1100 × 1 × 200           | W           | **unknown, not passing** |
| WT · close · 5840-5862 (5854)          | simultaneous sum | 4398560    | 1100 × 1 × 200           | sum         | **unknown, not passing** |

The largest simultaneous sum was 4398560 bytes (WT). Each of the six observed sums was below the relay disk allowance of 80 MiB (83886080 bytes). That comparison does not establish a bound on disk use, so each bound result stays **unknown, not passing**.

**Descriptors.** To inspect the open files at each peak, replay the opens and closes up to the listed line. The numeric descriptors can change their meaning after a close.

The documented growth rule is the structural budget of the relay in `cli/docs/capture-contract.md:32`: bounded connections, one control-read reservation, bounded rewrite files, and close-only cleanup, within 32 descriptors for the whole process. It is a rule for the whole relay, not a bound for the SQLite store. It reserves no count for the store. No SQLite-specific descriptor rule is known for this workload.

```sh
for trace in "$d"/*.strace; do
  peak=$(awk '/^peak.descriptors=/ { sub(/line=/,"",$2); print $2 }' "${trace%.strace}.summary.txt")
  printf '%s\n' "$trace"
  awk -v n="$peak" 'NR > n { exit } / (openat|close)\(/ && /\/probe-store\// { print NR, $0 }' "$trace"
done
```

| Trace · pair · lines (peak line) | Peak descriptors | Start baseline | End baseline | Commits × events × bytes | Growth rule             | Bound beside 32          |
| -------------------------------- | ---------------- | -------------- | ------------ | ------------------------ | ----------------------- | ------------------------ |
| DS · setup · 10-35 (22)          | 3                | 4              | 6            | 1 × 1 × 200              | relay structural budget | **unknown, not passing** |
| DB · setup · 10-35 (22)          | 3                | 4              | 6            | 1 × 8 × 200              | relay structural budget | **unknown, not passing** |
| DT · setup · 10-35 (22)          | 3                | 4              | 6            | 1100 × 1 × 200           | relay structural budget | **unknown, not passing** |
| WS · setup · 10-52 (44)          | 4                | 4              | 6            | 1 × 1 × 200              | relay structural budget | **unknown, not passing** |
| WB · setup · 10-52 (44)          | 4                | 4              | 6            | 1 × 8 × 200              | relay structural budget | **unknown, not passing** |
| WT · setup · 10-52 (44)          | 4                | 4              | 6            | 1100 × 1 × 200           | relay structural budget | **unknown, not passing** |

The largest peak in the measured directory was 4 descriptors. Each of the six observed peaks was below the relay budget of 32 descriptors. That comparison does not show that the relay stays inside its budget, because the budget covers the whole process. Each bound result stays **unknown, not passing**.

The two baseline samples can differ. The replay does not count a descriptor outside the measured directory. Line 1 of each trace shows such a descriptor, which the Go runtime opens. The capture does not hold each call that opens a descriptor. The process baselines do not measure the process peak.

## Checks on the probe code

`checks/48-host-checks.txt` records the macOS checks from fix batch 6. Host `go build ./...` and `go vet ./...` each exited 0 with no output. `checks/49-eighth-set-runs.txt` records the Linux checks. The container log is `checks/49-l3.log`. The pinned container ran the checks as UID 65534 and produced the following command log, with no diagnostic from either command:

```text
+ go build -o /tmp/probe .
+ go vet ./...
```

The container ran `go mod download` before `go mod verify`. `go mod verify` printed `all modules verified`. `go mod tidy -diff` produced no diff. `gofmt -l .` listed no file. `go test -count=1 -v ./...` recorded 221 test starts and 221 passes in the container. No test failed or skipped. `TestRunWorkload/inherited_set-group-ID` runs only on Linux. Only Linux gives the set-group-ID bit of a parent directory to a new directory in this test. The macOS log records 222 test starts and 222 passes. No test failed or skipped.

The macOS tests `TestRunMarkerDenied` and `TestRunSampleDenied` use `/usr/bin/sandbox-exec`. They check permission denials on the marker call and on `Lstat`. The red checks in `checks/48-red.txt` show that these tests fail for the eight changes that remove those error checks. The probe stops with an error if the build information is absent, if it does not list `modernc.org/sqlite`, or if it lists a replacement for `modernc.org/sqlite`. `TestRunDriverIdentity` tests the absent build information and the replaced driver. The later test `TestDriverVersionMissing` tests a dependency list that does not contain the driver.

`checks/50-mutations.txt` records a mutation check on the hand-written Go files of this source that are not tests. It made 711 single changes. Each change compiled. A host test failed for 682 of them. The record classifies eight as equivalent. No host test failed with an assertion for the other 21. Of these, 18 are in `run.go`, two are in `pragma.go`, and one is in `trace.go`. 13 remove the propagation of an error of a system call, of a database call, or of the driver identity check. Two remove the thread pin and its release. Two skip the end-marker call. One removes the reset of the connection field after a close. One reports each object that is not a directory as a regular file. One skips the commit of a transaction; the test run then stops only at its 90 s timeout, with no failed assertion. One makes the reader reject an open of a linked path that has `O_EXCL` and no `O_CREAT`. These 21 changes are not tested. The script check `marker_pairs` fails when an end marker is absent, as the scratch break run shows. A separate change of the mode mask fails the Linux-only subtest (`checks/49-eighth-set-runs.txt`). `checks/50-mutation-map.txt` gives the state of each of the 34 changes that survived in the earlier record `checks/44-mutations.txt`: 24 survive, the two macOS tests fail for eight, and two have no exact match in this source.

`go list -m modernc.org/sqlite` printed `modernc.org/sqlite v1.64.0`. Host golangci-lint printed `0 issues.`; its format diff was empty. The custom analyzers found nothing in `.`. The earlier check in `checks/45-orchestrator-fix5.txt` reported empty interfaces in generated `db/db.go` at `13:42`, `15:43`, and `16:46` (exit 3).

- `.github/workflows/backend-checks.yaml` runs the parent Go tasks from `cli`. Its `Build SQLite probe`, `Vet SQLite probe`, and `Test SQLite probe` steps select the nested module. `cli/Taskfile.yml` runs golangci-lint in the parent module and custom analyzers on `. ./internal/...`. Neither `task lint` check selects the nested module. `task test` and `task security` (`govulncheck`) select the parent's `./...`. The tagged vet in `cli/Dockerfile.test` also covers only the parent module.
- CI runs `go mod verify` and `go mod tidy -diff` for the parent module. Its dependency-file comparison selects only `cli/go.mod` and `cli/go.sum`. The `backend-lint` hook in `lefthook.yml` also runs parent `task lint`. Its staged-file formatters can change probe files; recheck the digest if that happens.
- `queries.sql` holds the schema and data statements. sqlc v1.31.1 cannot generate the five constant `PRAGMA` reads: `journal_mode`, `synchronous`, `wal_autocheckpoint`, `fullfsync`, `checkpoint_fullfsync`. Unlike `cli/docs/conventions.md:39–41`, `pragma.go` runs these reads directly outside the generated package. They take no input value.

## Limits of the evidence

- The run tested Docker Desktop on macOS only. It did not test a native Linux host or physical-disk power loss. Linux `fsync` is not evidence of native macOS `F_FULLFSYNC`. Accepting `fullfsync=ON` is not a Mac trace.
- The CI job builds, vets, and tests the probe module. It does not lint the module, scan it for vulnerabilities, or repeat the measurement. CI run `46843798956` ran all three probe steps on the probe files that match the recorded digest. All three steps passed. The job skips these steps when `passed-run` finds a passed-run record from this repository for the same ref, workflow file, and `cli` tree. A rerun does not use that record. The job runs on Linux. Only a macOS host with `/usr/bin/sandbox-exec` runs `TestRunMarkerDenied` and `TestRunSampleDenied`.
- A driver update can merge when the CI job passes. CI does not compare the driver version with this file. A dependency update changes the source digest. The evidence in this file applies to the source digest and the driver version that this file states. A person must run the Linux measurement again before this file can cite a new driver version. A change only to the probe dependencies does not trigger the CI module-cache reset. The cache can keep old driver versions. The probe tests run the new dependency code on the CI runner. A pass does not show that the dependency is secure.
- The image pin does not pin `strace`; `apk` installs it. There was no vulnerability scan of the nested module. Other local users can read the evidence directory with the recorded umask. Use synthetic input and a trusted output parent. Some supporting records in `checks/` contain the local account name and home path. The probe source and the cited run directory do not contain them. Share only redacted copies of the supporting records.
- `linux.sh` builds the probe and then hashes the live source tree. It does not freeze the source. Do not change the source during a run. The container can read the whole checkout through the read-only mount. The measurement command also mounts the whole ticket evidence directory with write access. The container can write earlier ticket evidence, including during `apk add` as root. If a run stops before cleanup, its Docker volume can keep the synthetic database.
- The repository does not provide a `go.work` file. The replay build and module checks in **Commands** do not set `GOWORK=off`. They can select an enclosing Go workspace. `linux.sh` sets `GOWORK=off` for the measured build.
- Some host tests find `go` through `PATH`. The child commands inherit `GOFLAGS`. The tests use preset `SQLITE_PROBE_TEST_*` variables to select child behavior. Run the tests with a trusted `PATH`. Unset `GOFLAGS` and `SQLITE_PROBE_TEST_*` first.
- A test in `run_test.go` expects the text `disk I/O error` in a driver diagnostic. A test also uses the Go runtime symbol in `-ldflags=-X=runtime.modinfo=`. A driver update can change the text. A Go update can change the symbol. Either change can fail CI without a probe defect.
- Go tests check the output keys but do not check that `linux.sh` reads the same keys. The script reads `markers.commit_pairs`, `transactions.completed`, `events.committed`, and `rows.stored`. If a key changes on only one side, the corresponding script check fails.
- A metadata denial, such as a sandbox rule, can stop a marker lookup before it returns `ENOTDIR`. The probe stops with that error and does not record a complete marker pair for the operation. If the denial occurs at the end marker, the operation body has already run. The comment above `mark` in `marker.go` does not account for this denial.
- Replay only a trace that you captured. The reader prints trace text in diagnostics without quoting it. If a second thread makes a traced call during a call on the workload thread, `strace` splits the line and the reader stops. Repeat the run.
- A call outside the capture list is not observed. In particular, the trace omits `newfstatat` and SQLite's failed existence checks through that call. It does not capture memory-mapped writes. The reader stops on an unknown line form or a captured call outside its model. In a path it accepts only ASCII letters, digits, `_`, `.`, `/`, and `-`, so a store path or an output path with another character stops it. It also stops on a path that is not in clean form, such as `/w/../d` or `/./w`, and on a relative path whose first part is `..`, such as `../x`. It accepts one call per line, and the error text of a failed call has no parenthesis inside it. It accepts at most 200,000 lines of at most 64 KiB each. It stops if the input exceeds 67108864 bytes. The largest capture has 2944988 bytes. The observed marker call name applies only to linux/arm64. `TestTraceByteLimit` gets its input sizes from the reader limit. It checks the boundary but does not detect a change to that limit.
- The probe used one writer, body size and page size. Logical sizes are not allocated disk blocks. The storage limit does not bound growth between samples. The probe does not observe mode or owner between samples. The checkpoint has no separate marker and no separate sync attribution within its commit. The checkpoint cost in this evidence is the ordered call list of the crossing row (WT · commit-903 · 4753-4810). The last paragraph of **Threshold workload** gives that list. That list is the cost of the crossing commit pair, not a count for the checkpoint alone. After an interruption, files can remain that disappeared here on clean close. In these WAL runs, the WAL and shared-memory files were present from the first WAL write until clean close. A relay that keeps its WAL connection open can keep these files for the life of the process. These traces do not measure recovery, privacy restrictions after interruption, native Mac syncs or latency.
