# Current repository architecture

The two services are the [Go backend in `cli/`](../cli/docs/architecture.md) and the [frontend in `frontend/`](../frontend/docs/architecture.md).

## Worktree setup

[Worktree setup](../scripts/setup-worktree.sh) runs [frontend setup](../frontend/scripts/setup-node.sh), downloads Go modules and copies `cli/.env` and `frontend/.env` from the main checkout only when available and absent at the destination. It prints the copied names, not their contents.

It then installs Git hooks in the shared Git directory for all worktrees. Check local and global `core.hooksPath` overrides if installation fails.

Cursor uses [`.cursor/worktrees.json`](../.cursor/worktrees.json) to run setup on Unix. [`t3.json`](../t3.json) declares worktree mode and setup. T3 Code keeps a separate copy of imported actions. Changes to `t3.json` need a matching update to those actions.

## Git hooks

[`lefthook.yml`](../lefthook.yml) defines the Git hook jobs. They use [`scripts/lefthook`](../scripts/lefthook) to run from the repository root. The [pre-push script](../.lefthook/pre-push/reject-merge-commits) rejects pushes that add merge commits.

## Service integration

The frontend's `products.getMessage` calls the Go backend's `/api/health`. The [backend HTTP API](../cli/docs/architecture.md#http-api) and [frontend backend HTTP reference](../frontend/docs/architecture.md#backend-http) describe each side of this call.

[Vercel](../vercel.json) supplies `BACKEND_URL` through the `backend` service binding. Vercel and [Docker Compose](../docker-compose.yml) build the backend from `cli/`. The local services use separate environment files.

Vercel routes `/relay/*` to PostHog US Cloud. [`vercel.json`](../vercel.json) defines route precedence and destinations. Docker Compose has no such relay.
