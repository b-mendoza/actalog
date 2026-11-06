# Actalog

Actalog builds undo for AI agent actions, with a signed log of what happened.
See [product decisions](docs/product-decisions.md) for scope and [architecture](docs/architecture.md) for the current code.

## Demo

Run `go -C cli tool task demo` from the repository root.
The Git demo saves changes, discards them, and checks the restored state in a temporary repository.
See [Git recovery](cli/docs/architecture.md#git-recovery) for recovery limits.

Run `go -C cli tool task demo:postgres` for the Postgres demo. Docker must be running.
The demo copies a database, deletes data, and checks the restored content and behavior.
See the [Postgres demo reference](cli/docs/architecture.md#postgres-recovery-demo) for details and limits.

Use the Postgres demo only for disposable data.
Target database names must start with `actalog_demo_`.
Rollback replaces the target database and discards changes made after capture.
