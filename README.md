# Actalog

Actalog builds undo for AI agent actions, with a signed log of what happened.
See [product decisions](docs/product-decisions.md) for scope and [architecture](docs/architecture.md) for the current code.

## Demo

Run `go -C cli tool task demo` from the repository root.
The demo builds the CLI and creates a temporary Git repository.
It saves staged, unstaged, and non-ignored untracked changes with a native Git stash.
It retains a private ref, an external bundle, and a JSON record.
The script then discards those changes in its temporary repository.
Rollback applies the snapshot without moving HEAD.
The script checks file bytes, staged changes, and the user's stash list.
A successful run ends with `PASS`.

[Git recovery](docs/git-recovery.md) describes the current method and its limits.
Rollback reports conflicts instead of forcing an overwrite of conflicting work.
It does not restore files that were unchanged when the snapshot was taken.
Git-ignored untracked files stay outside capture.
The local data directory keeps snapshots outside the project.
Remote storage is [planned](docs/design.md#remote-snapshot-storage), not built.

Run `go -C cli tool task demo:postgres` for the Postgres demo. Docker must be running.
It waits for a TCP readiness probe, then seeds `actalog_demo_fixture`.
It copies the database, deletes data, and restores from the copy.
It checks row counts, content checksums, a trigger, a foreign key, and repeat rollback.
The script removes its container and temporary files.
A successful run ends with `PASS`.

Use this only for disposable demo data.
The [Postgres demo](cli/docs/architecture.md#postgres-recovery-demo) accepts only target names that start with `actalog_demo_`.
It refuses another owner, database-level settings, and a non-null database ACL.
Rollback disconnects clients and replaces the target database.
It discards changes made after capture.
