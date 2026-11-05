# Repository architecture

> **Factual reference.** This file describes the current code. Update it when the code changes. The code is the source of truth.

## Layout

| Path | Contents |
| --- | --- |
| `cli/` | Go module `actalog`. It runs an HTTP health endpoint and sends telemetry. It has its own `AGENTS.md`. |
| `frontend/` | TypeScript and React service with TanStack Start and Vite. It has its own `AGENTS.md`. `pnpm` manages its dependencies. |
| [Product decisions](product-decisions.md), [planned design](design.md), and [hot-swap database demo](hot-swap-database-demo.md) | Product intent, scope, decisions, planned technical requirements, and a planned local demo. These files do not describe implemented behavior. |
| `docs/` | Shared documentation. General guides are under `docs/agent/`. |
| `docker-compose.yml` | Local configuration for the backend and frontend services. |

## Worktree setup

`scripts/setup-worktree.sh` runs `frontend/scripts/setup-node.sh`. The frontend script runs the standalone `pnpm` installer when `pnpm` on PATH is missing, has an invalid version, or has a major version below 12. `pnpm` then reads `frontend/package.json` and installs the pinned `pnpm` and Node.js versions. The frontend script installs dependencies with `pnpm install --frozen-lockfile`. `go` must be on PATH. The script also runs `go -C cli mod download`. This command downloads all modules in `cli/go.mod`, including the Go tools, into the Go module cache. Later Go commands can then run without network access, for example in an agent sandbox. Run the script from the repository root with `bash scripts/setup-worktree.sh`.

The script finds the main checkout through the Git common directory. It copies `cli/.env` and `frontend/.env` from that checkout when the source file exists and the worktree lacks it. It does not print the file contents. It does not copy the main checkout's old Go-service environment file after the directory rename.

The script then installs Git hooks with `go -C cli tool task hooks:install`. Git hooks live in the shared Git directory, so this step also updates the hooks for the main checkout and every other worktree. The step fails for a non-default local `core.hooksPath` or any global `core.hooksPath`.

Cursor reads `.cursor/worktrees.json`. On Unix it runs the setup script.

`t3.json` declares worktree mode and the setup action. T3 Code keeps a separate copy of imported actions. Changes to `t3.json` need a matching update to those imported actions.

## Git hooks

`lefthook.yml` defines the Git hook jobs. `cli/go.mod` owns lefthook as a Go tool. Git hooks run `scripts/lefthook` from the repository root. The script builds lefthook with `go -C cli tool -n lefthook` and runs it from that root. It exits 1 when `go` fails.

The pre-push job rejects merge commits that the push would add. It excludes history that the destination remote already has through its advertised tips and, for a named remote, its remote-tracking refs. It allows tags and branch deletions.

`scripts/test-reject-merge-commits.sh` tests the hook with pushes to temporary bare repositories. No CI job or Task runs it.

## Service integration

The Go service registers `GET /api/health`. It returns HTTP `200`, a JSON content type, and `{"status":"reachable"}` with a final newline. This response checks HTTP reachability. It does not check external services. The server retains request logging, CORS, PostHog exceptions, and OpenTelemetry log export. The tested PostHog event adapter has no runtime caller.

The frontend index route shows an Actalog placeholder and the health status. It starts an optional query without blocking navigation. A `Suspense` boundary shows the loading state.

The root tRPC router registers only `products`. Its `getMessage` procedure calls `/api/health` through the request-scoped `httpClient`. The procedure passes the request signal and validates the response with Zod. It maps an outbound failure to a safe `BAD_GATEWAY` error.

The frontend middleware validates its environment settings before downstream code runs. It creates `httpClient` and `telemetryHttpClient` for each request. Both clients use the validated `BACKEND_URL`. `getAppBindings()` returns these clients and the public PostHog project token.

Vercel supplies `BACKEND_URL` through the `backend` service binding. That service builds from `cli/`. Docker Compose also builds the `backend` service from `cli/` and reads `cli/.env`. The frontend reads its own environment file for local configuration.

## Telemetry forwarding

The root loader supplies the public PostHog token and browser options. Production browser code uses PostHog through `/relay`. Development builds skip browser analytics initialization.

The browser tRPC client reads the current PostHog IDs for each request. After SDK initialization, it sends `X-POSTHOG-DISTINCT-ID` and `X-POSTHOG-SESSION-ID`. Before initialization, it sends neither header.

`telemetryHttpClient` copies those two incoming headers into a separate header value for each request. It does not copy other incoming headers. No current tRPC procedure uses this client. The health client does not forward these headers.

The Go request bindings validate the two PostHog headers. Missing or invalid values become empty IDs. Request bindings carry only these IDs. Error logs use them for PostHog exceptions. The retained `NewRecorder` adapter can use them for events. The runtime does not create this adapter. The health handler does not emit product events.

The first two Vercel rewrites send `/relay/static/*` and `/relay/array/*` to PostHog US Cloud assets. The next rewrite sends other `/relay/*` requests to PostHog US Cloud ingestion. These rewrites precede the frontend catch-all. Docker Compose does not define these rewrites.

## Service references

- The [Go agent guide](../cli/AGENTS.md) links to its practices and conventions.
- The [Go architecture reference](../cli/docs/architecture.md) describes runtime wiring and telemetry.
- The [frontend agent guide](../frontend/AGENTS.md) links to its practices and conventions.
- The [frontend architecture reference](../frontend/docs/architecture.md) describes the health probe and browser analytics.
