# Actalog

Actalog builds undo for AI agent actions, with a signed log of what happened.
See [product decisions](docs/product-decisions.md) for scope and [architecture](docs/architecture.md) for the current code.

## Demo

Both demos require a valid `POSTHOG_PROJECT_TOKEN` in the caller's environment.
The CLI uses the same configuration loader for local commands and HTTP.
Local commands do not create telemetry clients or start HTTP.

Run `go -C cli tool task demo` from the repository root.
See [Git recovery](cli/docs/architecture.md#git-recovery) for recovery limits.

Run `go -C cli tool task demo:postgres` for the Postgres demo. Docker must be running.
See the [Postgres demo reference](cli/docs/architecture.md#postgres-recovery-demo) for details and limits.

Use the Postgres demo only for disposable data.
