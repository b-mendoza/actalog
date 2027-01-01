# Current frontend architecture

## Runtime

TanStack Start uses file-based routes. The index route renders `/` on each request. Its loader calls `getLandingPageData(runtime)` through a GET server function. The result contains the contact URL, privacy email, and public site origin. The landing does not request the backend health query.

The router creates the tRPC client and query context. It mounts `TRPCProvider` and connects TanStack Query to server rendering through `setupRouterSsrQueryIntegration`.

The root route supplies the document shell, head links, and not-found component. Its loader calls `getPostHogBrowserConfig(runtime)` through a GET server function. `RootComponent` mounts `PostHogProvider` when the loader returns a configuration. The provider owns SDK initialization. Explicit landing events use the same `posthog-js` singleton. See [analytics events and privacy](landing-analytics.md).

The root shows the TanStack Query and Router development panels only in development builds.

## Server boundaries

Start protects every server function and unsafe route method with CSRF before application bindings. Refusals have an opaque reference and a local record. The application middleware decodes the environment and creates a request-local Effect layer. The server context carries an executor, not a serializable environment. Independent operations share request identity; each gets its own timing and cancellation. The application owns no async-local store.

The environment union distinguishes development from production and test. Production and test require the browser project token. Development ignores the token and returns no browser configuration. The public site URL is reduced to its origin. Only `BACKEND_URL` accepts localhost, IP addresses and bare service names; the public site and storage endpoint retain their domain checks. All three require HTTP or HTTPS. The contact link requires HTTPS or a valid `mailto:` recipient.

The `products.getMessage` tRPC procedure requests `/api/health` and checks for the literal `reachable` status. Expected failures return a fixed `BAD_GATEWAY` message. Defects are internal errors. Both the HTTP route and direct SSR caller use the request executor.

Both lazy forms use the shared Effect Schema definitions with React Hook Form. The POST server function checks the empty trimmed honeypot before storage and omits it from the row. A waitlist row always has an empty `incident`. Fields stay `readOnly` and submit stays `aria-disabled` during saving and after success. A failed save permits retry and focuses the live status output. A response supplies a support reference. With no response, the browser cannot provide a reference. Each form names the privacy contact for removal requests.

## Backend HTTP

The Effect Fetch client scopes each attempt, releases unused bodies and follows native dependency redirects. See [request limits](nfr/runtime.md#request-limits). The storage POST is not retried. A timeout does not prove that the write failed.

## Telemetry forwarding

The browser tRPC transport retains its existing conditional analytics headers. The signup request sends only the current session ID after SDK initialization. The server accepts only a valid session UUID for correlation, never logs a distinct ID, and forwards neither ID to the health service or signup sink. The browser relay rewrites send assets and ingestion to US Cloud on Vercel; local Compose does not supply the relay. See [analytics privacy](landing-analytics.md#privacy).

## Server diagnostics

Production and preview write JSON lines to stdout and send approved logs directly to PostHog US by default. Set `POSTHOG_SERVER_LOGS=off` to stop remote logs. Test and development mode never export production logs. `VERCEL_ENV` distinguishes preview from production. Docker uses `NODE_ENV`. The release is the Vercel commit, the explicitly supplied Docker `RELEASE_SHA`, or the source fingerprint built into the server. A fingerprint identifies a build input set, not a Git revision. Build private server source maps and keep them with the server; never publish browser maps for this feature.

The root `docker-compose.yml` builds a production-mode frontend for local use. It sets `POSTHOG_SERVER_LOGS` to `${POSTHOG_SERVER_LOGS:-off}`. With no interpolation value or an empty one, service environment overrides `frontend/.env` and turns remote logs off, even if that file says `on`. An explicit `on` in the shell, Compose working-directory/project `.env` or interpolation `--env-file` enables export; these records can be labelled production. Keep it off for local work. The browser test Compose stack explicitly turns export off. This does not change the default on deployed production or preview instances.

Each application request has a full random `X-Request-ID` and a searchable 16-character reference. For a failed signup, filter `service.name=actalog-frontend` by `reference` and `deployment_environment`. Use the full `request_id` to inspect the request, operation, attempts and final outcome. A server-function HTTP 200 does not mean storage succeeded. Check `code`, `dependency_status`, `system_code` and `next`. For a defect, inspect the first application frame at the recorded `release`. When a `sessionId` is present, use that session to inspect related analytics events. A session is not proof of identity. Do not replay a write until you have reconciled delivery.

The request lifecycle registers a bounded background export with the host. It does not wait for remote delivery before returning the response. A refusal before application setup or invalid configuration is recorded locally only; look in the deployment’s stdout. Collector failures produce local warnings rather than new remote events. Forced termination can lose a pending export. Neither the logs nor a successful HTTP acknowledgement establish durable storage.

The application handles failed loader matches before delegating to Start’s default stream handler. React render errors can be logged directly by the framework through `console.error`, including raw exception text and a source-mapped stack. Those framework records have no application request ID and are not sent to PostHog. A streamed page can return 200. Treat platform logs as sensitive; never put visitor data into thrown messages.

Development prints readable diagnostics. Start the local viewer with `docker run --rm --name frontend-jaeger -p 127.0.0.1:4318:4318 -p 127.0.0.1:16686:16686 jaegertracing/jaeger@sha256:3823829974ccfc2485d2e48b165579091f32295022ae80ca49704e2f4834116e`. Copy `.env.example` to `.env` if you have no development configuration. In another terminal run `LOCAL_TRACES=on pnpm run dev`. Open the local URL that it prints, `http://localhost:3000/` by default, to create a trace. Open `http://127.0.0.1:16686` or set `REQUEST_ID` to the full response ID and run `curl -fsS "http://127.0.0.1:16686/api/traces/$REQUEST_ID"`. Stop the viewer with `docker stop frontend-jaeger`. An absent viewer does not change the operation result.

## Testing and tooling

[package.json](../package.json) owns commands and toolchain pins. The [lint plugin reference](../eslint-plugin-actalog/README.md) records custom rules and static-check limits.

The [ESLint policy](../eslint-config/policy.ts) feeds both linters. After a policy change, run `pnpm run generate:oxlintrc` in the frontend directory. The [ESLint bridge](../eslint.config.ts) disables native rules and aliases that Oxlint owns. Record confirmed parity exceptions in [ESLint-only rules](../eslint-config/eslint-only-rules.json).

The [parity workflow](../../.github/workflows/frontend-oxlint-parity.yaml) runs separately from normal lint because it downloads pinned upstream test suites.

`lint:eslint` and `fix:eslint` use the metadata cache. CI restores the cache, but each checkout gives new file times, so CI lints every file again. A content cache would reuse results for unchanged files after a type change in a dependency. For the uncached exception, see [plugin limits](../eslint-plugin-actalog/README.md#known-limitations). Keep only setup and shared helpers in `src/tests/`. Regenerate `src/routeTree.gen.ts` after route changes. Put tooling discovery patterns in [the shared test list](../eslint-config/tooling-test-files.json) so Vitest and ESLint select the same tooling tests.

Vitest has three test sets. The shared tooling test list selects the tooling tests. Under `src/`, the `.server.test.ts` suffix selects server tests, and other `.test.ts` and `.test.tsx` files are client tests.

Effect Schema validates application contracts in the browser and on the server. The form resolver and schema dependencies load with the lazy form chunks. Both forms render during hydration; lazy loading does not mean waiting for a visitor to scroll. The client build rejects server-only application modules, HTTP clients and telemetry. Zod remains a tooling dependency.

Vitest runs tooling and server tests in Node. Client tests run in happy-dom. Playwright drives the production Docker runtime. Its main project checks page behavior and accessibility. Its analytics project stubs `/relay` to inspect events without sending the dummy token to PostHog Cloud.

CI runs lint and Vitest. The separate parity workflow checks rule ownership. Production builds, the incident drill and browser checks are local verification steps. The local suite does not establish live Vercel routing, PostHog ingestion or external storage durability. Transport tests cover both deadlines, retry eligibility and both delay caps.

Before launch, check the [public submission requirement](nfr/runtime.md#public-submissions).
