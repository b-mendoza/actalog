# Repository architecture

> **Factual reference.** This file describes the current code. Update it when the code changes. The code is the source of truth.

The two services are the [Go backend in `cli/`](../cli/docs/architecture.md) and the [frontend in `frontend/`](../frontend/docs/architecture.md).

## Worktree setup

[`scripts/setup-worktree.sh`](../scripts/setup-worktree.sh) is the setup entry point. It copies `cli/.env` and `frontend/.env` from the main checkout when the source exists and the worktree lacks it. It does not print their contents.

The setup script installs Git hooks in the shared Git directory. This also updates hooks for the main checkout and every worktree. The step fails for a non-default local `core.hooksPath` or any global `core.hooksPath`.

Cursor uses [`.cursor/worktrees.json`](../.cursor/worktrees.json) to run setup on Unix. [`t3.json`](../t3.json) declares worktree mode and setup. T3 Code keeps a separate copy of imported actions. Changes to `t3.json` need a matching update to those actions.

## Git hooks

[`lefthook.yml`](../lefthook.yml) defines the Git hook jobs. They use [`scripts/lefthook`](../scripts/lefthook) to run from the repository root. The [pre-push script](../.lefthook/pre-push/reject-merge-commits) rejects pushes that add merge commits.

[`scripts/test-reject-merge-commits.sh`](../scripts/test-reject-merge-commits.sh) tests the hook with pushes to temporary bare repositories. No CI job or Task runs it.

## Service integration

The frontend's `products.getMessage` calls the Go backend's `/api/health`. The [backend HTTP API](../cli/docs/architecture.md#http-api) and [frontend backend HTTP reference](../frontend/docs/architecture.md#backend-http) describe each side of this call.

[Vercel](../vercel.json) supplies `BACKEND_URL` through the `backend` service binding. Vercel and [Docker Compose](../docker-compose.yml) build the backend from `cli/`. The local services use separate environment files.

Vercel routes `/relay/*` to PostHog US Cloud. [`vercel.json`](../vercel.json) defines route precedence and destinations. Docker Compose has no such relay.
