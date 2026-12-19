# Current frontend architecture

## Runtime

TanStack Start uses file-based routes. The index route renders `/` on each request. Its loader calls `getLandingPageData()` through a GET server function. The result contains the contact URL, privacy email, public site origin, and `heroExperimentArmed`. The landing page does not request the backend health query.

The landing page server-renders the default two-timeline comparison, static headings, and local fragment links (`#waitlist`, `#partners`, and `#security`) instead of the unused `contactUrl` destination. `LANDING_HERO_EXPERIMENT_ARMED` defaults to `false` in deployed environments and stays `false` in development. When `heroExperimentArmed` is `false`, the hero renders the approved blueprint illustration directly with no client flag read or exposure event. When `heroExperimentArmed` is `true`, the client evaluates `landing-hero-graphic-v1` through the `posthog-js` singleton inside a shared hero slot and falls back to the blueprint illustration on unavailable flags or after 1,200 ms. To return to immediate off rendering, set `LANDING_HERO_EXPERIMENT_ARMED` to `false` and redeploy.

The router creates the tRPC client and query context. It mounts `TRPCProvider` and connects TanStack Query to server rendering through `setupRouterSsrQueryIntegration`.

The root route supplies the document shell, head links, and not-found component. Its loader calls `getPostHogBrowserConfig()` through a GET server function. `RootComponent` mounts `PostHogProvider` when the loader returns a configuration. The provider owns SDK initialization. Explicit landing events use the same `posthog-js` singleton. See [analytics events and privacy](landing-analytics.md).

The root shows the TanStack Query and Router development panels only in development builds.

## Server boundaries

The `.server` module suffix marks server-only code. Other modules can enter the browser bundle, even when they contain a server callback. `getAppBindings()` uses `createServerOnlyFn` because its module lacks that suffix.

`appBindingsMiddleware` validates the environment before downstream code runs. It stores the parsed environment and health client in request-scoped `AsyncLocalStorage`. `getAppBindings()` reads that store. The Ky client uses the validated backend URL.

The [environment schema](../src/shared/config/env/environment.mod.server.ts) is a discriminated union on `NODE_ENV`. It owns the rules and error messages. Production and test require a PostHog project token and accept optional `LANDING_HERO_EXPERIMENT_ARMED` (`"true"` or `"false"`, defaulting to `false`). Development has no PostHog or experiment configuration, so the root does not mount the provider and the hero experiment stays off. The schema checks the required URL schemes and email format. It normalizes the public site URL to its origin.

The root tRPC router registers only `products`. Its `getMessage` procedure requests relative `/api/health` through `httpClient`. It passes the request signal and validates the success body with Zod. Every outbound failure becomes a safe `BAD_GATEWAY` error.

`requestEarlyAccess` calls a public POST server function. Its handler reads the validated endpoint from request bindings and passes it to `saveEarlyAccess`. Both lazy-loaded forms use React Hook Form with shared Zod schemas. Each form sits inside its own `Suspense` boundary with a no-script fallback that shows the JavaScript notice and privacy email on cold responses when scripting is disabled. The design-partner form sits inside the local `#partners` disclosure. The shared `earlyAccessInputSchema` extends the form schemas with an empty-honeypot check. The server store validates against it and rejects invalid input before making the sink request. The stored row omits the honeypot. Network and non-success HTTP responses return distinct failure results.

During a save and after success, form fields stay `readOnly` and the submit control stays `aria-disabled`. Failed saves allow a retry. Completion moves focus to the status output. Each form gives the configured privacy email as the contact for removal requests.

## Backend HTTP

See [request limits](nfr/runtime.md#request-limits) for the health client and early-access sink.

## Telemetry forwarding

The browser tRPC client imports the default `posthog-js` singleton. Before SDK initialization, it sends no PostHog headers. After initialization, it sends `X-POSTHOG-DISTINCT-ID` and `X-POSTHOG-SESSION-ID` from the SDK.

The health client does not forward these headers.

The first two Vercel rewrites send `/relay/static/*` and `/relay/array/*` to PostHog assets. The next sends other `/relay/*` requests to ingestion. These rewrites precede the frontend catch-all. Docker Compose does not define them. See the [analytics privacy reference](landing-analytics.md#privacy) for the region constraint. The frontend has no PostHog server SDK or browser Logs integration.

## Testing and tooling

[package.json](../package.json) owns commands and toolchain pins. The [lint plugin reference](../eslint-plugin-actalog/README.md) records custom rules and static-check limits.

The [ESLint policy](../eslint-config/policy.ts) feeds both linters. After a policy change, run `pnpm run generate:oxlintrc` in the frontend directory. The [ESLint bridge](../eslint.config.ts) disables native rules and aliases that Oxlint owns. Record confirmed parity exceptions in [ESLint-only rules](../eslint-config/eslint-only-rules.json).

The [parity workflow](../../.github/workflows/frontend-oxlint-parity.yaml) runs separately from normal lint because it downloads pinned upstream test suites.

`lint:eslint` and `fix:eslint` use the metadata cache. CI restores the cache, but each checkout gives new file times, so CI lints every file again. A content cache would reuse results for unchanged files after a type change in a dependency. For the uncached exception, see [plugin limits](../eslint-plugin-actalog/README.md#known-limitations). Keep only setup and shared helpers in `src/tests/`. Regenerate `src/routeTree.gen.ts` after route changes. Put tooling discovery patterns in [the shared test list](../eslint-config/tooling-test-files.json) so Vitest and ESLint select the same tooling tests.

Vitest has three test sets. The shared tooling test list selects the tooling tests. Under `src/`, the `.server.test.ts` suffix selects server tests, and other `.test.ts` and `.test.tsx` files are client tests.

The `zod-compiler` Vite plugin compiles exported Zod schemas at build time. It runs schema modules during the build to find them. Vitest does not load the plugin, so unit tests run plain Zod. The end-to-end suite runs the compiled build.

Vitest runs tooling and server tests in Node. Client tests run in happy-dom. Playwright drives the production Docker runtime. Its main project checks the default-off landing page behavior and accessibility on port 3000. Its analytics project runs against the armed server on port 3001 and stubs `/relay` to inspect events without sending the dummy token to PostHog Cloud.

The CI workflow runs only lint and Vitest. Production builds and browser tests are local checks, not CI gates. The local browser suite does not prove successful external storage or Vercel relay routing. Health transport tests check the attempt timeout and retry count. They do not test the total timeout or either retry-delay cap.

Before launch, check the [public submission requirement](nfr/runtime.md#public-submissions).
