# Git recovery

The [snapshot package](../cli/internal/snapshot/snapshot.go) captures and restores local Git state without using the stash.
This file describes the current implementation, not the full recovery contract.
Local commands return JSON without starting HTTP or PostHog clients.
They exit with code 0 on success or code 1 on failure.

## Saved state

[Capture](../cli/internal/snapshot/capture.go) creates a state commit with the saved HEAD as its parent.
Its root tree contains `index` and `worktree` trees and an `include_ignored` blob.
The hidden ref `refs/actalog/snapshots/<id>` retains that commit and its objects.
The JSON record is `.git/actalog/snapshots/<id>.json`.
Its fields are `id`, `repo_path`, `time`, `head`, `branch`, `state_ref`, and `state_commit`.
`branch` holds the full local branch ref or `detached`.
Selections live only in the state commit's `include_ignored` blob, as paths with a `directory` flag.
The snapshot ID equals the capture attempt's operation ID.

Capture copies the live index before `write-tree`; it does not write the live index.
The index tree saves staged content, not every byte or flag of the original index.
[Raw file capture](../cli/internal/snapshot/repository.go) uses `hash-object --no-filters`.
Restore reads each saved file with `cat-file blob`, without checkout filters.
The work-tree tree saves file bytes, executable modes, and symlink targets.
HEAD, staged content, and work-tree content can each contain a different version.
Rollback keeps the snapshot for later use.

## Scope and checks

Capture combines HEAD paths with `ls-files` cached and other paths under `--exclude-standard`.
It also adds explicitly selected ignored paths.
Repository-root `actalog.yaml` supplies the `snapshot.include_ignored` list.
Each `--include-ignored` flag adds a literal path to a replacement list for that capture.
Without the flag, capture uses the YAML list. It parses YAML even with a replacement list.
A selected directory includes descendants; a selected file or symlink includes only that path.
Git runs without global or system configuration, inherited path overrides, hooks, or lazy fetches.

The repository must have a real `.git` directory and an existing HEAD commit.
Preflight rejects listed operation markers, `index.lock`, `HEAD.lock`, and `info/grafts`.
[Rollback](../cli/internal/snapshot/rollback.go) checks the ID, repository identity, direct snapshot ref, commit, parent, and object types.
It checks the saved branch, work-tree paths, duplicate entries, blob IDs, file modes, and saved selections.
It reads saved work-tree blobs and checks destinations before it changes HEAD or files.
It rejects symlink parents and a directory at a file destination.
Rollback restores the saved branch or detached HEAD, files, and a rebuilt index.
It removes current in-scope files absent from the saved work-tree tree.

## Lock, log, and results

The exclusive `O_EXCL` lock file is `.git/actalog/operation.lock`.
Normal completion removes it. A crash can leave it behind and block later operations.
Stop other Git commands, editors, and writers before capture or rollback.
The lock coordinates these CLI operations only.
The unsigned log is `.git/actalog/log.jsonl`; failures before lock acquisition do not append it.
Result fields are `ok`, `operation`, `operation_id`, `snapshot_id`, `effect`, `error`, `log`, and `next`.
Effects are `none`, `unknown`, `partial`, or `completed`; the log outcome is separate.
A log failure after a completed change returns an error that says the change took effect.
Inspect that state and repair log access instead of repeating the change blindly.

## Not built

- Frozen ignore rules. Rollback computes removal scope with current HEAD, index, and ignore rules.
- Index format, extension, flag, and version validation or preservation.
- Non-UTF-8 path support. The path validator rejects these paths.
- Full repository-layout, ref-lock, and saved-index-blob checks before writes.
- Directory and case-collision planning beyond rejection of a directory at a file path.
- Universal no-follow file operations or protection against concurrent path changes.
- An OS-released operation lock, signed records, or a signed log.
- Crash-atomic restore, snapshot cleanup, retention controls, or encryption.
- File ownership, timestamps, ACLs, extended attributes, or hard-link preservation.

Secrets in captured ignored files stay in local Git objects without encryption.
Private refs do not prevent an explicit push of those refs.
Recovery needs both the local record and the retained Git objects.
