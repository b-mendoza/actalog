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

`requestEarlyAccess` calls a public POST server function. Its handler reads the validated endpoint from request bindings and passes it to `saveEarlyAccess`. Both lazy-loaded forms use React Hook Form with shared Zod schemas. Each form sits inside its own `Suspense` boundary with a no-script fallback that shows the JavaScript notice and privacy email on cold responses when scripting is disabled. The design-partner form sits inside the local `#partners` disclosure. The server store reuses those schemas and adds the empty-honeypot constraint. It rejects invalid input before making the sink request. The stored row omits the honeypot. Network and non-success HTTP responses return distinct failure results.

During a save and after success, form fields stay `readOnly` and the submit control stays `aria-disabled`. Failed saves allow a retry. Completion moves focus to the status output. Each form gives the configured privacy email as the contact for removal requests.

## Backend HTTP

| Client                  | Attempt timeout       | Total timeout | Retry policy                                                            |
| ----------------------- | --------------------- | ------------- | ----------------------------------------------------------------------- |
| Health `httpClient`     | 3000 ms               | 5000 ms       | One retry. Backoff and `Retry-After` caps are 250 ms. No timeout retry. |
| Early-access sink fetch | 5-second abort signal | Same request  | No retry loop.                                                          |

## Telemetry forwarding

The browser tRPC client imports the default `posthog-js` singleton. Before SDK initialization, it sends no PostHog headers. After initialization, it sends `X-POSTHOG-DISTINCT-ID` and `X-POSTHOG-SESSION-ID` from the SDK.

The health client does not forward these headers.

The first two Vercel rewrites send `/relay/static/*` and `/relay/array/*` to PostHog assets. The next sends other `/relay/*` requests to ingestion. These rewrites precede the frontend catch-all. Docker Compose does not define them. See the [analytics privacy reference](landing-analytics.md#privacy) for the region constraint. The frontend has no PostHog server SDK or browser Logs integration.

## Testing and tooling

[package.json](../package.json) owns commands and toolchain pins. The [lint plugin reference](../eslint-plugin-actalog/README.md) records custom rules and static-check limits.

ESLint and the Oxlint generator both read `eslint-config/policy.ts`. The generator migrates native rules. It removes the IDs in `eslint-config/eslint-only-rules.json`. It adds a native JSX file-extension check with an exemption for routes. It atomically replaces `.oxlintrc.json`. The ESLint bridge reads that file. The bridge disables the ESLint copies of the native rules and their aliases. The ownership tests check the files that ESLint selects.

The parity tool replays comparable upstream ESLint test cases under their original options for native Oxlint rules. It skips cases when the ESLint verdict changes under `latest` or type-aware replay cannot check the edition. It skips case options that JSON cannot keep. It skips cases when Oxlint does not select a fixture extension, or when a plain-JavaScript source mode changes the ESLint verdict. It also runs four focused `jsx-a11y/anchor-has-content` cases with the enabled frontend options. It counts findings only when case options match the frontend configuration. The CLI prints counted misses, counted false positives, pinned-count drops, stale accepted-difference entries, and the count of comparable rules with zero matching-option coverage. The tool enforces pinned upstream capture counts for every plugin and aborts on hard Oxlint runner errors. The parity workflow runs separately from normal lint because it downloads the pinned test suites.

The custom rule fixtures run with type information in the Vitest `tooling` project. `lint:eslint` and `fix:eslint` use the metadata cache. CI restores the cache, but each checkout gives new file times, so CI lints every file again. A content cache would reuse results for unchanged files after a type change in a dependency. `lint:colocated-test` runs `require-colocated-test` without the cache on `src/**/*.test.{ts,tsx}` in each `pnpm lint`. The rule reads other files, but the cache checks only the linted file and its configuration.

The `zod-compiler` Vite plugin compiles exported Zod schemas at build time. It runs schema modules during the build to find them. Vitest does not load the plugin, so unit tests run plain Zod. The end-to-end suite runs the compiled build.

Vitest runs tooling and server tests in Node. Client tests run in happy-dom. Playwright drives the production Docker runtime. Its main project checks the default-off landing page behavior and accessibility on port 3000. Its analytics project runs against the armed server on port 3001 and stubs `/relay` to inspect events without sending the dummy token to PostHog Cloud.

The CI workflow runs only lint and Vitest. Production builds and browser tests are local checks, not CI gates. The local browser suite does not prove successful external storage or Vercel relay routing. Health transport tests check the attempt timeout and retry count. They do not test the total timeout or either retry-delay cap.

## Open owner questions

- What exact CLI command, release timing, and quickstart should the page show?
- What recovery coverage will the product support beyond local Git snapshots, and what will encrypt or set retention for snapshots?
- Who holds the signing key, and how will users verify the signed log?
- Is there an uncut demo video?
- What design-partner terms are approved?
- Who owns hosting, Search Console, and the Open Graph image?
- What consent policy and eligible production traffic rules apply before arming the hero experiment?

## Launch warning

Before the early-access endpoint goes live, add a Vercel WAF rate-limit rule per IP address on the server function path. `submitEarlyAccess` is a public POST server function. CSRF checks and the honeypot do not rate-limit direct submissions. The build serves server functions under `/_serverFn/`. `submitEarlyAccess` is the only POST server function, so a rule on POST requests to that path covers it. See [Vercel WAF rate limiting](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting).
