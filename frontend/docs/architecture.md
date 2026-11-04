# Current frontend architecture

> **Factual reference.** This file describes the current state of the code. Update it when the code changes. The code is the source of truth. If this document and the code disagree, the code wins.

## Framework

Developers build the frontend with [TanStack Start](https://tanstack.com/start) through `@tanstack/react-start`. They keep file-based routes under `src/routes/`. They mount tRPC at `src/routes/api/trpc.$.ts`.

The index route renders the public Actalog landing. The server renders `/` for each request. The index loader reads the landing settings through a GET server function. The route does not load the backend health query. The landing client does not mount tRPC or TanStack Query. The products health procedure remains on the tRPC router for other callers. See [landing.md](landing.md).

## Browser analytics

- [`src/routes/index.tsx`](../src/routes/index.tsx) loads the landing data through a GET server function. `getLandingPageData()` includes `analytics` from [`posthog-browser-config.mod.server.ts`](../src/shared/config/posthog/posthog-browser-config.mod.server.ts). That configuration contains the public project token, the authorized host, the debug flag, the hero variant, the site environment, and the `posthog-js` options. The token is empty when capture is off.
- `LandingPage` passes the analytics configuration to the lazy `LandingAnalyticsRuntime`. The root route supplies the document shell, head links, and theme script. It has no loader or analytics provider.
- The landing queues `landing_viewed` when its runtime starts. It loads `posthog-js` after idle time. See [landing-analytics.md](landing-analytics.md). An empty token is a no-op. Preview and local builds do not send unless capture is enabled. PostHog does not start on a host other than the configured authorized host. Init failures do not break the page.
- The tracker sends an event only when a sink exists and the event properties pass the personal-data check. Debug output uses `console.debug`. `before_send` removes personal properties and URL query strings. It does not check the host.
- Ingest uses `/relay`. `ui_host` is the constant `POSTHOG_UI_HOST`, `https://us.posthog.com`. It matches the US Cloud `/relay` rewrites in `vercel.json`. A move to EU Cloud must change that constant and those rewrites together.
- The client uses cookieless mode always, never creates person profiles, turns autocapture off, and keeps session recording off. It masks personal URL properties. Web vitals stay on through an explicit `posthog-js/dist/web-vitals` import.
- No app code calls `initializeTRPCClient` or mounts `TRPCProvider`. Only `client-runtime.mod.test.ts` creates a browser tRPC client.
- The browser tRPC client does not import `posthog-js`. It reads the instance that the landing sets after idle init. It sends `X-POSTHOG-DISTINCT-ID` and `X-POSTHOG-SESSION-ID` when those APIs work. Cookieless mode can omit the session ID. An uninitialized SDK sends neither header.
- The request-scoped `telemetryHttpClient` forwards these two incoming headers unchanged. It does not forward other incoming headers. The client remains available for future backend event calls. No current tRPC procedure uses it.
- The health client does not forward the PostHog headers.
- The frontend has no PostHog server SDK or browser Logs integration. The `/relay` proxy runs only on Vercel.
- The [service integration reference](../../docs/architecture.md#service-integration) describes relay routing.

## Deployment

- Vercel runs this service as a TanStack Start application. Vercel manages the server runtime.
- One instance can serve many requests at the same time.
- Vercel injects the backend's URL as a service binding.
- Vercel limits each request's run time and each instance's memory.

## Source layout

- Developers group feature code by domain under `src/domains/<domain>/`. The domains are `landing` for the public Actalog page and `products` for the backend health probe.
- Developers keep cross-domain code under `src/shared/`. It contains `config`, `constants`, `libs` for tRPC and Ky, `middlewares`, and `utils`.
- TanStack Router reads file-based routes from `src/routes/`. Developers keep API routes under `src/routes/api/`.
- Developers keep test setup under `src/tests/` and shared test helpers under `src/tests/utils/`. The render helpers are in `src/tests/utils/renderers/`.
- `e2e/` contains only the Playwright tests.
- Module files use `.mod.ts` or `.mod.tsx`. Server-only modules use `.mod.server.ts`.
- Source tests use `.test.ts` or `.test.tsx` and sit next to the code they test.
- `tsconfig.app.json` maps the `#/` import alias to `src/`.
- The TanStack Router plugin generates `src/routeTree.gen.ts` during development and production builds. The service has no separate route-generation script.

## Server boundaries

- The root tRPC router registers only the `products` router.
- The `getMessage` procedure requests backend health and validates its success body with Zod.
- The `.server` module suffix marks server-only code. Other source modules can enter the client bundle, even when they contain a server callback.

## App bindings

- Developers implement request-scoped dependency injection with `AsyncLocalStorage` in `src/shared/middlewares/app-bindings/app-bindings.mod.ts`.
- Server code calls `getAppBindings()`. The function returns `{ captureNonProduction, contactUrl, earlyAccessEndpoint, httpClient, posthogDebug, posthogProjectToken, privacyContactEmail, siteEnvironment, siteUrl, telemetryHttpClient }`.
- The `httpClient` binding is the request-scoped health-check Ky client.
- The `telemetryHttpClient` binding is the request-scoped Ky client with PostHog header forwarding.
- Both clients use the validated backend URL as `baseUrl`.
- The request middleware rejects invalid environment values before downstream code runs.
- [`environment.mod.server.ts`](../src/shared/config/env/environment.mod.server.ts) defines and validates the settings.

## Backend HTTP

### Health transport

- The `getMessage` procedure reads `httpClient` from the request-scoped bindings.
- It requests relative `/api/health` and passes the tRPC request signal.
- It validates the success body with Zod.
- It maps every outbound failure to one safe `BAD_GATEWAY` tRPC error.
- Each attempt has a 3000 ms timeout. The total timeout is 5000 ms.
- The client permits one retry. It caps retry delay and `Retry-After` at 250 ms. It does not retry a timeout.

### Telemetry transport

- `createTelemetryHttpClient` copies the PostHog headers into a separate `Headers` value for each request.
- The client permits no retries. Each attempt has a 10-second timeout. The total timeout is 10 seconds.

## Tooling

- [package.json](../package.json) defines the available commands and scripts. It pins Node.js in `engines` and `devEngines.runtime`. It pins `pnpm` in `devEngines.packageManager`.
- See [Git hooks](../../docs/architecture.md#git-hooks).
- `scripts/setup-node.sh` runs the standalone `pnpm` installer when `pnpm` on PATH is missing, has an invalid version, or has a major version below 12. `pnpm` then installs the pinned `pnpm` and Node.js versions from `package.json`. The script installs dependencies with `pnpm install --frozen-lockfile`.
- `scripts/hard-clean.ts` and `scripts/soft-clean.ts` import only Node built-ins. They can run without installed dependencies.
- The lint checks cover ESLint rules, React Doctor findings, unused code, formatting, Oxlint rules, and TypeScript types. Knip checks unused files, dependencies, and exports. oxfmt checks formatting.
- React Doctor scans the frontend. Its configured ignores include generated output and the Oxlint plugin. It runs without interactive input. React Doctor telemetry, scoring, and the supply-chain scan are off. Warnings and errors fail the check. These settings do not disable application telemetry.
- `eslint.config.ts` defines preset order, the Oxlint bridge, the parser root, and rule groups. It loads configuration arrays and rule maps from `eslint-config/*-rules.ts`. Each configuration module imports its own plugins.
- The [lint plugin reference](../oxlint-plugin-actalog/README.md) describes custom rules and static-check limits.

## Testing status

- `vitest.config.ts` runs `src/**/*.server.test.ts` in the `server` project with Node and no setup file. It runs the other `src/**/*.test.{ts,tsx}` files in the `client` project with happy-dom and `src/tests/setup-test-environment.ts`.
- Vitest server tests use per-file `setupServer` from `msw/node` for backend contracts, status mapping, headers, and caller cancellation. Each server uses `onUnhandledFrame: "error"` and resets handlers after each test.
- Direct fetch fakes remain for fake-timer checks, exact injected errors, and browser tRPC adapter tests. The health failure test keeps a Ky hook to check cause identity.
- Health procedure tests check the outbound route and safe failure mapping.
- Browser tRPC tests use the root router and check current PostHog IDs on repeated requests. They check that an uninitialized SDK sends neither header.
- App binding tests check invalid tokens, an absent token as a disabled tracker, forwarding of either or both PostHog IDs, exclusion of other incoming headers, and health calls without those IDs.
- Landing page tests pass analytics as a prop. Runtime tests pass the configuration to `LandingAnalyticsRuntime`.
- `landing-analytics-runtime.mod.test.tsx` checks that the runtime starts PostHog only after the browser is idle. It checks that the runtime queues `landing_viewed` until PostHog configures the tracker. It checks that an unmount cancels the idle start and clears the tracker and the PostHog instance.
- Browser configuration tests check the public token and analytics options from request-scoped bindings. They check that `ui_host` is `POSTHOG_UI_HOST`.
- Health transport tests check the 3000 ms attempt timeout, no retry after that timeout, and the one-retry limit for status `502`. They do not test the 5000 ms total timeout or either 250 ms cap.
- Each `playwright*.config.ts` file uses Playwright's default Chromium browser and the list and HTML reporters. The HTML reporter writes to `playwright-report/` and never opens the report on its own. The `test:e2e:report` script opens the report.
- Each config targets a `vite preview` on its own port. The configs do not start servers. `playwright.config.ts` uses port 3000, `playwright.unavailable.config.ts` uses 3001, `playwright.indexable.config.ts` uses 3002, and `playwright.analytics.config.ts` uses 3003.
- Build the landing and start the preview on the suite's port before you run the suite. In CI, each job builds the landing, starts the preview in the background, and waits for its port before the suite runs.
- Each preview needs `BACKEND_URL`. The landing tests do not call the Go backend, but the request middleware validates `BACKEND_URL` on each request.
- The main suite's preview sets the dummy token `phc_test_dummy_token` and `VERCEL_ENV=preview` without `POSTHOG_CAPTURE_NON_PRODUCTION`. It checks that the preview landing sends no PostHog events.
- The main and analytics suites point `EARLY_ACCESS_ENDPOINT` at the reserved host `early-access.invalid`. The unavailable suite sets no `EARLY_ACCESS_ENDPOINT`. The indexable suite sets `SITE_URL`.
- Only the analytics suite stubs the `/relay` path.
- The home-page test checks the title `Actalog: undo for AI agents` and the heading `Undo for your AI agents.` The main suite also checks the theme bootstrap script in Chromium: a dark system setting, a stored theme over the system setting, and the light fallback when storage is blocked.
- The accessibility suite uses `@axe-core/playwright` on the landing in light, dark, 320 px in light and dark, forced colors, the waitlist error in light and dark, the design-partner error, an open FAQ, the "Log" panel, dark interactive states, and the 404 page. It also checks that the theme toggle follows a system theme change and that the honeypot fields stay out of the accessibility tree.
- The CI job `vercel-build` builds the landing with `VERCEL=1` and no `BACKEND_URL`. A build that needs `BACKEND_URL` fails in this job. `VERCEL=1` selects the Nitro Vercel preset, so the bundle check reads `.vercel/output`.
