# Happy DOM fetch network-error log

> **Factual reference.** This file records an observed tool issue. Update it when its evidence changes. The code is the source of truth. If this document and the code disagree, the code wins.

## Summary

**Open.** `pnpm run test` prints three `TypeError: Network error` traces without a Vitest test label. The evaluated suite passed all 19 test files and all 173 tests. The command exited with status 0.

Happy DOM logs expected request failures before it rejects the fetch promise. These traces are not failed tests or unhandled rejections. The project keeps the traces and uses no workaround.

## Evaluated versions

These versions were used in the recorded evaluation. They do not list the current dependency versions.

| Package or runtime    | Version              | Result                                  |
| --------------------- | -------------------- | --------------------------------------- |
| Node.js               | `26.13.1`            | Used for all comparisons.               |
| pnpm                  | `12.20.0`            | Used for all comparisons.               |
| Vitest                | `5.1.0`              | All 173 tests passed.                   |
| Happy DOM             | `21.0.4`             | Printed the three traces.               |
| MSW                   | `3.0.5`, `3.0.6`     | Both versions printed the three traces. |
| `@mswjs/interceptors` | `0.45.11`, `0.45.12` | Both versions printed the three traces. |

## Trigger and confirmed cause

The two tests in [`client-runtime.mod.test.ts`](../../src/shared/libs/trpc/client/client-runtime.mod.test.ts) check PostHog request headers. Their MSW handlers return `HttpResponse.error()`.

Separate test runs produced these results:

- `browser tRPC calls send the current PostHog IDs on every request` made two requests and printed two traces.
- `tRPC sends no PostHog IDs for an uninitialized browser` made one request and printed one trace.
- The network-failure test in [`early-access-store.mod.server.test.ts`](../../src/domains/landing/early-access-store.mod.server.test.ts) printed no trace.

[`vitest.config.ts`](../../vitest.config.ts) runs the client tests in Happy DOM and the server test in Node. Each client test awaits the expected request rejections. The server test awaits the mapped failure result.

MSW converts the error response into a socket error. Happy DOM's `Fetch.onError` method in the package file `happy-dom/lib/fetch/Fetch.js` finalizes the request, logs the error to the page console, and rejects the fetch promise. Instrumentation in a disposable copy confirmed that the stderr write came from this method through Node's console.

Vitest passes its existing console to Happy DOM during environment setup. Happy DOM retains that console. Vitest installs its test-capture console later. The retained console writes directly to stderr, so these traces bypass Vitest's test labels. The missing labels do not show that the tests finished before the error occurred.

## Comparison evidence

The same source and runtime produced three traces with both the parent lock file of commit `f54ff974` and the updated lock file. The parent used `@mswjs/interceptors@0.45.11`. The update used `0.45.12`. Both runs passed all 173 tests. That lock file update did not introduce the traces under the evaluated runtime. The first historical introduction was not established.

A separate evaluation with `msw@3.0.6` still produced three traces and passed all 173 tests.

A `pnpm patch` evaluation removed only the `Fetch.onError` log statement from Happy DOM's distributed JavaScript and matching TypeScript source. The unchanged suite then passed all 173 tests with no traces. Additional checks confirmed that fetch still rejected with a `NetworkError` cause. A diagnostic test that did not handle the expected rejection still failed. The project does not use this patch.

## Upstream references

- [interceptors issue #381](https://github.com/mswjs/interceptors/issues/381) reports console output for handled mock network failures in an older interceptor implementation, not this Happy DOM logger.
- [interceptors pull request #383](https://github.com/mswjs/interceptors/pull/383) removed the interceptor log for issue #381, not the log in Happy DOM's `Fetch.onError`.
- [Happy DOM issue #2559](https://github.com/capricorn86/happy-dom/issues/2559) requests a setting to stop fetch error logging for non-OK HTTP responses, not this exact socket-error case.
- [MSW release 3.0.6](https://github.com/mswjs/msw/releases/tag/v3.0.6) fixes optional parameters and pipes in handler paths, not Happy DOM's error logging.

These references do not confirm an upstream fix for this exact case.

## Revisit criteria

- Recheck the traces when Happy DOM adds a setting that stops fetch error logging or changes `Fetch.onError`.
- Recheck the missing labels when Vitest changes how it passes its console to Happy DOM.
- Repeat the isolated tests and the full suite after a relevant dependency change. Update this reference if the trace counts, rejection behavior, or test results change.
