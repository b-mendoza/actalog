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

Run these commands from the repository root:

- Git: `go -C cli tool task demo`. See [Git recovery](cli/docs/architecture.md#git-recovery) for limits.
- Postgres: `go -C cli tool task demo:postgres`. See the [Postgres demo reference](cli/docs/architecture.md#postgres-recovery-demo) for limits.

## Setup for pull requests

Pull request authors add media to a secret gist with Git. See [pull request evidence](docs/conventions.md#pull-request-evidence).
Git needs a login for the gist host.
Log in to the GitHub CLI with `gh auth login`.
Then run `gh auth setup-git`.
That command changes your global Git settings.
Git then uses the GitHub CLI login for HTTPS to GitHub and to gists.
