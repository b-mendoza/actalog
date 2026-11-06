# Git recovery

[Git capture](../cli/internal/snapshot/capture.go) saves local changes with native Git stash objects, private refs, and bundles.
This file describes the current code.
See [product decisions](product-decisions.md#recovery-decisions) for intent and [planned design](design.md) for future work.

## Saved state

[Capture](../cli/internal/snapshot/capture.go) uses this sequence:

1. Read the current index entries and work-tree state.
2. Run `git stash push --include-untracked` with the message `actalog snapshot <uuid>`.
3. Find the new stash commit by its exact message.
4. Retain the commit under `refs/actalog/snapshots/<uuid>`.
5. Apply the commit back with `git stash apply --index`.
6. Check that index entries and work-tree bytes match the state before capture.
7. Save the bundle and JSON record in the data directory.
8. Find the stash entry by its commit SHA and drop it after a second SHA check.

The state check includes staged object IDs and modes.
It also includes file bytes, executable bits, symlink targets, and missing paths.
It does not compare the raw index file or preserve every index flag and extension.
Capture temporarily removes local changes while Git creates the stash.
If apply or verification fails, inspect the retained stash before further changes.

A clean repository produces a record with `stash_commit: null`.
It needs no private ref or bundle.
Rollback of that record succeeds with `effect: none` and leaves the repository unchanged.

## Storage and identity

[Local configuration](../cli/internal/config/config.go) selects the data directory through `ACTALOG_DATA_DIR`.
The default is `${HOME}/.local/share/actalog`.
The path must be absolute.
Git recovery rejects a data directory inside the work tree or common Git directory.
The check resolves existing symlinks in the path.

[Storage](../cli/internal/snapshot/store.go) uses these paths below the data directory:

- `git/snapshots/<uuid>/record.json`
- `git/snapshots/<uuid>/snapshot.bundle`, when the snapshot has a stash commit
- `git/log.jsonl`, for the unsigned local result log

The record fields are `version`, `id`, `time`, `repo_path`, `head`, `branch`, and `stash_commit`.
The record version is `1`.
Time uses UTC in RFC 3339 format.
`branch` holds the full local branch ref or `detached`.
The random lowercase UUID v4 is the snapshot ID.
It also identifies the private ref and bundle directory.
The snapshot ID equals the capture attempt's `operation_id`.
It is not the stash commit SHA.
Rollback checks that the private ref resolves to the record's `stash_commit`.

The bundle includes the private ref and excludes history reachable from remote-tracking refs.
It can therefore require commits that the remote already had at capture time.
If the private ref is absent, rollback verifies and imports the bundle.
This supports recovery in a new clone with the same data directory.
If verification reports missing prerequisite commits, fetch those commits from the remote and retry.
Rollback does not require the old repository path or saved branch to match the current repository.

The bundle and record stay outside the project, so project deletion does not delete them.
Keep both files when moving a snapshot.
Records and bundles use file mode `0600`.
See the [shared result contract](#json-result-contract) for directory and log rules.
Private refs do not prevent an explicit push of those refs.

## Rollback

[Rollback](../cli/internal/snapshot/rollback.go) applies the saved changes on top of the current state.
It first tries `git stash apply --index <stash_commit>`.
It never moves HEAD or switches to the saved branch.
It does not run reset or clean to prepare the work tree.
It does not force an overwrite of conflicting local work.

Native apply can update or remove a clean tracked file when the saved change requires it.
Thus, rollback is not a promise that every existing file stays unchanged.
Git reports conflicts instead of forcing the saved state over conflicting work.
The agent or user must resolve those conflicts.

| Outcome | Result |
| --- | --- |
| Apply succeeds | `ok: true`, `effect: completed`. |
| Git reports unmerged paths | `MERGE_CONFLICTS`, `effect: partial`, and the paths in `conflicts`. |
| Current files block apply | `LOCAL_CHANGES_WOULD_BE_OVERWRITTEN`. Other paths may already have changed. Inspect `effect` and the work tree. |
| Git asks to retry without `--index` | Retry with `git stash apply <stash_commit>`. On success, report `effect: completed` and state that staged state was not restored. |

The retry applies only when Git reports `conflicts in index. try without --index`.
Other failures return `OPERATION_FAILED` unless they match a specific error code.
Rollback keeps the snapshot for later use.

Rollback is not a full repository restore.
It does not restore files that were unchanged at snapshot time.
Use `git diff <stash_commit>` to compare the current work tree with the saved tracked content.
Inspect untracked files with `git status` as well.

## Scope and preflight checks

Git-ignored untracked files are never captured.
The normal Git ignore rules apply, including global excludes.
A tracked file remains tracked even if an ignore pattern matches its name.
Before apply, rollback checks existing ignored files against paths in the stash and its first two parents.
It refuses an overlap with `LOCAL_CHANGES_WOULD_BE_OVERWRITTEN` before applying files.

The repository must be non-bare and have a work tree and an existing HEAD commit.
Linked worktrees use their common Git directory for the operation lock.
[Preflight](../cli/internal/snapshot/repository.go) rejects these active-state markers in the selected Git directory:

- `MERGE_HEAD`, `CHERRY_PICK_HEAD`, `REVERT_HEAD`, and `REBASE_HEAD`
- `rebase-apply`, `rebase-merge`, and `sequencer`
- `BISECT_START` and `index.lock`

It also rejects unmerged index entries.
It rejects enabled `core.autocrlf` and disabled `core.symlinks`.
For tracked and non-ignored untracked paths, it rejects active byte-changing attributes.
These attributes are `filter`, `working-tree-encoding`, `ident`, `text`, `eol`, and `crlf`.
Attribute values `unset` and `unspecified` are allowed.
The state reader rejects file kinds other than regular files, symlinks, and directories.

Git runs with normal repository, global, and system configuration.
The wrapper removes selected inherited Git path overrides and uses the C locale.
It supplies the `Actalog` author identity without requiring a user identity.
It does not disable all configuration or hooks.
Each Git subprocess has a 30-second timeout and a two-second wait limit after cancellation.
There is no single timeout for the complete Git operation.

## Lock and failure limits

The exclusive `O_EXCL` lock is `<common-git-dir>/actalog/operation.lock`.
It coordinates Actalog Git operations across linked worktrees.
Normal cleanup removes the lock.
A crash can leave it behind and block later operations.
Confirm that no operation is active before removing a stale lock.

Stop other Git commands, editors, and file writers before capture or rollback.
The Actalog lock does not coordinate native Git or other writers.
The final stash SHA check and `git stash drop` are separate commands.
A concurrent native stash writer can change the list between them.
The drop is not atomic, so stash-list preservation requires no concurrent stash writes.
A drop failure leaves the saved snapshot valid and returns `next.action: inspect_state`.
It can leave an extra stash entry even when `ok` is true.

There is no crash-atomic guarantee for capture or rollback.
A failure can leave a stash entry, a private ref, partial files, or a lock.
Temporary-file writes, renames, and directory syncs protect individual store writes.
They do not make the full operation atomic.
There is no snapshot cleanup, retention policy, signed log, or encryption in this implementation.
It does not promise file ownership, timestamps, ACLs, extended attributes, or hard-link preservation.

## JSON result contract

The [recovery package](../cli/internal/recovery/recovery.go) owns `Result`, `CommandError`, and `Next` for Git and Postgres.
It also owns result creation with `New`, ID validation with `ValidID`, and failure mapping with `Fail`.
[Command dispatch](../cli/main.go) alone encodes local command results on stdout and selects their exit code.
It keeps `<`, `>`, and `&` literal in the JSON output.
Local commands return one JSON result when stdout is writable.
They use `config.LoadLocal()` without loading HTTP settings or creating telemetry clients.
Only an empty argument list starts HTTP.
An unknown top-level command returns a usage result without loading configuration.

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

`recovery.Finish` writes the local result log for both recovery packages.
The shared store code creates missing parent directories with mode `0700`.
Before each log write, it checks the data directory and then the store directory below it.
It checks each of these directories with `Lstat` and sets its mode to `0700`.
It refuses symlinks and other non-directories at those paths.
The log must be a regular file, not a symlink.
Log writes set mode `0600`, sync the file, and sync the store directory.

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
| `SNAPSHOT_NOT_FOUND` | The record or Postgres snapshot database is absent. | `inspect_state` |
| `LOCK_HELD` | Another Actalog Git operation holds the lock, or a stale lock remains. | `wait_for_lock` |
| `MERGE_CONFLICTS` | Git left unmerged paths. | `resolve_conflicts` |
| `LOCAL_CHANGES_WOULD_BE_OVERWRITTEN` | Current or ignored files block Git apply. | `inspect_state` |
| `OPERATION_FAILED` | Another operation, validation, or cleanup failure. | `inspect_state` |
| `LOG_FAILED` | Local logging failed after an otherwise successful operation. | `inspect_state` |

The next actions are `correct_input`, `inspect_state`, `wait_for_lock`, and `resolve_conflicts`.
Successful results can also request `inspect_state`.
Clients must branch on structured fields, not parse message text.
Clients must not execute `next.message`.
It is advice for inspection and can include target error text or a suggested command.
