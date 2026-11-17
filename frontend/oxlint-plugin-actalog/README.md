# Actalog ESLint plugin

## Checks

The `actalog/*` rules run only in ESLint. `define-rule.ts` wraps `ESLintUtils.RuleCreator.withoutDocs` from `@typescript-eslint/utils`.

`fixtures.test.ts` runs ESLint with type information in the Vitest `tooling` project. It uses an inline configuration, not the main ESLint configuration. It builds the enabled rule list from the plugin. Positive fixtures expect no messages from the rule under test. `require-module-file-name` has no fixtures because its `Program` check reports every file. The fixture check excludes this rule. The ESLint configuration test checks its message and file scopes. The fixture check compares exact messages in source-position order within each file. It fails on parser or project-service errors and on empty lint results. It runs in `pnpm test`.

Directory fixtures run from their own root, so their `src/` paths match real source paths. Single-file fixtures run from the frontend root. The check sorts file results by file path with the English locale. It keeps ESLint's message order within each file.

[index.ts](index.ts) lists the rules. Rule messages explain each repair. [source-rules.ts](../eslint-config/source-rules.ts) defines file-name exemptions.

## Core Query import restrictions

The core `no-restricted-imports` entries reject runtime `useQuery`, `useQueries`, and `useInfiniteQuery` imports and source re-exports from `@tanstack/react-query`. Use `useSuspenseQuery`, `useSuspenseQueries`, and `useSuspenseInfiniteQuery`, respectively. The entries also reject runtime namespace imports and wildcard exports from that package. Type-only imports and exports remain allowed. The ESLint `no-restricted-syntax` entry rejects dynamic imports with that literal source. ESLint applies the full base and scoped import restrictions after the Oxlint bridge. This keeps the policy active when the native Oxlint configuration covers only some imports.

These restrictions do not check parent `Suspense` or error boundaries. They do not decide whether route data is required. They do not decide loader use, server or client execution, streaming, or retry behavior.

## Known limitations

- The CSRF rule follows named and namespace imports and local `const` aliases. It checks explicit `createStart` callback returns for a `requestMiddleware` array with a binding initialized by imported `createCsrfMiddleware`. It does not check implicit fallthrough paths, filters, ordering, dynamic spreads, mutable assignments, or cross-file factories.
- The fetch-body rule tracks directly awaited global `fetch` responses and `ResultAsync.fromPromise(fetch(...), ...)` results through `.value`. It checks early returns in `if (!response.ok)` blocks and body reads before an earlier `.ok` or `.status` read. It recognizes reads, cancellation, transfer, and cleanup in an enclosing `finally`. It does not perform full path analysis or follow response aliases, reassignment, helper results, nested functions, or promise chains. It does not prove an `isErr()` guard, await completion, successful transfer, or that a status read controls a body read.
- The elapsed-wait rule checks member calls named `waitForTimeout` and clock reads in `waitForFunction` predicates. It also checks awaited `new Promise` sleeps that pass the executor's resolve parameter to global `setTimeout`. It follows local `const` predicate aliases and resolves global clock and timer bindings. It does not follow helper functions, clock aliases, or wrapped resolve callbacks.
- The recursive-removal rule checks imported `rm` and `rmSync` calls with literal `recursive: true` and relative literal paths. It follows local `const` paths and map or forEach parameters over literal arrays, including constant arrays. It checks fixed path prefixes with a separator in interpolated templates. It resolves named and namespace imports from Node filesystem modules. It does not evaluate path builders, dynamic options, dynamic leading path prefixes, mutable values, callback helpers, or cross-file values.
- The module-time rule checks unshadowed `new Date()`, `Date.now()`, and `performance.now()` outside functions, including module initializers and object literals. It allows explicit dates and clock reads inside functions. It does not track clock aliases, computed dynamic members, or calls to functions that read clocks.

- ESLint's cache can keep a stale result for `require-colocated-test` after sibling files change. Delete `node_modules/.cache/eslint` to get the full check.
- The colocated-test rule matches file names, not imports or test behavior. It uses the longest matching module stem. When stems tie, it prefers a matching server suffix, then file-name order. It maps `-root.test.tsx` to `__root.tsx`. Server-module tests must use `.server.test.ts`. It skips `src/tests/**` and files outside `src/`. If no sibling matches, it searches the source tree to suggest a move. When no module matches anywhere, it gives a naming example instead of inventing a target path.

- The prefetch rule checks inline loaders in inline route options. It tracks the loader context through local `const` aliases and destructuring. Both queries must use the route context query client in the same loader. It does not follow stored promises. It does not prove that a `.catch` callback handles every failure.
- Only the operator can mark route data as required. The prefetch rule allows an awaited query when the `await` directly initializes a plain `const` binding. A later tracked query in the same loader must read that binding in its arguments. The rule still checks the later query for waits and missing error handlers. It does not follow result aliases or prove that the later query needs the result.
- The client-prop rule follows static members and local `const` aliases. It also checks props with other names when their values resolve to route clients or query hooks. It does not inspect prop spreads, mutable assignments, custom hooks, or cross-file re-exports. It allows imported tRPC providers and `QueryClientProvider` setup. These exceptions resolve the known import bindings, not component names alone.

- The strict MSW rule checks calls in one file. It resolves renamed and namespace imports and local server aliases. It accepts direct hook callbacks. It does not prove execution order or whether conditional setup runs.
- The late-body rule follows local `const` aliases and destructuring from imported Vitest `vi.fn`, `vi.spyOn`, and `vi.mocked`. It checks the first call argument and its `request` property. It does not prove that a first argument is a Fetch `Request`. It does not follow mutable aliases, returned values, or cross-file helpers.

- The discarded-result rule follows named and namespace `neverthrow` imports, including renamed imports, and known result-producing methods. It checks expression statements, including `await`, `void`, and result method chains. It does not follow stored results. Results returned from user functions need type information. Assigning a result passes this custom rule. The type-aware `neverthrow/must-use-result` rule in ESLint covers stored results and results from user functions. Use the `isErr()` guard from `docs/conventions.md` to handle the result.

- The HTTP rules follow resolved imports, direct binding reads, object destructuring, and local `const` aliases. They do not follow cross-file data flow.
- The signal rule checks the options syntax, not the signal value or its source. The explicit `signal` must follow spreads and dynamic keys. The path rule checks the static prefix of string and template literals, not interpolated values. It rejects identifiers, absolute URLs, and prefixes that start with `//` or `/\`.
- The JSON rule checks immediate `.json()` chains on tracked backend requests and direct Ky requests. It does not prove that an argument is a Zod schema or inspect a response saved for a later `.json()` call.
- The Effect rule tracks renamed imports, static React member names, and immutable namespace aliases. It allows type-only uses. It does not prove arbitrary runtime data flow.
- The Effect rule checks the nearest function owner. Nested callbacks need their own valid owner. It cannot prove that external synchronization is necessary or that the hook name describes its purpose.
- The HTTP client rule checks `ky.create`, `ky.extend`, and imported factories from `#/shared/libs/ky/` at module scope, including `const` initializers. It follows import aliases and local `const` aliases. It skips test files and does not follow local factory wrappers.

- The test-prerequisite rule resolves Vitest imports. It treats unresolved or definition-free `it` and `test` references as global test APIs. Its built-in `instanceof` repairs match constructor identifier names without scope analysis. These repairs use `Array.isArray` or `typeof`. They do not preserve boxed-primitive or shadowed-constructor behavior.
- The type-assertion import rule rejects runtime namespace imports and wildcard exports from `vitest`. It allows type-only imports and exports.
- The render-helper rule checks named runtime `render` imports and direct namespace `render` calls from `@testing-library/react` and `@testing-library/react/pure`. It resolves namespace import references.

- The migrated syntax rules match syntax, not resolved bindings. Their call and property checks match computed identifier keys by name, even when their value differs. Those checks do not match template keys or aliases with other names. The rule-contract check recognizes only the names `context` and `defineRule`. The `instanceof` check recognizes only a direct `expect` call. The type-assertion import rule checks imported and source re-export names, so renamed imports and re-exports still match.
- The object-type rule checks the immediate alias type. It allows object literals inside unions, intersections, and arrays. Parentheses alone do not change the parsed type.
- The migrated policy rules do not select file paths. Their ESLint configuration must supply the file scopes. The module-name rule reports unconditionally. The JSX rule checks syntax anywhere in the file.
