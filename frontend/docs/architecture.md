# Current frontend architecture

## Runtime

TanStack Start uses file-based routes in `src/routes/`. The index route renders `/` on each request. It does not load the backend health query or mount tRPC or TanStack Query. The router has no query context. Development tools render only in development builds.

The index loader calls a GET server function. `getLandingPageData()` reads request bindings and returns browser-safe page data. Its analytics configuration contains the public token, authorized host, debug flag, and site environment. `LandingPage` passes that configuration to the lazy `LandingAnalyticsRuntime` through props. The runtime queues the visit event. `startLandingPostHog` schedules SDK startup after browser idle time.

The root route supplies the document shell, head links, and not-found component. It has no loader or analytics provider. See [page behavior](landing.md) and [analytics events and privacy](landing-analytics.md).

## Source layout

- `src/domains/landing/` contains the public page. `src/domains/products/` contains the backend health procedure.
- `src/shared/` contains cross-domain configuration, constants, libraries, middleware, and utilities.
- `src/routes/api/trpc.$.ts` exposes the tRPC endpoint.
- `src/tests/` contains setup and shared test helpers. Source tests sit beside their code. `e2e/` contains Playwright tests.
- `tsconfig.app.json` maps `#/` to `src/`. The router plugin generates `src/routeTree.gen.ts` during development and builds.

## Server boundaries

The `.server` module suffix marks server-only code. Other modules can enter the browser bundle, even when they contain a server callback. `getAppBindings()` uses `createServerOnlyFn` because its module lacks that suffix.

`appBindingsMiddleware` validates the environment before downstream code runs. It stores the parsed environment and clients in request-scoped `AsyncLocalStorage`. `getAppBindings()` reads that store. Both Ky clients use the validated backend URL.

The [environment schema](../src/shared/config/env/environment.mod.server.ts) is a discriminated union on `NODE_ENV`. It owns the rules and error messages. Each `NODE_ENV` value has its own object, and every variable in that object is required, non-empty, and trimmed. The `production` and `test` object includes `POSTHOG_PROJECT_TOKEN` and `POSTHOG_DEBUG`. The `development` object does not include them, so local development has no analytics configuration, and the page does not load the analytics runtime. Shape checks cover the URL schemes, email, and Boolean flag that the code needs. The schema normalizes the public site URL to its origin.

The root tRPC router registers only `products`. Its `getMessage` procedure requests relative `/api/health` through `httpClient`. It passes the request signal and validates the success body with Zod. Every outbound failure becomes a safe `BAD_GATEWAY` error.

`requestEarlyAccess` calls a public POST server function. Its handler reads the validated endpoint from request bindings and passes it to `saveEarlyAccess`. Both lazy-loaded forms use React Hook Form with the Zod schemas in `early-access-form.mod.ts`. The server store reuses those schemas and adds the empty-honeypot constraint. It rejects invalid input before making the sink request. The stored row omits the honeypot. Network and non-success HTTP responses return distinct failure results.

## Backend HTTP

| Client                  | Attempt timeout       | Total timeout | Retry policy                                                            |
| ----------------------- | --------------------- | ------------- | ----------------------------------------------------------------------- |
| Health `httpClient`     | 3000 ms               | 5000 ms       | One retry. Backoff and `Retry-After` caps are 250 ms. No timeout retry. |
| `telemetryHttpClient`   | 10 seconds            | 10 seconds    | No retries.                                                             |
| Early-access sink fetch | 5-second abort signal | Same request  | No retry loop.                                                          |

## Telemetry forwarding

No app code creates the browser tRPC client or mounts `TRPCProvider`. The client runtime imports the default `posthog-js` singleton. After SDK initialization, it sends `X-POSTHOG-DISTINCT-ID` and `X-POSTHOG-SESSION-ID` when those APIs work. Cookieless mode can omit the session ID. Before initialization, it sends neither header.

`telemetryHttpClient` copies those two incoming headers into a separate `Headers` value for each request. It does not copy other incoming headers. No current tRPC procedure uses this client. The health client does not forward these headers.

The first two Vercel rewrites send `/relay/static/*` and `/relay/array/*` to PostHog assets. The next sends other `/relay/*` requests to ingestion. These rewrites precede the frontend catch-all. Docker Compose does not define them. See the [analytics privacy reference](landing-analytics.md#privacy) for the region constraint. The frontend has no PostHog server SDK or browser Logs integration.

## Testing and tooling

[package.json](../package.json) owns commands and toolchain pins. `eslint.config.ts` owns preset order, the Oxlint bridge, parser root, and rule groups. Topic modules under `eslint-config/` import their own plugins. The [lint plugin reference](../oxlint-plugin-actalog/README.md) records custom rules and static-check limits.

Vitest has three projects. `tooling` runs ESLint configuration tests in Node. `server` runs server tests in Node without a setup file. `client` runs other source tests in happy-dom with `src/tests/setup-test-environment.ts`.

Tests cover health failure mapping, request cancellation, header isolation, forms, landing data, SDK idle startup and cleanup, and analytics privacy. Health transport tests check the attempt timeout and retry count. They do not test the total timeout or either retry-delay cap.

`playwright.config.ts` defines `main` and `analytics`. The main project includes canonical metadata, robots, and sitemap checks. It also checks that preview capture stays off. The analytics project checks relay events and server-side submission validation. Axe and browser interaction tests cover themes, narrow widths, forced colors, form errors, focus, keyboard table scrolling, honeypot visibility, horizontal overflow, and 404 output.

Browser tests run locally against the production Dockerfile's runtime image. `compose.e2e.yaml` builds one image and runs two services with separate environments. The lifecycle scripts in [package.json](../package.json) start them, run Playwright, and remove them. See the [end-to-end convention](conventions.md#tests) for ownership and network isolation.

The CI workflow runs only lint and Vitest. Production builds and browser tests are local checks, not CI gates. The local browser suite does not prove successful external storage or Vercel relay routing.
