# Actalog Oxlint plugin

## Checks

`check-fixtures.ts` uses `fixture.config.json`, not the main Oxlint config. Positive fixtures expect no diagnostics from the rule under test unless the case specifies positive messages. `require-module-file-name` specifies one positive message because its `Program` check reports every file. File scopes belong in the ESLint configuration, not in that rule. The check compares exact ordered messages. It validates the tool output, including `diagnostics` and a positive `number_of_files`. It rejects diagnostic text with leading or trailing whitespace. The fixture check runs separately from the main lint and test checks.

Directory fixtures run from their own root, so their `src/` paths match real source paths. Single-file fixtures still run from the frontend root. The check validates each diagnostic file name and sorts diagnostics by file name. It keeps message order within each file.

## Rules

- `require-start-csrf-middleware` requires each `createStart` callback result to contain a `requestMiddleware` array with a binding initialized by the imported `createCsrfMiddleware`. It follows named and namespace imports and local `const` aliases. It checks explicit callback returns, not implicit fallthrough paths, filters, ordering, dynamic spreads, mutable assignments, or cross-file factories.
- `require-fetch-body-handling` tracks directly awaited global `fetch` responses and `ResultAsync.fromPromise(fetch(...), ...)` results through `.value`. It reports bodies that the function never reads, cancels, or transfers. It also checks early returns in `if (!response.ok)` blocks and body reads before an earlier `.ok` or `.status` read. It recognizes cleanup in an enclosing `finally`. This is not full path analysis. It does not follow response aliases, reassignment, helper results, nested functions, or promise chains. It does not prove an `isErr()` guard, await completion, successful transfer, or that a status read controls the body read.
- `no-playwright-elapsed-wait` rejects member calls named `waitForTimeout`, clock reads in `waitForFunction` predicates, and awaited `new Promise` sleeps that pass the executor's resolve parameter to global `setTimeout`. It follows local `const` predicate aliases and resolves global clock and timer bindings. It does not follow helper functions, clock aliases, or wrapped resolve callbacks. Use the Playwright clock or an observable app signal.
- `no-cwd-relative-recursive-rm` rejects imported `rm` and `rmSync` calls with literal `recursive: true` and relative literal paths. It follows local `const` paths and map or forEach parameters over literal arrays, including constant arrays. It also checks fixed path prefixes with a separator in interpolated templates. It resolves named and namespace imports from the Node filesystem modules. It does not evaluate path builders, dynamic options, dynamic leading path prefixes, mutable values, callback helpers, or cross-file values.
- `no-module-scope-time` rejects unshadowed `new Date()`, `Date.now()`, and `performance.now()` outside functions. It includes module initializers and object literals. It allows explicit dates and clock reads inside functions. It does not track clock aliases, computed dynamic members, or calls to functions that read clocks. File scopes exclude source tests.

- `no-discarded-result` rejects expression statements that discard known `neverthrow` results, including `await`, `void`, and result method chains. It resolves named and namespace imports, including renamed imports.
- `no-e2e-network-mock` rejects calls to members named `route`, `routeFromHAR`, or `routeWebSocket`. Use the real frontend and backend services.
- `no-late-request-body-read` rejects request body reads from Vitest mock call records. It follows the first call argument and its `request` property through local `const` aliases and destructuring. Read or clone the body in the MSW handler instead.
- `no-module-scope-http-client` rejects module-scope `ky.create`, `ky.extend`, and calls to imported factories from `#/shared/libs/ky/`. It follows import aliases and local `const` aliases. Test files remain exempt because test setup can own a shared client without serving requests.
- `no-playwright-web-server` rejects properties named `webServer`. Start both services before the Playwright suite.
- `no-query-client-props` rejects `trpc` and `queryClient` props. It also rejects other prop names when their values resolve to route clients or query hooks. It allows the imported tRPC providers and `QueryClientProvider` setup.
- `no-server-module-state` rejects top-level `let` and `var` declarations, including named exports. Move request state into request scope.
- `no-server-try-catch` rejects `try` statements with a `catch` clause because they can treat programming errors as dependency failures. Map dependency failures with `ResultAsync.fromPromise`, then check `isErr()`. Use `try/finally` without `catch` for cleanup.
- `no-silent-test-prerequisite` rejects bare test prerequisite returns in test callbacks. It uses resolved references to identify Vitest imports. It treats unresolved or definition-free `it` and `test` references as global test APIs. Replace the guard exit with a Vitest `expect` assertion, then continue the test.
- `no-test-instanceof-assertion` rejects direct `instanceof` arguments to `expect` because they do not narrow the value for later assertions. Use `expect.assert(value instanceof Type)` before assertions that need the narrowed value. Use `expect(value).not.toBeInstanceOf(Type)` for a negative check.
- `no-test-object-type` rejects object type aliases and interfaces. Import a schema-derived type from its production module.
- `no-test-type-assertion-import` rejects runtime `expectTypeOf` imports and source re-exports from `vitest`. It also rejects runtime namespace imports and wildcard exports. Type-only imports and exports remain allowed.
- `prefetch-route-data-without-waiting` rejects awaited or returned route query calls. It allows an awaited query result in a plain `const` binding when a later tracked query reads that binding in its arguments. Both queries must use the route context query client in the same loader. It also rejects tracked query calls discarded with `void` without a `.catch` handler. It tracks the loader context through local `const` aliases and destructuring.
- `require-backend-request-signal` requires an options object literal on backend method calls in non-test server modules. An explicit `signal` must follow all spreads and dynamic keys so they cannot replace it.
- `require-colocated-test` requires each source test outside `src/tests/` to sit beside a source module whose stem is a prefix of the test stem. It uses the longest matching stem. When stems tie, it prefers a module that matches the test's server suffix, then file-name order. It maps `-root.test.tsx` to `__root.tsx`. A test of a `.server` module must end with `.server.test.ts` so Vitest uses Node.
- `require-ky-json-schema` rejects zero-argument `.json()` calls chained on tracked backend requests and direct Ky requests. It requires `.json(schema)` so Ky validates the response.
- `require-module-file-name` reports every file where it runs. The ESLint configuration selects files that need a module name.
- `require-module-jsx` rejects files with no JSX element or fragment. Rename a JSX-free `.mod.tsx` file to `.mod.ts`.
- `require-relative-backend-path` requires a string literal or template literal with a leading single `/` on backend method calls in non-test server modules. It rejects identifiers, absolute URLs, and prefixes that start with `//` or `/\`.
- `require-rule-contract` rejects inline `message` properties in `context.report` arguments. It also requires a direct `defineRule` call in each default export. Put message templates in `meta.messages` and report with `messageId`.
- `require-strict-msw-server` requires `listen({ onUnhandledFrame: "error" })`, `resetHandlers()` in `afterEach`, and `close()` in `afterAll` for an MSW server. MSW 3 uses `onUnhandledFrame`, not `onUnhandledRequest`. It resolves renamed and namespace imports and local server aliases.
- `use-effect-in-custom-hook` requires direct React `useEffect` calls inside the nearest named custom hook. It rejects runtime extraction of the Effect reference. Renamed imports, static React members, and immutable namespace aliases retain their React binding. Nested callbacks need their own valid owner. Type-only uses remain allowed.
- `use-shared-render-helper` rejects named runtime `render` imports from `@testing-library/react` and `@testing-library/react/pure` in tests. It also rejects direct `render` calls on imported namespaces from those packages. It uses resolved references to identify namespace imports. Use the shared `renderComponent` helper instead.

## File-name exemptions

- `src/routes/**` keeps TanStack file-route names, including ignored route tests.
- `src/router.tsx` and `src/start.ts` keep TanStack's entry-point names.
- `src/routeTree.gen.ts` keeps the generated route-tree name.
- `src/tests/setup-test-environment.ts` keeps the exact setup path in `vitest.config.ts`. Other setup files and `src/tests/utils/**` still need module names.
- The colocated-test rule leaves `src/tests/**` for test setup and shared helpers. It does not check files outside `src/`.

## Core Query import restrictions

The core `no-restricted-imports` entries reject runtime `useQuery`, `useQueries`, and `useInfiniteQuery` imports and source re-exports from `@tanstack/react-query`. Use `useSuspenseQuery`, `useSuspenseQueries`, and `useSuspenseInfiniteQuery`, respectively. The entries also reject runtime namespace imports and wildcard exports from that package. Type-only imports and exports remain allowed. The ESLint `no-restricted-syntax` entry rejects dynamic imports with that literal source. ESLint applies the full base and scoped import restrictions after the Oxlint bridge. This keeps the policy active when the native Oxlint configuration covers only some imports.

These restrictions do not check parent `Suspense` or error boundaries. They do not decide whether route data is required. They do not decide loader use, server or client execution, streaming, or retry behavior.

## Known limitations

- ESLint's cache can keep a stale result for `require-colocated-test` after sibling files change. The uncached Oxlint pass in `pnpm lint` runs the same check on every run.
- The colocated-test rule matches file names, not imports or test behavior. If no sibling matches, it searches the source tree to suggest a move. When no module matches anywhere, it gives a naming example instead of inventing a target path.

- The prefetch rule checks inline loaders in inline route options. It does not follow stored promises. It does not prove that a `.catch` callback handles every failure.
- Only the operator can mark route data as required. The prefetch rule allows an awaited query when the `await` directly initializes a plain `const` binding. A later tracked query in the same loader must read that binding in its arguments. The rule still checks the later query for waits and missing error handlers. It does not follow result aliases or prove that the later query needs the result.
- The client-prop rule follows static members and local `const` aliases. It does not inspect prop spreads, mutable assignments, custom hooks, or cross-file re-exports. Provider exceptions resolve the known import bindings, not component names alone.

- The strict MSW rule checks calls in one file. It accepts direct hook callbacks. It does not prove execution order or whether conditional setup runs.
- The late-body rule follows local `const` aliases from imported Vitest `vi.fn`, `vi.spyOn`, and `vi.mocked`. It checks the first call argument and its `request` property. It does not prove that a first argument is a Fetch `Request`. It does not follow mutable aliases, returned values, or cross-file helpers.

- The discarded-result rule follows direct `neverthrow` imports and known result-producing methods. It does not follow stored results. Results returned from user functions need type information. Assigning a result passes this custom rule. The type-aware `neverthrow/must-use-result` rule in ESLint covers stored results and results from user functions. Use the `isErr()` guard from `docs/conventions.md` to handle the result.

- The HTTP rules follow resolved imports, direct binding reads, object destructuring, and local `const` aliases. They do not follow cross-file data flow.
- The signal rule checks the options syntax, not the signal value or its source. The path rule checks the static prefix, not interpolated values.
- The JSON rule checks immediate chains only. It does not prove that an argument is a Zod schema or inspect a response saved for a later `.json()` call.
- The Effect rule tracks static member names and immutable namespace aliases. It does not prove arbitrary runtime data flow.
- The Effect rule checks the nearest function owner. It cannot prove that external synchronization is necessary or that the hook name describes its purpose.
- The HTTP client rule checks known client factories at module scope, including `const` initializers. It does not follow local factory wrappers.

- The migrated syntax rules match syntax, not resolved bindings. Their call and property checks match computed identifier keys by name, even when their value differs. Those checks do not match template keys or aliases with other names. The rule-contract check recognizes only the names `context` and `defineRule`. The `instanceof` check recognizes only a direct `expect` call. The type-assertion import rule checks imported and source re-export names, so renamed imports and re-exports still match.
- The object-type rule checks the immediate alias type. It allows object literals inside unions, intersections, and arrays. Parentheses alone do not change the parsed type.
- The migrated policy rules do not select file paths. Their ESLint configuration must supply the file scopes. The module-name rule reports unconditionally. The JSX rule checks syntax anywhere in the file.
