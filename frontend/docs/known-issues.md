# Known issues

## Two TypeScript checkers

`lint:types` and type-aware Oxlint rules use TypeScript 7.1.2 in `tsrs@7.1.0`. Type-aware ESLint uses `typescript@6.0.3`. The installed `typescript-eslint` declares `>=4.8.4 <6.1.0`. A pass in one checker does not establish a pass in the other. See [the manifest](../package.json).

Keep `oxc.path.tsgolint` in [the workspace settings](../../.vscode/settings.json). In a direct test from the repository root, the Oxlint 1.99.0 language server could not find `tsrs-lint` without an explicit path. It reported no type-aware findings. The suspected cause is that the repository root has no `node_modules`. The test did not cover the Oxc extension.

Remove the checker entry when typescript-eslint supports TypeScript 7 and the project no longer needs TypeScript 6. Retest the language server if Oxlint changes how it selects the backend or if Oxc finds `tsrs-lint` without the setting.

## Unchecked results

The evaluated `eslint-plugin-neverthrow@1.1.4` failed against the ESLint API. The project uses `@ninoseki/eslint-plugin-neverthrow`. The [adapter](../eslint-config/source-rules.ts) checks discarded calls under TypeScript wrappers that the plugin misses. Keep the project repair message separate from this workaround.

Retire the wrapper check and this entry when the upstream rule alone passes the [wrapper cases](../eslint-config/neverthrow-rules.test.ts) without duplicate reports.

## Happy DOM network errors

The [browser client tests](../src/shared/libs/trpc/client/client-runtime.mod.test.ts) deliberately return `HttpResponse.error()` and await the rejections. Happy DOM 21.0.4 logs the error before rejecting the fetch. The recorded run printed three `TypeError: Network error` traces without test labels. Check the test results separately. Do not suppress the output.

Remove this entry when the full suite and the isolated client tests no longer print these traces for the expected failures.

## Solid 2 peer and pre-1.0 compatibility

The frontend uses pre-1.0 `eslint-plugin-solid@0.20.1` (`v2-strict`) and release-candidate TanStack Solid and `@solidjs/testing-library` packages. `pnpm peers check` reports peer conflicts from `@solidjs/vite-plugin@3.0.1` declaring `@testing-library/jest-dom` through v7 (the project pins 8.0.0) and legacy router, meta, and logger packages declaring Solid 1 peers. Passing tests do not establish that peer declarations are satisfied.

Remove this entry when stable releases and updated peer declarations make `pnpm peers check` clean.

## Query devtools panel diagnostics

`@tanstack/solid-query-devtools@6.0.0-rc.7` depends on `@tanstack/query-devtools@5.107.1`, which bundles its own isolated Solid 1 renderer and brings Solid 1 into the lockfile alongside the application's Solid 2 runtime. The application itself resolves Solid 2 only.

In development, the upstream wrapper emits `STRICT_READ_UNTRACKED` diagnostics when the Query panel mounts. This also occurs on a page reload with the panel left open. The panel labels itself v5 and still shows live cache updates. To reproduce, run `pnpm run dev`, open the page, and open the TanStack Query panel. Ignore only the diagnostics that name `SolidQueryDevtoolsPanel`. Do not suppress them in code, because a filter can hide a defect in the application.

Remove this entry when an upgraded `@tanstack/solid-query-devtools` passes clean mount and restored-open navigation with zero `STRICT_READ_UNTRACKED` diagnostics while showing live cache updates.
