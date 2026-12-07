# Current frontend architecture

## Runtime

TanStack Start uses file-based routes. The index route renders `/` on each request. Its loader calls `getLandingPageData()` through a GET server function. The result contains the contact URL, privacy email, and public site origin. The landing does not request the backend health query.

The router creates the tRPC client and query context. It mounts `TRPCProvider` and connects TanStack Query to server rendering through `setupRouterSsrQueryIntegration`.

The root route supplies the document shell, head links, and not-found component. Its loader calls `getPostHogBrowserConfig()` through a GET server function. `RootComponent` mounts `PostHogProvider` when the loader returns a configuration. The provider owns SDK initialization. Explicit landing events use the same `posthog-js` singleton. See [analytics events and privacy](landing-analytics.md).

The root shows the TanStack Query and Router development panels only in development builds.

## Server boundaries

The `.server` module suffix marks server-only code. Other modules can enter the browser bundle, even when they contain a server callback. `getAppBindings()` uses `createServerOnlyFn` because its module lacks that suffix.

`appBindingsMiddleware` validates the environment before downstream code runs. It stores the parsed environment and health client in request-scoped `AsyncLocalStorage`. `getAppBindings()` reads that store. The Ky client uses the validated backend URL.

The [environment schema](../src/shared/config/env/environment.mod.server.ts) is a discriminated union on `NODE_ENV`. It owns the rules and error messages. Production and test require a PostHog project token. Development has no PostHog configuration, so the root does not mount the provider. The schema checks the required URL schemes and email format. It normalizes the public site URL to its origin.

The root tRPC router registers only `products`. Its `getMessage` procedure requests relative `/api/health` through `httpClient`. It passes the request signal and validates the success body with Zod. Every outbound failure becomes a safe `BAD_GATEWAY` error.

`requestEarlyAccess` calls a public POST server function. Its handler reads the validated endpoint from request bindings and passes it to `saveEarlyAccess`. Both lazy-loaded forms use React Hook Form with shared Zod schemas. The server store reuses those schemas and adds the empty-honeypot constraint. It rejects invalid input before making the sink request. The stored row omits the honeypot. Network and non-success HTTP responses return distinct failure results.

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

`eslint-config/policy.ts` defines the lint policy. `scripts/write-oxlintrc.ts` passes `policyConfigs` to `@oxlint/migrate` with `jsPlugins: false`. It adds the native JSX file-extension override for `.mod.tsx` source files and exempts routes. It replaces `.oxlintrc.json` with an atomic rename and keeps no backup.

Oxlint runs native rules only. ESLint runs JS plugin rules, including `actalog/*`, and the exceptions in `ESLINT_ONLY_RULES`. `eslint.config.ts` combines the policy with the Oxlint bridge. The bridge disables the ESLint copies of native rules. `eslint-config/oxlint-aliases.ts` also disables copies registered under aliases. Ownership tests check for overlap on every lintable file. Both tools report unused disable directives as errors. Oxlint does not apply ESLint disable directives.

The parity tool replays comparable upstream ESLint test cases under their original options for native Oxlint rules. It reports an edition skip when the ESLint verdict changes under `latest` or type-aware replay cannot check the edition. It reports a capture failure for case options that JSON cannot keep. It reports a scope skip when Oxlint does not select a fixture extension, or when a plain-JavaScript source mode changes the ESLint verdict. It also runs four focused `jsx-a11y/anchor-has-content` cases with the enabled frontend options. It counts findings only when case options match the frontend configuration, and it reports comparable rules with zero matching-option coverage. A confirmed Oxlint miss or false positive under those options moves the rule to `ESLINT_ONLY_RULES`. The tool enforces pinned upstream capture counts for the requested scope and aborts on hard Oxlint runner errors. The parity workflow runs separately from normal lint because it downloads the pinned test suites.

Core `no-restricted-syntax` holds only global bans. For file names, server syntax, test object types, Playwright configuration, and lint rule contracts, ESLint uses `actalog/*` selector rules. Each policy has its own rule ID, so a disable directive can waive one policy without waiving the others.

The custom rule fixtures run with type information in the Vitest `tooling` project. `lint:eslint` and `fix:eslint` use the metadata cache. CI restores the cache, but each checkout gives new file times, so CI lints every file again. A content cache would reuse results for unchanged files after a type change in a dependency. `lint:colocated-test` runs `require-colocated-test` without the cache on `src/**/*.test.{ts,tsx}` in each `pnpm lint`. The rule reads other files, but the cache checks only the linted file and its configuration.

The `zod-compiler` Vite plugin compiles exported Zod schemas at build time. It runs schema modules during the build to find them. Vitest does not load the plugin, so unit tests run plain Zod. The end-to-end suite runs the compiled build.

Vitest runs tooling and server tests in Node. Client tests run in happy-dom. Playwright drives the production Docker runtime. Its main project checks page behavior and accessibility. Its analytics project stubs `/relay` to inspect events without sending the dummy token to PostHog Cloud.

The CI workflow runs only lint and Vitest. Production builds and browser tests are local checks, not CI gates. The local browser suite does not prove successful external storage or Vercel relay routing. Health transport tests check the attempt timeout and retry count. They do not test the total timeout or either retry-delay cap.

## Open owner questions

- What exact CLI command and quickstart should the page show?
- What can the product restore today, rather than in the planned design?
- Where do snapshots live? What encrypts them? Who holds the signing key? What is the default retention?
- What does "signed log" mean in the shipped design?
- Is there an uncut demo video?
- What founder bio and design-partner terms are approved?
- Do the competitor descriptions and planned coverage rows still match the intended first release?
- Who owns hosting, Search Console, and the Open Graph image?
- Should a later hero experiment compare different copy?

## Launch warning

Before the early-access endpoint goes live, add a Vercel WAF rate-limit rule per IP address on the server function path. `submitEarlyAccess` is a public POST server function. CSRF checks and the honeypot do not rate-limit direct submissions. The build serves server functions under `/_serverFn/`. `submitEarlyAccess` is the only POST server function, so a rule on POST requests to that path covers it. See [Vercel WAF rate limiting](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting).
