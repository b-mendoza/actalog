# Current backend architecture

The Go backend runs recovery commands, a private capture owner and one HTTP health route. `dispatch_main.go` defines the route and logs response-write errors.

## Internal package layout

| Package      | Responsibility                                                                                                              |
| ------------ | --------------------------------------------------------------------------------------------------------------------------- |
| `httpx`      | Provides CORS and request logging middleware.                                                                               |
| `bindings`   | Validates browser analytics headers. Attaches browser IDs to each request context.                                          |
| `telemetry`  | Connects events, slog exceptions, and OpenTelemetry logs to PostHog US Cloud. Owns the clients and bounds shutdown waits.   |
| `config`     | `LoadHealth()` loads and validates HTTP and PostHog settings. `LoadDataDir()` loads and validates the local data directory. |
| `snapshot`   | Runs [Git recovery](#git-recovery).                                                                                         |
| `pgsnapshot` | Runs the [Postgres recovery demo](#postgres-recovery-demo).                                                                 |
| `recovery`   | Owns the shared [JSON result model and local result log](#json-result-contract).                                            |
| `capture`    | Implements the [provisional relay contract](capture-contract.md), private Unix transport and owner-only bbolt storage.      |

## Tooling layout

[Taskfile.yml](../Taskfile.yml) defines the commands.
The [analyzer entry point](../lint/cmd/analyzers/main.go) registers the custom checks.
See [Git hooks](../../docs/architecture.md#git-hooks) for repository hooks.
The [disposable SQLite trace probe](../scripts/sqlite-probe/README.md) is a second Go module with its own [`go.mod`](../scripts/sqlite-probe/go.mod).
The Taskfile commands do not select it. The [backend CI workflow](../../.github/workflows/backend-checks.yaml) vets and tests it in separate steps. The probe tests build the command.

## HTTP API

The server registers `GET /api/health`. It returns HTTP `200 OK`, `Content-Type: application/json`, and `{"status":"reachable"}` with a final newline. The response confirms HTTP reachability. It does not check external services.

CORS middleware handles preflight requests. Start and completion records include method and path. Start adds client address and User-Agent. Completion adds status, byte count and duration. Request logging does not record request or response bodies. It records that a panic occurred. It does not log the panic value. It then panics with `http.ErrAbortHandler`.

## Runtime

[Dispatch](../dispatch_main.go) checks `--capture-owner` first. The [private target](../capture_main.go) requires one directory argument and inherited owner and transition locks on descriptors 3 and 4. It sets the Go soft memory limit and runs the relay without health or recovery configuration, HTTP, telemetry or a JSON result. It returns 0 on success and 1 on failure.

[dispatch_main.go](../dispatch_main.go) starts HTTP and calls the telemetry factory only for `serve` with no extra arguments. [main.go](../main.go) holds only `main()`, which supplies that factory for every command.
`runLocal` returns a usage result before it loads configuration for an empty argument list, unknown top-level commands, or extra `serve` arguments.
For `snapshot`, `rollback`, and `pg`, it loads the local data directory with `config.LoadDataDir()`.
`runCommand` then parses flags and runs the command.
Invalid command names, flags, or argument counts use one usage message.
Recovery commands ignore health credentials and port settings. They do not create telemetry clients or start HTTP.

The CLI uses the shell environment. It has no `.env` loader.
`runHealth` calls `config.LoadHealth()` before it creates telemetry clients.
It passes the validated port to `newServer`.
Local storage settings do not affect health startup.
Request bindings precede request logging, CORS, and routing, so error logs can use validated browser IDs.
The service handles SIGINT and SIGTERM with a bounded graceful shutdown.
It closes telemetry after the HTTP server stops.
[Dockerfile](../Dockerfile) builds the service and fixes its entrypoint to `serve`. Other container commands require an entrypoint override.
[Dockerfile.test](../Dockerfile.test) defines the Linux test environment and checks tagged test files with the production Go image. The verification task runs tests in this environment with the race detector and with an init process to reap orphan processes.

## Git recovery

[Capture](../internal/snapshot/capture.go) saves local changes and restores them before it returns success.
It temporarily changes the work tree and can leave a retained stash on failure.
A clean capture returns `effect: none` and `snapshot_id: null`, with no stored snapshot.
See [recovery requirements](nfr/requirements.md#recovery) and [CLI decisions](adr/).

### Storage and transfer

[Local configuration](../internal/config/config.go) selects the data directory.
Git recovery requires an absolute data directory. Both commands check the cleaned store path before they use it. Rollback checks the path before bundle lookup. Snapshot checks it before stash work. Above the data directory, the CLI checks each symlink target one component at a time. It refuses a dangling link. It refuses a route that enters the work tree or the common Git directory, even if the route later leaves it. The kernel must resolve each ancestor link to the directory found by the check. The CLI uses the original link path for the next lookup. The check permits at most 40 symlink hops. A lower kernel limit takes precedence. The CLI checks the data directory, `git`, and `git/snapshots` at their configured paths. Each entry must be absent or be a directory. None may be a symlink. The CLI compares each existing directory with both protected roots by file identity. Below a missing component, every longer prefix must also be missing. The check does not reserve the path. A store directory can change between the check and its use. The check does not detect a mount, such as a Linux bind mount, that exposes a directory strictly inside the work tree or the common Git directory at another path. It still refuses a mount of a protected directory itself because the mounted directory has the same identity. On macOS, it does not detect a `/dev/fd/<n>` path if descriptor `<n>` is open on a protected directory or on a directory inside one. The Git child process runs in the work tree, where a path can name a different file. The Git child process writes each bundle to a file that the CLI opened in the checked bundle directory, and it does not receive that path. Rollback resolves each symlink in the bundle path, confirms that the resolved path names the same file, and gives Git the resolved path. Git opens that path after the check. Rollback does not detect a bundle file that changes between the check and the time that Git opens the path.
[Storage](../internal/snapshot/store.go) keeps one bundle at `git/snapshots/<uuid>.bundle` below the data directory.
The unsigned result log is `git/log.jsonl`.
The snapshot ID equals the capture attempt's `operation_id`.

The bundle contains `refs/actalog/snapshots/<uuid>` and its stash commit SHA.
Rollback requires an existing private ref to match that SHA.
If the ref is absent, rollback fetches it from the bundle.
After the store check passes, rollback checks the snapshot ID and looks up the bundle before Git preflight and lock acquisition.
The bundle can require commits that were reachable from local remote-tracking refs at capture time.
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

| Outcome                                  | Result                                                                                                          |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Apply succeeds                           | `ok: true`, `effect: completed`, if local logging and lock release also succeed.                                |
| Git reports unmerged paths               | `MERGE_CONFLICTS`, `effect: partial`, and the paths in `conflicts`.                                             |
| Current files block apply                | `LOCAL_CHANGES_WOULD_BE_OVERWRITTEN`. Other paths may already have changed. Inspect `effect` and the work tree. |
| Apply succeeds without restoring staging | `effect: completed`. The next message states that staged state was not restored.                                |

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
Actalog takes the lock before stash changes, ref updates, fetch, apply, or bundle writes.
The preflight diff runs before the lock and can refresh index stat data.
Once a command takes the lock, it attempts to append its result before it releases the lock, even if the append fails.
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
Recovery and usage return one JSON result on writable stdout. These unsigned local operation results are not the planned [hosted audit log](../../docs/design.md#signed-log).
The output keeps `<`, `>`, and `&` literal.

| Field            | Meaning                                                                                                        |
| ---------------- | -------------------------------------------------------------------------------------------------------------- |
| `schema_version` | `1`.                                                                                                           |
| `ok`             | Whether the operation, required local logging, and required cleanup succeeded.                                 |
| `operation`      | `git.snapshot`, `git.rollback`, `pg.snapshot`, `pg.rollback`, or `usage`.                                      |
| `operation_id`   | A new lowercase UUID v4 for this attempt.                                                                      |
| `snapshot_id`    | The snapshot ID, or `null` when no ID is assigned. An assigned ID alone does not prove that capture succeeded. |
| `effect`         | `none`, `unknown`, `partial`, or `completed`. This describes the target effect, not log success.               |
| `error`          | `null`, or an object with `code` and `message`.                                                                |
| `conflicts`      | An array of conflicted Git paths. Otherwise, `[]`.                                                             |
| `log`            | `not_attempted`, `written`, or `failed`.                                                                       |
| `next`           | `null`, or an object with `action` and `message`.                                                              |

Each Git rollback result includes the caller's exact canonical snapshot ID, even if the repository cannot open or the store check fails.
If the ID is invalid, `snapshot_id` is `null`.

The CLI exits 0 when `ok` is true and 1 when it is false.
An output-write failure also exits 1.

Store directories use mode `0700`; snapshot files and logs use mode `0600`.
Store directory writers reject a symlink or other non-directory at the final component.
Before either Git command changes the repository, it also checks all three store directory entries.
The result log must be a regular file, not a symlink.
Usage errors do not append a recovery log.
Git `snapshot` and `rollback` return `log: not_attempted` and write no recovery file if the repository cannot open or the store check fails.
An invalid Git store directory returns `INVALID_INPUT`, `effect: none`, and `log: not_attempted`.
After both checks pass, each command attempts to append its result exactly once, whether it succeeds or fails.
This includes rollback ID and bundle errors, preflight refusals, and lock acquisition failures.
A successful append sets `log: written`.
A failed append sets `log: failed`.
A log failure sets `ok: false` even after `effect: completed`.
It preserves an existing error code and adds the log failure to the message.
If no earlier error exists, it returns `LOG_FAILED`.
If Git lock release fails, Actalog sets `ok: false` in the returned result.
It adds the release error to `error.message`.
It keeps the current `error.code` or uses `OPERATION_FAILED` if there is no code.
It does not change `effect`, `log`, or `snapshot_id`.
It does not rewrite the log entry.
Inspect completed or partial effects before retrying.

| Error code                           | Meaning                                                                   | Usual next action   |
| ------------------------------------ | ------------------------------------------------------------------------- | ------------------- |
| `INVALID_INPUT`                      | Invalid arguments, snapshot ID, URL, or configuration.                    | `correct_input`     |
| `UNSUPPORTED_TARGET`                 | Unsupported repository state, Git settings, or Postgres target.           | `inspect_state`     |
| `SNAPSHOT_NOT_FOUND`                 | The Git bundle, Postgres record, or Postgres snapshot database is absent. | `inspect_state`     |
| `LOCK_HELD`                          | Another Actalog Git operation holds the lock, or a stale lock remains.    | `wait_for_lock`     |
| `MERGE_CONFLICTS`                    | Git left unmerged paths.                                                  | `resolve_conflicts` |
| `LOCAL_CHANGES_WOULD_BE_OVERWRITTEN` | Current or ignored files block Git apply.                                 | `inspect_state`     |
| `OPERATION_FAILED`                   | Another operation, validation, or cleanup failure.                        | `inspect_state`     |
| `LOG_FAILED`                         | Local logging failed after an otherwise successful operation.             | `inspect_state`     |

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
Records contain no credentials.
Rollback requires the record to match the target host, port, and database.
The [shared result contract](#json-result-contract) also defines store and log rules.

[Target validation](../internal/pgsnapshot/target.go) requires a database name that starts with `actalog_demo_`.
Recovery connects to the `postgres` maintenance database, not the target. It sets connection fields explicitly so driver environment defaults cannot select a different database.
It rejects invalid URLs before connecting.
A `postgres` or `postgresql` URL must supply a host, user, and database, with no fragment.
Only `sslmode` is accepted in the URL query.
Its supported values are `disable` and `require`; the default is `require`.
The host is not restricted to loopback.

Recovery refuses a target owned by another role, a non-null database ACL, or database-level settings.
This includes role-specific settings for that database.
Recovery also refuses a finite connection limit, disallowed connections, or a template database.
These checks cover attributes that the demo cannot restore.
They do not make the demo a general database backup system.

Recovery disconnects database clients and retains snapshot databases named `actalog_snap_<uuid>`.
Rollback replaces the target and discards changes made after capture.
It is not atomic, and a failure can leave the target absent.
An absent target does not prevent a retry.
The snapshot remains available for another rollback.
New target connections can still race with recovery.
The demo does not coordinate concurrent operations.
Run Postgres snapshot and rollback operations on one target one at a time.
Use the [demo script](../scripts/demo-postgres-undo.sh) only for disposable demo data.

## PostHog telemetry

The production factory is the `newTelemetry` function literal in `main()` in [main.go](../main.go). It installs the OpenTelemetry error handler.
It calls `telemetry.New` in [telemetry.go](../internal/telemetry/telemetry.go) to create both telemetry clients.
Health telemetry requires a valid project token.

The runtime keeps stdout JSON logging at Info level and higher. Only records sent through `runtime.Logger` enter the remote log handlers. Those handlers send all log levels to PostHog Logs. They also send Error-level records and higher as exceptions. The global slog logger stays local. Export and event queue errors stay local to prevent an export loop.

Request bindings validate `X-POSTHOG-DISTINCT-ID` and `X-POSTHOG-SESSION-ID`. Each ID must contain only printable ASCII characters and have at most 200 bytes. Invalid or absent headers become empty IDs. They do not fail the request.

`newRecorder` remains a tested event adapter. It reads browser IDs from request bindings. An absent distinct ID skips the event. The runtime does not create or inject this adapter. The health handler does not emit product events. Events and exceptions disable person-profile creation. Exceptions use the service name when the distinct ID is absent. Exception text can include response-write errors.

Delivery is best effort. Each telemetry client has its own five-second shutdown limit.
