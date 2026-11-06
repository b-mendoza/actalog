# Current frontend architecture

> **Factual reference.** This file describes the current state of the code. Update it when the code changes. The code is the source of truth. If this document and the code disagree, the code wins.

## Runtime

TanStack Start uses file-based routes in `src/routes/`. The index route renders `/` on each request. It does not load the backend health query or mount tRPC or TanStack Query. The router has no query context. Development tools render only in development builds.

The index loader calls a GET server function. `getLandingPageData()` reads request bindings and returns browser-safe page data. It builds `analytics` with the public token, authorized host, debug flag, hero variant, and site environment. `LandingPage` passes that configuration to the lazy `LandingAnalyticsRuntime` through props. The runtime queues the visit event and starts `posthog-js` after browser idle time. `startLandingPostHog` owns the SDK options in `landing-analytics-client.mod.ts`.

The root route supplies the document shell, head links, theme script, and not-found component. It has no loader or analytics provider. See [page behavior and budget](landing.md) and [analytics events, capture rules, and privacy](landing-analytics.md).

## Source layout

- `src/domains/landing/` contains the public page. `products/` contains the backend health procedure.
- `src/shared/` contains cross-domain configuration, constants, libraries, middleware, and utilities.
- `src/routes/api/` contains API routes. The tRPC endpoint is `api/trpc.$.ts`.
- `src/tests/` contains setup and shared test helpers. Render helpers are under `utils/renderers/`. Source tests sit beside their code. `e2e/` contains Playwright tests.
- `tsconfig.app.json` maps `#/` to `src/`. The router plugin generates `src/routeTree.gen.ts` during development and builds. There is no separate generation script.

## Server boundaries

The `.server` module suffix marks server-only code. Other modules can enter the browser bundle, even when they contain a server callback. `getAppBindings()` uses `createServerOnlyFn` because its module lacks that suffix.

`appBindingsMiddleware` validates the environment before downstream code runs. It stores settings and clients in request-scoped `AsyncLocalStorage`. `getAppBindings()` reads that store. Both Ky clients use the validated backend URL. The [environment schema](../src/shared/config/env/environment.mod.server.ts) owns the settings contract.

The root tRPC router registers only `products`. Its `getMessage` procedure requests relative `/api/health` through `httpClient`. It passes the request signal and validates the success body with Zod. Every outbound failure becomes a safe `BAD_GATEWAY` error.

`requestEarlyAccess` calls a public POST server function. Its handler imports `early-access-store.mod.server.ts`. That module owns the input schema, its derived input type, validation, and the sink request. It rejects invalid input before reading bindings. It omits the honeypot from the stored row. A missing endpoint returns `unavailable`; network and non-success HTTP responses return distinct failure results.

## Backend HTTP

| Client                  | Attempt timeout       | Total timeout | Retry policy                                                            |
| ----------------------- | --------------------- | ------------- | ----------------------------------------------------------------------- |
| Health `httpClient`     | 3000 ms               | 5000 ms       | One retry. Backoff and `Retry-After` caps are 250 ms. No timeout retry. |
| `telemetryHttpClient`   | 10 seconds            | 10 seconds    | No retries.                                                             |
| Early-access sink fetch | 5-second abort signal | Same request  | No retry loop.                                                          |

The backend URL schema accepts only HTTP and HTTPS. The early-access endpoint schema accepts HTTPS or an empty value.

## Telemetry forwarding

No app code creates the browser tRPC client or mounts `TRPCProvider`. Only `client-runtime.mod.test.ts` creates one. The client does not import `posthog-js`. It reads the exported `posthogBrowser.instance` holder for each request. After SDK initialization, it sends `X-POSTHOG-DISTINCT-ID` and `X-POSTHOG-SESSION-ID` when those APIs work. Cookieless mode can omit the session ID. Before initialization, it sends neither header.

`telemetryHttpClient` copies those two incoming headers into a separate `Headers` value for each request. It does not copy other incoming headers. No current tRPC procedure uses this client. The health client does not forward these headers.

The Go request bindings validate the two PostHog headers. Missing or invalid values become empty IDs. Request bindings carry only these IDs. Error logs use them for PostHog exceptions. The retained `NewRecorder` adapter can use them for events. The runtime does not create this adapter. The health handler does not emit product events.

The first two Vercel rewrites send `/relay/static/*` and `/relay/array/*` to PostHog assets. The next sends other `/relay/*` requests to ingestion. These rewrites precede the frontend catch-all. Docker Compose does not define them. The [analytics privacy reference](landing-analytics.md#privacy-settings-in-code) records the region and paired migration requirement. The frontend has no PostHog server SDK or browser Logs integration.

## Testing and tooling

[package.json](../package.json) owns commands and toolchain pins. The lint command runs ESLint, Oxlint, TypeScript, Knip, oxfmt, and React Doctor. React Doctor scans the full frontend with configured ignores. Its telemetry, scoring, and supply-chain scan are off. Warnings and errors fail its check. These settings do not disable application telemetry. The cleanup scripts use only Node built-ins and can run before dependency installation.

`eslint.config.ts` owns preset order, the Oxlint bridge, parser root, and rule groups. Topic modules under `eslint-config/` import their own plugins. The [lint plugin reference](../oxlint-plugin-actalog/README.md) records custom rules and static-check limits.

Vitest has three projects. `tooling` runs ESLint configuration tests in Node. `server` runs `src/**/*.server.test.ts` in Node without a setup file. `client` runs other source tests in happy-dom with `src/tests/setup-test-environment.ts`. Unit network tests use per-file MSW servers. Direct fetch fakes remain where tests need exact errors, timer behavior, or browser tRPC adapters.

Tests cover health failure mapping, request cancellation, header isolation, landing data, SDK idle startup and cleanup, and analytics privacy. Health transport tests check the attempt timeout and retry count. They do not test the total timeout or either retry-delay cap.

`playwright.config.ts` defines `main`, `unavailable`, `indexable`, and `analytics` projects. They use default Chromium with list and HTML reporters. The config does not start servers. Run `pnpm run build`, then `pnpm run preview:e2e`, then `pnpm run test:e2e`. `scripts/start-e2e-previews.ts` starts four previews with distinct runtime environments and waits until each one answers. It starts all four even when Playwright selects one project. The script owns ports and environment values. Each port matches one project `baseURL`. Every preview sets `BACKEND_URL` for request validation; the landing tests do not call Go.

The main project checks preview capture stays off with a dummy token. The unavailable project checks hidden forms and keyboard scrolling. The indexable project checks canonical metadata. The analytics project checks relay events and server-side submission validation. Only that project stubs `/relay`. Axe tests cover light, dark, narrow widths, forced colors, form errors, interactive states, and 404 output. Browser tests also check theme bootstrap, blocked storage, focus, honeypot visibility, and horizontal overflow.

The CI quality job runs lint and unit tests. One e2e job builds the landing, starts `preview:e2e` in the background, and runs all four Playwright projects. A separate `vercel-build` job builds with `VERCEL=1` and no `BACKEND_URL`.

The Nitro `compiled` hook in `vite.config.ts` runs `checkLandingBundle` for both normal and Vercel builds. It uses the active output directories, not build metadata timestamps. The [landing budget definition](landing.md#first-javascript-budget) describes its asset set and limits.
