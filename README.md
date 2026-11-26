# Actalog

Actalog builds undo for AI agent actions, with a signed log of what happened.
See [product decisions](docs/product-decisions.md) for scope and [architecture](docs/architecture.md) for the current code.

## Demo

The demos do not need a secret or token.
Use the demos only with disposable data.

Both demos need Bash and Go (see [the Go version in `cli/go.mod`](cli/go.mod)).
The Git demo also needs Git.
The Postgres demo needs Docker installed and running.
Allow network access if Go must download modules or Docker must pull the Postgres image.

Run `go -C cli tool task demo` from the repository root.
See [Git recovery](cli/docs/architecture.md#git-recovery) for recovery limits.

Run `go -C cli tool task demo:postgres` for the Postgres demo.
See the [Postgres demo reference](cli/docs/architecture.md#postgres-recovery-demo) for details and limits.
