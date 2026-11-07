# Current frontend architecture

## Runtime

TanStack Start uses file-based routes. The index route renders `/` on each request. Its loader calls `getLandingPageData()` through a GET server function. The result contains the contact URL, privacy email, and public site origin. The landing does not request the backend health query.

The router creates the tRPC client and query context. It mounts `TRPCProvider` and connects TanStack Query to server rendering through `setupRouterSsrQueryIntegration`.

The root route supplies the document shell, head links, and not-found component. Its loader calls `getPostHogBrowserConfig()` through a GET server function. `RootComponent` mounts `PostHogProvider` when the loader returns a configuration. The provider owns SDK initialization. Explicit landing events use the same `posthog-js` singleton. See [analytics events and privacy](landing-analytics.md).

The root shows the TanStack Query and Router development panels only in development builds.

## Server boundaries

The `.server` module suffix marks server-only code. Other modules can enter the browser bundle, even when they contain a server callback. `getAppBindings()` uses `createServerOnlyFn` because its module lacks that suffix.

`appBindingsMiddleware` validates the environment before downstream code runs. It stores the parsed environment and clients in request-scoped `AsyncLocalStorage`. `getAppBindings()` reads that store. Both Ky clients use the validated backend URL.

The [environment schema](../src/shared/config/env/environment.mod.server.ts) is a discriminated union on `NODE_ENV`. It owns the rules and error messages. Production and test require a PostHog project token. Development has no PostHog configuration, so the root does not mount the provider. The schema checks the required URL schemes and email format. It normalizes the public site URL to its origin.

The root tRPC router registers only `products`. Its `getMessage` procedure requests relative `/api/health` through `httpClient`. It passes the request signal and validates the success body with Zod. Every outbound failure becomes a safe `BAD_GATEWAY` error.

`requestEarlyAccess` calls a public POST server function. Its handler reads the validated endpoint from request bindings and passes it to `saveEarlyAccess`. Both lazy-loaded forms use React Hook Form with the Zod schemas in `early-access-form.mod.ts`. The server store reuses those schemas and adds the empty-honeypot constraint. It rejects invalid input before making the sink request. The stored row omits the honeypot. Network and non-success HTTP responses return distinct failure results.

## Backend HTTP

| Client                  | Attempt timeout       | Total timeout | Retry policy                                                            |
| ----------------------- | --------------------- | ------------- | ----------------------------------------------------------------------- |
| Health `httpClient`     | 3000 ms               | 5000 ms       | One retry. Backoff and `Retry-After` caps are 250 ms. No timeout retry. |
| `telemetryHttpClient`   | 10 seconds            | 10 seconds    | No retries.                                                             |
| Early-access sink fetch | 5-second abort signal | Same request  | No retry loop.                                                          |

## Telemetry forwarding

The browser tRPC client imports the default `posthog-js` singleton. Before SDK initialization, it sends no PostHog headers. After initialization, it sends `X-POSTHOG-DISTINCT-ID` and `X-POSTHOG-SESSION-ID` from the SDK.

`telemetryHttpClient` copies those two incoming headers into a separate `Headers` value for each request. It does not copy other incoming headers. No current tRPC procedure uses this client. The health client does not forward these headers.

The first two Vercel rewrites send `/relay/static/*` and `/relay/array/*` to PostHog assets. The next sends other `/relay/*` requests to ingestion. These rewrites precede the frontend catch-all. Docker Compose does not define them. See the [analytics privacy reference](landing-analytics.md#privacy) for the region constraint. The frontend has no PostHog server SDK or browser Logs integration.

## Testing and tooling

[package.json](../package.json) owns commands and toolchain pins. The [lint plugin reference](../oxlint-plugin-actalog/README.md) records custom rules and static-check limits.

Vitest runs tooling and server tests in Node. Client tests run in happy-dom. Playwright drives the production Docker runtime. Its main project checks page behavior and accessibility. Its analytics project stubs `/relay` to inspect events without sending the dummy token to PostHog Cloud.

The CI workflow runs only lint and Vitest. Production builds and browser tests are local checks, not CI gates. The local browser suite does not prove successful external storage or Vercel relay routing. Health transport tests check the attempt timeout and retry count. They do not test the total timeout or either retry-delay cap.
