# Actalog

Actalog builds undo for AI agent actions, with a signed log of what happened.
See [product decisions](docs/product-decisions.md) for scope and [architecture](docs/architecture.md) for the current code.

## Demo

The demos do not need a secret or token.
Local commands do not create telemetry clients or start HTTP.

Run `go -C cli tool task demo` from the repository root.
See [Git recovery](cli/docs/architecture.md#git-recovery) for recovery limits.

Run `go -C cli tool task demo:postgres` for the Postgres demo. Docker must be running.
See the [Postgres demo reference](cli/docs/architecture.md#postgres-recovery-demo) for details and limits.

Use the Postgres demo only for disposable data.
