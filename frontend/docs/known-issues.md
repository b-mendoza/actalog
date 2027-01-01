# Known issues

## Two TypeScript checkers

`lint:types` and type-aware Oxlint rules use TypeScript 7.1.2 in `tsrs@7.1.0`. Type-aware ESLint uses `typescript@6.0.3`. The installed `typescript-eslint` declares `>=4.8.4 <6.1.0`. A pass in one checker does not establish a pass in the other. See [the manifest](../package.json).

Keep `oxc.path.tsgolint` in [the workspace settings](../../.vscode/settings.json). In a direct test from the repository root, the Oxlint 1.99.0 language server could not find `tsrs-lint` without an explicit path. It reported no type-aware findings. The suspected cause is that the repository root has no `node_modules`. The test did not cover the Oxc extension.

Remove the checker entry when typescript-eslint supports TypeScript 7 and the project no longer needs TypeScript 6. Retest the language server if Oxlint changes how it selects the backend or if Oxc finds `tsrs-lint` without the setting.

## Happy DOM network errors

The [browser client tests](../src/shared/libs/trpc/client/client-runtime.mod.test.ts) deliberately return `HttpResponse.error()` and await the rejections. Happy DOM 21.0.4 logs the error before rejecting the fetch. The recorded run printed three `TypeError: Network error` traces without test labels. Check the test results separately. Do not suppress the output.

Remove this entry when the full suite and the isolated client tests no longer print these traces for the expected failures.

## Server diagnostics limits

- **SSR React render errors appear only in platform logs:** `defaultStreamHandler` (`src/server.mod.server.ts`) logs React rendering exceptions directly through `console.error`. In application logs, `request.completed` shows `status: 200` and `outcome: "ok"` with no defect event. Search the deployment platform logs around the request timestamp for the source-mapped `console.error` stack, and never put visitor data in thrown messages.
- **`request.completed` is written when the response starts, before late stream errors:** `appBindingsMiddleware` calls `finish(response.status)` when the handler resolves, so a defect thrown later while streaming appears in a subsequent `operation.completed` (`outcome: "defect"`) batch with the same `request_id` and no second `request.completed`. Always query by full `request_id` across the full time window rather than stopping at `request.completed`.
- **The router reports only one failed loader:** On SSR, TanStack Router marks a single shallowest error match even when multiple raw route loaders fail concurrently (`src/server.mod.server.ts`). Only one `operation: "ssr.loader"` defect appears in the log. Fix that loader and re-test, and put server work inside GET server functions with `runtime.run` so each failure reports independently.
- **A bug at the moment of a disconnect can appear as `cancelled` or not at all:** When `request.signal` aborts, `runtime.run` classifies interrupts as `REQUEST_CANCELLED` (`outcome: "cancelled"`), and middleware boundaries pass rejections through without calling `runtime.report`, leaving only `request.completed` (`status: 499`, `outcome: "cancelled"`). Reproduce the failing path without aborting the client connection to observe the underlying `UNEXPECTED_DEFECT`.
- **An operation that never settles delays the export of its request:** `flush` (`src/shared/libs/effect/request-runtime.mod.server.ts`) awaits `Promise.allSettled(pending)` for every tracked `runtime.run` promise before writing `request.completed` and exporting to PostHog or Jaeger. Stdout shows `request.started` and `operation.started` without a matching `operation.completed`, and host shutdown can drop the pending batch. Bound every async Effect inside `runtime.run` with a timeout and cancellation support.
