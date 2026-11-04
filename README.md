# Actalog

Actalog builds undo for AI agent actions, with a signed log of what happened.
See [product decisions](docs/product-decisions.md) for scope and [architecture](docs/architecture.md) for the current code.

## Demo

Run `go -C cli tool task demo` from the repository root.
The demo builds the CLI and creates a temporary Git repository.
It saves staged and unstaged work, deletes files, and moves HEAD.
It then restores the saved state and checks the result.
A successful run ends with `PASS`. This is a local demo, not the full recovery contract.

Run `go -C cli tool task demo:postgres` for the Postgres demo. Docker must be running.
It seeds a temporary database, copies it, deletes data, and restores the copy.
It checks row counts, content checksums, a trigger, a foreign key, and repeat rollback.
The script removes its container and temporary files. A successful run ends with `PASS`.
Use this only for local demos. Rollback disconnects clients and replaces the target database.
