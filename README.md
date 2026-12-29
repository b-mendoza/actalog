# Actalog

Actalog aims to validate AI agent actions before they run, keep a signed log and offer undo when recovery is possible. The demos show recovery today.
See [product decisions](docs/product-decisions.md) for scope and [architecture](docs/architecture.md) for the current code.

## Demo

The demos do not need a secret or token.
Use the demos only with disposable data.

Both demos need Bash and Go (see [the Go version in `cli/go.mod`](cli/go.mod)).
The Git demo also needs Git.
The Postgres demo needs Docker installed and running.
Allow network access if Go must download modules or Docker must pull the Postgres image.

Run these commands from the repository root:

- Git: `go -C cli tool task demo`. See [Git recovery](cli/docs/architecture.md#git-recovery) for limits.
- Postgres: `go -C cli tool task demo:postgres`. See the [Postgres demo reference](cli/docs/architecture.md#postgres-recovery-demo) for limits.
