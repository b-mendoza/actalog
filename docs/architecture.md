# Repository architecture

> **Factual reference.** This file describes the current code. Update it when the code changes. The code is the source of truth.

## Layout

| Path | Contents |
| --- | --- |
| `cli/` | Go module `bedrock`. It runs an HTTP health endpoint and sends telemetry. It has its own `AGENTS.md`. |
| `frontend/` | TypeScript and React service with TanStack Start and Vite. It has its own `AGENTS.md`. `pnpm` manages its dependencies. |
| `archive/` | Product intent and requirements. These files do not describe implemented behavior. |
| `docs/` | Shared documentation. General guides are under `docs/agent/`. |
| `docker-compose.yml` | Local configuration for the backend and frontend services. |

## Worktree setup

`scripts/setup-worktree.sh` installs frontend dependencies from the lockfile. It downloads the modules and Go tools declared by `cli/go.mod`. It requires `pnpm` and `go` on PATH.

The script finds the main checkout through the Git common directory. It copies `cli/.env` and `frontend/.env` from that checkout when the source file exists and the worktree lacks it. It does not print the file contents. It does not copy the main checkout's old Go-service environment file after the directory rename.

The script then installs Git hooks through the Go module. Git hooks use the shared Git directory. This step also changes the hooks for the main checkout and other worktrees. Hook installation fails when `core.hooksPath` is set.

Cursor reads `.cursor/worktrees.json`. On Unix it runs the setup script.

`t3.json` declares worktree mode and the setup action. T3 Code keeps a separate copy of imported actions. Changes to `t3.json` need a matching update to those imported actions.

## Service integration

The Go service registers `GET /api/health`. It returns HTTP `200`, a JSON content type, and `{"status":"reachable"}` with a final newline. This response checks HTTP reachability. It does not check external services. The server retains request logging, CORS, PostHog events and exceptions, and OpenTelemetry log export.

The frontend index route shows a Bedrock placeholder and the health status. It starts an optional query without blocking navigation. A `Suspense` boundary shows the loading state.

The root tRPC router registers only `products`. Its `getMessage` procedure calls `/api/health` through the request-scoped `httpClient`. The procedure passes the request signal and validates the response with Zod. It maps an outbound failure to a safe `BAD_GATEWAY` error.

The frontend middleware validates its environment settings before downstream code runs. It creates `httpClient` and `telemetryHttpClient` for each request. Both clients use the validated `BACKEND_URL`. `getAppBindings()` returns these clients and the public PostHog project token.

Vercel supplies `BACKEND_URL` through the `backend` service binding. That service builds from `cli/`. Docker Compose also builds the `backend` service from `cli/` and reads `cli/.env`. The frontend reads its own environment file for local configuration.

## Telemetry forwarding

The root loader supplies the public PostHog token and browser options. Production browser code uses PostHog through `/relay`. Development builds skip browser analytics initialization.

The browser tRPC client reads the current PostHog IDs for each request. After SDK initialization, it sends `X-POSTHOG-DISTINCT-ID` and `X-POSTHOG-SESSION-ID`. Before initialization, it sends neither header.

`telemetryHttpClient` copies those two incoming headers into a separate header value for each request. It does not copy other incoming headers. No current tRPC procedure uses this client. The health client does not forward these headers.

The Go request bindings validate the two PostHog headers. Missing or invalid values become empty IDs. The health handler does not emit product events. The retained telemetry code can use the validated IDs for events and error logs.

The first two Vercel rewrites send `/relay/static/*` and `/relay/array/*` to PostHog US Cloud assets. The next rewrite sends other `/relay/*` requests to PostHog US Cloud ingestion. These rewrites precede the frontend catch-all. Docker Compose does not define these rewrites.

## Service references

- The [Go agent guide](../cli/AGENTS.md) links to its practices and conventions.
- The [Go architecture reference](../cli/docs/architecture.md) describes runtime wiring and telemetry.
- The [frontend agent guide](../frontend/AGENTS.md) links to its practices and conventions.
- The [frontend architecture reference](../frontend/docs/architecture.md) describes the health probe and browser analytics.
