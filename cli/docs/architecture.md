# Current backend architecture

> **Factual reference.** This file describes the current code. The code is the source of truth. Update this file when the code changes.

The backend runs local recovery commands and a Go HTTP service with one health route. `main.go` defines the route and logs response-write errors.

## Internal package layout

| Package | Responsibility |
| --- | --- |
| `httpx` | Provides CORS and request logging middleware. |
| `bindings` | Validates browser analytics headers. Attaches browser IDs to each request context. |
| `telemetry` | Connects events, slog exceptions, and OpenTelemetry logs to PostHog US Cloud. Owns the clients and bounds shutdown waits. |
| `config` | Validates HTTP and PostHog settings with `Load()`. Validates the local data directory separately with `LoadLocal()`. |
| `snapshot` | Runs [Git recovery](../../docs/git-recovery.md). |
| `pgsnapshot` | Runs the [Postgres recovery demo](#postgres-recovery-demo). |
| `recovery` | Owns the shared [JSON result model and local result log](../../docs/git-recovery.md#json-result-contract). |

## Tooling layout

Each `lint/` package except `lint/cmd/analyzers` provides one Go analyzer.

| Package | Responsibility |
| --- | --- |
| `lint/httpclienttimeout` | Reports production HTTP clients without an overall timeout. |
| `lint/nodeferfunclit` | Reports deferred calls of function literals. |
| `lint/noemptyinterface` | Reports `any`, literal empty interfaces, and named types or aliases that resolve to empty interfaces in application code. |
| `lint/noerrortextresponse` | Reports error text in calls that write HTTP responses. |
| `lint/nohiddentestsignal` | Reports test skips and `time.Sleep` calls in Go test files. |
| `lint/nolocalfunclit` | Reports function literals stored in plain variables. |
| `lint/nonillogger` | Reports nil checks on `*slog.Logger` values. |
| `lint/nopanicvalue` | Reports uses of recovered panic values except discarding them, nil comparisons, and repeated panics. |
| `lint/nopartialrecordassert` | Reports testify `Contains` and `NotContains` checks on slices or arrays of structs in Go test files. |
| `lint/notestpackagevar` | Reports test code that writes package variables. |
| `lint/nourltext` | Reports HTTP URLs built by a nonconstant text join or a `fmt.Sprintf` format. |
| `lint/cmd/analyzers` | Runs all eleven analyzers on the service root and all packages under `internal/`. Its test runs each analyzer against its own test data. |

Stock `golangci-lint` checks all packages, including analyzer code. The module owns Task, lefthook, and the lint tools as Go tools. [Taskfile.yml](../Taskfile.yml) defines the commands. The `go` directive in `go.mod` sets the minimum required Go version. See [Git hooks](../../docs/architecture.md#git-hooks).

## HTTP API

The server registers `GET /api/health`. It returns HTTP `200 OK`, `Content-Type: application/json`, and `{"status":"reachable"}` with a final newline. The response confirms HTTP reachability. It does not check external services.

CORS middleware handles preflight requests. Request logging records the method, path, status, byte count, and duration. Start records also include the client address and User-Agent. Request logging does not record request or response bodies. It records that a panic occurred, then raises the panic again without logging its value.

## Runtime

[main.go](../main.go) selects local recovery or the HTTP service.
See the [JSON result contract](../../docs/git-recovery.md#json-result-contract) for local command startup, output, and exit rules.

The HTTP service uses the shell environment. It has no `.env` loader. [config.go](../internal/config/config.go) defines and validates backend settings.

- HTTP startup configures JSON slog logging and calls `config.Load()` before it creates telemetry clients.
- `run` passes the telemetry logger to `newServer`.
- `newServer` registers the health handler. It attaches request bindings before request logging, CORS, and routing. Error logs can use the validated browser IDs.
- `runHTTPServer` starts the HTTP server in a goroutine. It waits for a server result or context cancellation.
- The server uses a five-second read-header timeout. It performs a graceful shutdown on SIGINT or SIGTERM with a ten-second timeout.
- After the HTTP server stops, telemetry closes the PostHog client and the OpenTelemetry logger provider.
- [Dockerfile](../Dockerfile) builds and runs the service.

## Git recovery

[Capture](../internal/snapshot/capture.go) saves local changes and restores them before it returns success.
It temporarily changes the work tree and can leave a retained stash on failure.
A clean capture returns `effect: none` and `snapshot_id: null`, with no stored snapshot.
It still writes the result log.
See [recovery decisions](../../docs/product-decisions.md#recovery-decisions) for product intent.

### Storage and transfer

[Local configuration](../internal/config/config.go) selects the data directory.
Git recovery rejects a data directory inside the work tree or common Git directory, including paths through existing symlinks.
[Storage](../internal/snapshot/store.go) keeps one bundle at `git/snapshots/<uuid>.bundle` below the data directory.
The unsigned result log is `git/log.jsonl`.
The snapshot ID equals the capture attempt's `operation_id`.

The bundle contains `refs/actalog/snapshots/<uuid>` and its stash commit SHA.
Rollback requires an existing private ref to match that SHA.
If the ref is absent, rollback fetches it from the bundle.
A missing bundle returns `SNAPSHOT_NOT_FOUND`.
The bundle can require commits that the remote already had at capture time.
If fetch reports missing prerequisite commits, fetch them from the remote and retry.

Keep the bundle when moving a snapshot to a new clone.
Rollback does not require the old repository path or branch.
Private refs do not prevent an explicit push of those refs.

### Rollback limits

[Rollback](../internal/snapshot/rollback.go) applies saved changes on top of current state.
It never moves HEAD or switches branches.
It does not run reset or clean to prepare the work tree.
It does not force an overwrite of conflicting local work.
Native apply can update or remove a clean tracked file when the saved change requires it.
The agent or user must resolve conflicts.

| Outcome | Result |
| --- | --- |
| Apply succeeds | `ok: true`, `effect: completed`, if local logging also succeeds. |
| Git reports unmerged paths | `MERGE_CONFLICTS`, `effect: partial`, and the paths in `conflicts`. |
| Current files block apply | `LOCAL_CHANGES_WOULD_BE_OVERWRITTEN`. Other paths may already have changed. Inspect `effect` and the work tree. |
| Apply succeeds without restoring staging | `effect: completed`. The next message states that staged state was not restored. |

Other failures return `OPERATION_FAILED` unless they match a specific error code.
Rollback keeps the snapshot for later use.
It is not a full repository restore and does not restore files that were unchanged at capture time.
Use `git diff <stash-sha>` to compare the work tree with saved tracked content.
Inspect untracked files with `git status` as well.

### Supported repositories and safety

Git-ignored untracked files are never captured.
Normal Git ignore rules apply, including global excludes.
A tracked file remains in scope even if an ignore pattern matches its name.
Rollback refuses an overlap with existing ignored files before applying changes.

[Repository checks](../internal/snapshot/repository.go) require a non-bare repository with a work tree and an existing HEAD commit.
They reject active Git operations, unmerged entries, and settings or attributes that prevent byte preservation.
Supported file kinds are regular files, symlinks, and directories.
Git still uses repository, global, and system configuration.
Actalog does not disable all configuration or hooks.
Git subprocesses have time limits, but the complete operation has no single deadline.

The lock at `<common-git-dir>/actalog/operation.lock` coordinates Actalog operations across linked worktrees.
A crash can leave a stale lock that blocks later operations.
Confirm that no operation is active before removing it.
Stop other Git commands, editors, and file writers before capture or rollback.
The Actalog lock does not coordinate native Git or other writers.
Inspect successful results that contain `next.action`.

Capture and rollback are not crash-atomic.
A failure can leave a stash entry, a private ref, partial files, or a lock.
There is no snapshot cleanup, retention policy, signed log, or encryption in this implementation.
It does not promise file ownership, timestamps, ACLs, extended attributes, hard-link preservation, or every index flag and extension.

## JSON result contract

The [recovery package](../internal/recovery/recovery.go) defines the shared Git and Postgres result.
Local commands return one JSON result on stdout when stdout is writable.
The output keeps `<`, `>`, and `&` literal.

| Field | Meaning |
| --- | --- |
| `schema_version` | `1`. |
| `ok` | Whether the operation and required local logging succeeded. |
| `operation` | `git.snapshot`, `git.rollback`, `pg.snapshot`, `pg.rollback`, or `usage`. |
| `operation_id` | A new lowercase UUID v4 for this attempt. |
| `snapshot_id` | The snapshot ID, or `null` when no ID is assigned. An assigned ID alone does not prove that capture succeeded. |
| `effect` | `none`, `unknown`, `partial`, or `completed`. This describes the target effect, not log success. |
| `error` | `null`, or an object with `code` and `message`. |
| `conflicts` | An array of conflicted Git paths. Otherwise, `[]`. |
| `log` | `not_attempted`, `written`, or `failed`. |
| `next` | `null`, or an object with `action` and `message`. |

The CLI exits 0 when `ok` is true and 1 when it is false.
An output-write failure also exits 1.

Store directories use mode `0700`; snapshot files and logs use mode `0600`.
Store directory checks reject symlinks and other non-directories.
The result log must be a regular file, not a symlink.
Usage errors do not append a recovery log.
Some early Git failures also leave `log: not_attempted`.
Other failures, including preflight and lock failures, attempt to append a result.
A log failure sets `ok: false` even after `effect: completed`.
It preserves an existing error code and adds the log failure to the message.
If no earlier error exists, it returns `LOG_FAILED`.
Inspect completed or partial effects before retrying.

| Error code | Meaning | Usual next action |
| --- | --- | --- |
| `INVALID_INPUT` | Invalid arguments, snapshot ID, URL, or local configuration. | `correct_input` |
| `UNSUPPORTED_TARGET` | Unsupported repository state, Git settings, or Postgres target. | `inspect_state` |
| `SNAPSHOT_NOT_FOUND` | The Git bundle, Postgres record, or Postgres snapshot database is absent. | `inspect_state` |
| `LOCK_HELD` | Another Actalog Git operation holds the lock, or a stale lock remains. | `wait_for_lock` |
| `MERGE_CONFLICTS` | Git left unmerged paths. | `resolve_conflicts` |
| `LOCAL_CHANGES_WOULD_BE_OVERWRITTEN` | Current or ignored files block Git apply. | `inspect_state` |
| `OPERATION_FAILED` | Another operation, validation, or cleanup failure. | `inspect_state` |
| `LOG_FAILED` | Local logging failed after an otherwise successful operation. | `inspect_state` |

The next actions are `correct_input`, `inspect_state`, `wait_for_lock`, and `resolve_conflicts`.
Successful results can also request `inspect_state`.
Clients must branch on structured fields, not parse message text.
Clients must never execute `next.message`.
It is advice for inspection and can include target error text or a suggested command.

## Postgres recovery demo

[Postgres recovery](../internal/pgsnapshot/pgsnapshot.go) uses database copies on the same server.
It does not export a database backup to the local store.
Local records and unsigned logs live under the data directory's `postgres/` subdirectory.
A record is `<uuid>.json`; the log is `log.jsonl`.
The [shared store rules](../../docs/git-recovery.md#json-result-contract) apply to Postgres directories and the result log.
Records contain `id`, `time`, `host`, `port`, and `database`, but no credentials.
Rollback validates the record against the target host, port, and database.

[Target validation](../internal/pgsnapshot/target.go) requires a database name that starts with `actalog_demo_`.
It connects to the `postgres` maintenance database, not the target.
It rejects invalid URLs before connecting.
The URL must supply a host, user, and database.
Only `sslmode` is accepted in the URL query.
Its supported values are `disable` and `require`.
The default is `require`.

Before changing a target, recovery checks its database attributes.
It refuses a target owned by another role, a non-null database ACL, or database-level settings.
This includes role-specific settings for that database.
These checks cover attributes that the demo cannot restore.
They do not make the demo a general database backup system.

Snapshot disconnects target clients and copies the target to `actalog_snap_<uuid>`.
It creates that database with `ALLOW_CONNECTIONS false`.
It then saves the local record.
The snapshot ID equals the capture attempt's operation ID.

Rollback checks that the snapshot database exists.
It allows an absent target so a failed restore can be retried.
It disables connections to the snapshot and ends sessions on both databases.
It uses `DROP DATABASE IF EXISTS` for the target, then creates it from the snapshot template.
It retains the snapshot database for another rollback.
A failure after the drop can leave the target absent.
Rollback is not atomic and discards target changes made after capture.
New target connections can still race with recovery.
Each operation gives the connection and database work a 30-second context timeout.
Input and record validation run before that timeout starts.
Local result logging does not use that context.

The [demo script](../scripts/demo-postgres-undo.sh) uses the target `actalog_demo_fixture` in a temporary Docker container.
Its readiness probe uses TCP.
It checks row counts, content checksums, a trigger, a cascading foreign key, and repeat rollback.
It removes the container and temporary files on exit.
Use this workflow only for disposable demo data.

## PostHog telemetry

[telemetry.go](../internal/telemetry/telemetry.go) creates both telemetry clients at startup. Telemetry is on by default and requires a valid project token.

The runtime keeps stdout JSON logging at Info level and higher. Only records sent through `runtime.Logger` enter the remote log handlers. Those handlers send all log levels to PostHog Logs. They also send Error-level records and higher as exceptions. The global slog logger stays local. Export and event queue errors stay local to prevent an export loop.

Request bindings validate `X-POSTHOG-DISTINCT-ID` and `X-POSTHOG-SESSION-ID`. Each ID must contain only printable ASCII characters and have at most 200 bytes. Invalid or absent headers become empty IDs. They do not fail the request.

`newRecorder` remains a tested event adapter. It reads browser IDs from request bindings. An absent distinct ID skips the event. The runtime does not create or inject this adapter. The health handler does not emit product events. Events and exceptions disable person-profile creation. Exceptions use the service name when the distinct ID is absent. Exception text can include response-write errors.

Delivery is best effort. Each telemetry client has its own five-second shutdown limit.
