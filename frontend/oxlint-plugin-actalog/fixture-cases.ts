type FixtureCase = readonly [
  ruleId: string,
  fixtureFile: string,
  expectedNegativeMessages: readonly string[],
  expectedPositiveMessages?: readonly string[],
];

const NO_DISCARDED_RESULT_GUIDANCE =
  "Assign the result and check `isErr()`. Throw or return the error at the boundary: `const result = await operation(); if (result.isErr()) { throw result.error; } return result.value;`.";
const NO_QUERY_CLIENT_PROPS_GUIDANCE =
  "In a route file, read `trpc` and `queryClient` with `Route.useRouteContext()`. In a component that lives in its own file, read them with `trpcContext.useTRPC()` and `useQueryClient()` from `@tanstack/react-query`. Remove this prop.";
const NO_SILENT_TEST_PREREQUISITE_GUIDANCE =
  "Then continue the test. Import `expect` from `vitest` when the test file does not import it.";
const USE_EFFECT_IN_CUSTOM_HOOK_GUIDANCE =
  "Effects synchronize with external systems. Calculate derived values during render and handle user actions in event handlers. If external synchronization is necessary, put its setup and cleanup in a purpose-named hook such as `useWindowResize`. Do not hide it in `useMount` or `useUnmount`. Read https://react.dev/learn/you-might-not-need-an-effect.";
const USE_SHARED_RENDER_HELPER_GUIDANCE =
  "Import `renderComponent` from `#/tests/utils/renderers/renderers.mod` and call `renderComponent(jsx)`. The helper runs `userEvent.setup()` and returns the Testing Library result with `user`. Use the returned `user` for interactions. Do not bypass the helper with another import form.";

const NO_LATE_REQUEST_BODY_READ_GUIDANCE =
  "Read or clone it inside the MSW handler and store the value: `const bodies: unknown[] = []; const handler = vi.fn<HttpResponseResolver>(async ({ request }) => { bodies.push(await request.json()); return HttpResponse.json(response); });`. Import `vi` from `vitest` and `HttpResponseResolver` and `HttpResponse` from `msw`.";
const NO_MODULE_SCOPE_HTTP_CLIENT_GUIDANCE =
  "Create clients in `appBindingsMiddleware` for each request and read them with `getAppBindings()`.";
const PREFETCH_ROUTE_DATA_WITHOUT_WAITING_GUIDANCE =
  "Do not return the query promise. Await a route query only when a later optional route query needs its result: assign the result to a `const` and pass it to that later query.";
const REQUIRE_BACKEND_REQUEST_SIGNAL_GUIDANCE =
  "Pass the request AbortSignal as `{ signal: signal ?? null }` so request cancellation stops the backend call.";
const REQUIRE_KY_JSON_SCHEMA_GUIDANCE =
  "Pass the Zod response schema with `.json(schema)`. Ky validates the body; do not parse it again later.";
const REQUIRE_RELATIVE_BACKEND_PATH_GUIDANCE =
  'App bindings set the base URL; pass a relative path such as `"/api/health"` as the first argument.';

export const fixtureCases: readonly FixtureCase[] = [
  [
    "no-server-try-catch",
    "no-server-try-catch.ts",
    [
      "A server try/catch can catch programming errors as dependency failures. Await ResultAsync.fromPromise for the dependency call, check result.isErr(), then throw result.error at the tRPC boundary.",
      "A server try/catch can catch programming errors as dependency failures. Await ResultAsync.fromPromise for the dependency call, check result.isErr(), then throw result.error at the tRPC boundary.",
    ],
  ],
  [
    "no-server-module-state",
    "no-server-module-state.ts",
    [
      "Concurrent server requests share this module-scope let or var state. Move request-local mutation into request scope. Put request dependencies in `appBindingsMiddleware` and read them with `getAppBindings()`. Use `const` only when no request changes the value or its contents. Do not move the mutation into a module-scope object or array.",
      "Concurrent server requests share this module-scope let or var state. Move request-local mutation into request scope. Put request dependencies in `appBindingsMiddleware` and read them with `getAppBindings()`. Use `const` only when no request changes the value or its contents. Do not move the mutation into a module-scope object or array.",
      "Concurrent server requests share this module-scope let or var state. Move request-local mutation into request scope. Put request dependencies in `appBindingsMiddleware` and read them with `getAppBindings()`. Use `const` only when no request changes the value or its contents. Do not move the mutation into a module-scope object or array.",
      "Concurrent server requests share this module-scope let or var state. Move request-local mutation into request scope. Put request dependencies in `appBindingsMiddleware` and read them with `getAppBindings()`. Use `const` only when no request changes the value or its contents. Do not move the mutation into a module-scope object or array.",
      "Concurrent server requests share this module-scope let or var state. Move request-local mutation into request scope. Put request dependencies in `appBindingsMiddleware` and read them with `getAppBindings()`. Use `const` only when no request changes the value or its contents. Do not move the mutation into a module-scope object or array.",
    ],
  ],
  [
    "require-module-file-name",
    "require-module-file-name",
    [
      "This source file does not use a module file name. Rename it to use .mod.ts, .mod.tsx, .mod.server.ts, .mod.test.ts, .mod.test.tsx, or .mod.server.test.ts and update its imports.",
    ],
    [
      "This source file does not use a module file name. Rename it to use .mod.ts, .mod.tsx, .mod.server.ts, .mod.test.ts, .mod.test.tsx, or .mod.server.test.ts and update its imports.",
    ],
  ],
  [
    "require-module-jsx",
    "require-module-jsx.mod.tsx",
    [
      "This .mod.tsx file contains no JSX. Rename it to .mod.ts and update its imports.",
    ],
  ],
  [
    "require-rule-contract",
    "require-rule-contract.ts",
    [
      "context.report uses inline message text instead of a shared template. Add the template to meta.messages, then report with messageId and data so diagnostics stay consistent.",
      "context.report uses inline message text instead of a shared template. Add the template to meta.messages, then report with messageId and data so diagnostics stay consistent.",
      "context.report uses inline message text instead of a shared template. Add the template to meta.messages, then report with messageId and data so diagnostics stay consistent.",
      "context.report uses inline message text instead of a shared template. Add the template to meta.messages, then report with messageId and data so diagnostics stay consistent.",
      "context.report uses inline message text instead of a shared template. Add the template to meta.messages, then report with messageId and data so diagnostics stay consistent.",
      "This default export does not show the defineRule call that checks the rule contract. Use export default defineRule({ meta, create }) so the export states that contract.",
    ],
  ],
  [
    "no-e2e-network-mock",
    "no-e2e-network-mock.ts",
    [
      "route, routeFromHAR, and routeWebSocket replace real network behavior in an end-to-end test. Remove the mocking call and use the real frontend and backend services.",
      "route, routeFromHAR, and routeWebSocket replace real network behavior in an end-to-end test. Remove the mocking call and use the real frontend and backend services.",
      "route, routeFromHAR, and routeWebSocket replace real network behavior in an end-to-end test. Remove the mocking call and use the real frontend and backend services.",
      "route, routeFromHAR, and routeWebSocket replace real network behavior in an end-to-end test. Remove the mocking call and use the real frontend and backend services.",
      "route, routeFromHAR, and routeWebSocket replace real network behavior in an end-to-end test. Remove the mocking call and use the real frontend and backend services.",
      "route, routeFromHAR, and routeWebSocket replace real network behavior in an end-to-end test. Remove the mocking call and use the real frontend and backend services.",
      "route, routeFromHAR, and routeWebSocket replace real network behavior in an end-to-end test. Remove the mocking call and use the real frontend and backend services.",
      "route, routeFromHAR, and routeWebSocket replace real network behavior in an end-to-end test. Remove the mocking call and use the real frontend and backend services.",
      "route, routeFromHAR, and routeWebSocket replace real network behavior in an end-to-end test. Remove the mocking call and use the real frontend and backend services.",
      "route, routeFromHAR, and routeWebSocket replace real network behavior in an end-to-end test. Remove the mocking call and use the real frontend and backend services.",
    ],
  ],
  [
    "no-playwright-web-server",
    "no-playwright-web-server.ts",
    [
      "A webServer property makes Playwright start services. Remove webServer from defineConfig and start the frontend and backend before running the suite.",
      "A webServer property makes Playwright start services. Remove webServer from defineConfig and start the frontend and backend before running the suite.",
      "A webServer property makes Playwright start services. Remove webServer from defineConfig and start the frontend and backend before running the suite.",
      "A webServer property makes Playwright start services. Remove webServer from defineConfig and start the frontend and backend before running the suite.",
      "A webServer property makes Playwright start services. Remove webServer from defineConfig and start the frontend and backend before running the suite.",
    ],
  ],
  [
    "no-test-object-type",
    "no-test-object-type.ts",
    [
      "This declaration defines a test-local object type. Export a schema-derived type beside its schema, such as `export type X = z.output<typeof xSchema>`, and import it into this test. Do not keep a parallel test-only object type.",
      "This declaration defines a test-local object type. Export a schema-derived type beside its schema, such as `export type X = z.output<typeof xSchema>`, and import it into this test. Do not keep a parallel test-only object type.",
      "This declaration defines a test-local object type. Export a schema-derived type beside its schema, such as `export type X = z.output<typeof xSchema>`, and import it into this test. Do not keep a parallel test-only object type.",
      "This declaration defines a test-local object type. Export a schema-derived type beside its schema, such as `export type X = z.output<typeof xSchema>`, and import it into this test. Do not keep a parallel test-only object type.",
      "This declaration defines a test-local object type. Export a schema-derived type beside its schema, such as `export type X = z.output<typeof xSchema>`, and import it into this test. Do not keep a parallel test-only object type.",
    ],
  ],
  [
    "no-test-instanceof-assertion",
    "no-test-instanceof-assertion.ts",
    [
      "expect(value instanceof Type) does not narrow value for later assertions. Use expect.assert(value instanceof Type) first, then assert on the narrowed value.",
      "expect(value instanceof Type) does not narrow value for later assertions. Use expect.assert(value instanceof Type) first, then assert on the narrowed value.",
      "expect(value instanceof Type) does not narrow value for later assertions. Use expect.assert(value instanceof Type) first, then assert on the narrowed value.",
      "expect(value instanceof Type) does not narrow value for later assertions. Use expect.assert(value instanceof Type) first, then assert on the narrowed value.",
    ],
  ],
  [
    "no-test-type-assertion-import",
    "no-test-type-assertion-import.ts",
    [
      "expectTypeOf tests a static type. Remove this assertion. Put the expected type on the production declaration with `: ExpectedType`, or constrain the value with `satisfies ExpectedType`. TypeScript checks this contract during the type check. Use Vitest `expect(...)` only for runtime behavior.",
      "expectTypeOf tests a static type. Remove this assertion. Put the expected type on the production declaration with `: ExpectedType`, or constrain the value with `satisfies ExpectedType`. TypeScript checks this contract during the type check. Use Vitest `expect(...)` only for runtime behavior.",
      "expectTypeOf tests a static type. Remove this assertion. Put the expected type on the production declaration with `: ExpectedType`, or constrain the value with `satisfies ExpectedType`. TypeScript checks this contract during the type check. Use Vitest `expect(...)` only for runtime behavior.",
      "expectTypeOf tests a static type. Remove this assertion. Put the expected type on the production declaration with `: ExpectedType`, or constrain the value with `satisfies ExpectedType`. TypeScript checks this contract during the type check. Use Vitest `expect(...)` only for runtime behavior.",
      "expectTypeOf tests a static type. Remove this assertion. Put the expected type on the production declaration with `: ExpectedType`, or constrain the value with `satisfies ExpectedType`. TypeScript checks this contract during the type check. Use Vitest `expect(...)` only for runtime behavior.",
      "expectTypeOf tests a static type. Remove this assertion. Put the expected type on the production declaration with `: ExpectedType`, or constrain the value with `satisfies ExpectedType`. TypeScript checks this contract during the type check. Use Vitest `expect(...)` only for runtime behavior.",
      "expectTypeOf tests a static type. Remove this assertion. Put the expected type on the production declaration with `: ExpectedType`, or constrain the value with `satisfies ExpectedType`. TypeScript checks this contract during the type check. Use Vitest `expect(...)` only for runtime behavior.",
      "expectTypeOf tests a static type. Remove this assertion. Put the expected type on the production declaration with `: ExpectedType`, or constrain the value with `satisfies ExpectedType`. TypeScript checks this contract during the type check. Use Vitest `expect(...)` only for runtime behavior.",
    ],
  ],
  [
    "require-module-jsx",
    "require-module-jsx-fragment.mod.tsx",
    [
      "This .mod.tsx file contains no JSX. Rename it to .mod.ts and update its imports.",
    ],
  ],
  [
    "require-rule-contract",
    "require-rule-contract-exports",
    [
      "This default export does not show the defineRule call that checks the rule contract. Use export default defineRule({ meta, create }) so the export states that contract.",
      "This default export does not show the defineRule call that checks the rule contract. Use export default defineRule({ meta, create }) so the export states that contract.",
    ],
  ],

  [
    "no-discarded-result",
    "no-discarded-result.server.ts",
    [
      `\`ResultAsync.fromPromise\` discards a neverthrow result. ${NO_DISCARDED_RESULT_GUIDANCE}`,
      `\`ResultAsync.fromSafePromise\` discards a neverthrow result. ${NO_DISCARDED_RESULT_GUIDANCE}`,
      `\`Result.fromThrowable\` discards a neverthrow result. ${NO_DISCARDED_RESULT_GUIDANCE}`,
      `\`ResultAsync.fromThrowable\` discards a neverthrow result. ${NO_DISCARDED_RESULT_GUIDANCE}`,
      `\`ok\` discards a neverthrow result. ${NO_DISCARDED_RESULT_GUIDANCE}`,
      `\`safeTry\` discards a neverthrow result. ${NO_DISCARDED_RESULT_GUIDANCE}`,
      `\`Result.combine\` discards a neverthrow result. ${NO_DISCARDED_RESULT_GUIDANCE}`,
      `\`AsyncResult.fromPromise\` discards a neverthrow result. ${NO_DISCARDED_RESULT_GUIDANCE}`,
      `\`success\` discards a neverthrow result. ${NO_DISCARDED_RESULT_GUIDANCE}`,
      `\`results.ok\` discards a neverthrow result. ${NO_DISCARDED_RESULT_GUIDANCE}`,
      `\`results.ResultAsync.combine\` discards a neverthrow result. ${NO_DISCARDED_RESULT_GUIDANCE}`,
    ],
  ],
  [
    "no-late-request-body-read",
    "no-late-request-body-read.test.ts",
    [
      `\`handler.mock.calls[0]?.[0].request.json()\` reads a request body from a Vitest mock record. Ky can consume the body first. ${NO_LATE_REQUEST_BODY_READ_GUIDANCE}`,
      `\`handler.mock.lastCall?.[0].request.text()\` reads a request body from a Vitest mock record. Ky can consume the body first. ${NO_LATE_REQUEST_BODY_READ_GUIDANCE}`,
      `\`handler.mock.calls.at(-1)?.[0].request.formData()\` reads a request body from a Vitest mock record. Ky can consume the body first. ${NO_LATE_REQUEST_BODY_READ_GUIDANCE}`,
      `\`handlerInfo.request.arrayBuffer()\` reads a request body from a Vitest mock record. Ky can consume the body first. ${NO_LATE_REQUEST_BODY_READ_GUIDANCE}`,
      `\`saved.blob()\` reads a request body from a Vitest mock record. Ky can consume the body first. ${NO_LATE_REQUEST_BODY_READ_GUIDANCE}`,
      `\`request.clone()\` reads a request body from a Vitest mock record. Ky can consume the body first. ${NO_LATE_REQUEST_BODY_READ_GUIDANCE}`,
      `\`input.json()\` reads a request body from a Vitest mock record. Ky can consume the body first. ${NO_LATE_REQUEST_BODY_READ_GUIDANCE}`,
      `\`handler.mock.calls[index]?.[0].request.json()\` reads a request body from a Vitest mock record. Ky can consume the body first. ${NO_LATE_REQUEST_BODY_READ_GUIDANCE}`,
    ],
  ],
  [
    "no-module-scope-http-client",
    "no-module-scope-http-client.ts",
    [
      `\`request.extend\` creates an HTTP client at module scope. ${NO_MODULE_SCOPE_HTTP_CLIENT_GUIDANCE}`,
      `\`alias.create\` creates an HTTP client at module scope. ${NO_MODULE_SCOPE_HTTP_CLIENT_GUIDANCE}`,
      `\`buildClient\` creates an HTTP client at module scope. ${NO_MODULE_SCOPE_HTTP_CLIENT_GUIDANCE}`,
      `\`telemetry.createTelemetryHttpClient\` creates an HTTP client at module scope. ${NO_MODULE_SCOPE_HTTP_CLIENT_GUIDANCE}`,
      `\`kyModule.default.create\` creates an HTTP client at module scope. ${NO_MODULE_SCOPE_HTTP_CLIENT_GUIDANCE}`,
      `\`makeClient\` creates an HTTP client at module scope. ${NO_MODULE_SCOPE_HTTP_CLIENT_GUIDANCE}`,
    ],
  ],
  ["no-module-scope-http-client", "backend-request-scope.server.test.ts", []],
  [
    "no-query-client-props",
    "no-query-client-props.tsx",
    [
      `\`routeRpc\` passes a query client through the \`trpc\` prop. ${NO_QUERY_CLIENT_PROPS_GUIDANCE}`,
      `\`routeCache\` passes a query client through the \`queryClient\` prop. ${NO_QUERY_CLIENT_PROPS_GUIDANCE}`,
      `\`client\` passes a query client through the \`client\` prop. ${NO_QUERY_CLIENT_PROPS_GUIDANCE}`,
      `\`alias\` passes a query client through the \`alias\` prop. ${NO_QUERY_CLIENT_PROPS_GUIDANCE}`,
      `\`readCache()\` passes a query client through the \`direct\` prop. ${NO_QUERY_CLIENT_PROPS_GUIDANCE}`,
      `\`rpc.useTRPC()\` passes a query client through the \`rpc\` prop. ${NO_QUERY_CLIENT_PROPS_GUIDANCE}`,
      `\`"wrong"\` passes a query client through the \`trpc\` prop. ${NO_QUERY_CLIENT_PROPS_GUIDANCE}`,
      `\`null\` passes a query client through the \`queryClient\` prop. ${NO_QUERY_CLIENT_PROPS_GUIDANCE}`,
      `\`cache\` passes a query client through the \`client\` prop. ${NO_QUERY_CLIENT_PROPS_GUIDANCE}`,
      `\`cache\` passes a query client through the \`queryClient\` prop. ${NO_QUERY_CLIENT_PROPS_GUIDANCE}`,
    ],
  ],
  [
    "no-silent-test-prerequisite",
    "no-silent-test-prerequisite.test.ts",
    [
      `The \`!ready\` test prerequisite guard uses a bare \`return\` in \`test.each([false])\`. This return makes the test pass without its behavior assertions. Replace the guard exit with \`expect(ready).toBeTruthy()\`. ${NO_SILENT_TEST_PREREQUISITE_GUIDANCE}`,
      `The \`value === undefined\` test prerequisite guard uses a bare \`return\` in \`test\`. This return makes the test pass without its behavior assertions. Replace the guard exit with \`expect((value === undefined)).toBeFalsy()\`. ${NO_SILENT_TEST_PREREQUISITE_GUIDANCE}`,
    ],
  ],
  [
    "prefetch-route-data-without-waiting",
    "prefetch-route-data-without-waiting.ts",
    [
      `\`cache.query(options)\` waits for route query data. Start it without waiting: \`void cache.query(options).catch(() => null)\`. ${PREFETCH_ROUTE_DATA_WITHOUT_WAITING_GUIDANCE}`,
      `\`cache.prefetchQuery(options)\` waits for route query data. Start it without waiting: \`void cache.prefetchQuery(options).catch(() => null)\`. ${PREFETCH_ROUTE_DATA_WITHOUT_WAITING_GUIDANCE}`,
      "`cache.query(options)` drops a route query promise without an error handler. Use `void cache.query(options).catch(() => null)`.",
      `\`context.queryClient.query(options)\` waits for route query data. Start it without waiting: \`void context.queryClient.query(options).catch(() => null)\`. ${PREFETCH_ROUTE_DATA_WITHOUT_WAITING_GUIDANCE}`,
      "`queryClient.query(options)` drops a route query promise without an error handler. Use `void queryClient.query(options).catch(() => null)`.",
      "`queryClient.query(options)` drops a route query promise without an error handler. Use `void queryClient.query(options).catch(() => null)`.",
      "`queryClient.query(options)` drops a route query promise without an error handler. Use `void queryClient.query(options).catch(() => null)`.",
      `\`queryClient["fetchQuery"](options)\` waits for route query data. Start it without waiting: \`void queryClient["fetchQuery"](options).catch(() => null)\`. ${PREFETCH_ROUTE_DATA_WITHOUT_WAITING_GUIDANCE}`,
      `\`cache.query(laterOptions(required))\` waits for route query data. Start it without waiting: \`void cache.query(laterOptions(required)).catch(() => null)\`. ${PREFETCH_ROUTE_DATA_WITHOUT_WAITING_GUIDANCE}`,
      `\`cache.ensureQueryData(options)\` waits for route query data. Start it without waiting: \`void cache.ensureQueryData(options).catch(() => null)\`. ${PREFETCH_ROUTE_DATA_WITHOUT_WAITING_GUIDANCE}`,
      "`cache.query(laterOptions(required))` drops a route query promise without an error handler. Use `void cache.query(laterOptions(required)).catch(() => null)`.",
      `\`cache.ensureQueryData(options)\` waits for route query data. Start it without waiting: \`void cache.ensureQueryData(options).catch(() => null)\`. ${PREFETCH_ROUTE_DATA_WITHOUT_WAITING_GUIDANCE}`,
      `\`cache.ensureQueryData(options)\` waits for route query data. Start it without waiting: \`void cache.ensureQueryData(options).catch(() => null)\`. ${PREFETCH_ROUTE_DATA_WITHOUT_WAITING_GUIDANCE}`,
      `\`cache.ensureQueryData(options)\` waits for route query data. Start it without waiting: \`void cache.ensureQueryData(options).catch(() => null)\`. ${PREFETCH_ROUTE_DATA_WITHOUT_WAITING_GUIDANCE}`,
      `\`cache.ensureQueryData(options)\` waits for route query data. Start it without waiting: \`void cache.ensureQueryData(options).catch(() => null)\`. ${PREFETCH_ROUTE_DATA_WITHOUT_WAITING_GUIDANCE}`,
    ],
  ],
  [
    "require-backend-request-signal",
    "require-backend-request-signal.server.ts",
    [
      `\`client.get\` must pass an options object literal with an explicit \`signal\` property after all spreads. ${REQUIRE_BACKEND_REQUEST_SIGNAL_GUIDANCE}`,
      `\`client.post\` must pass an options object literal with an explicit \`signal\` property after all spreads. ${REQUIRE_BACKEND_REQUEST_SIGNAL_GUIDANCE}`,
      `\`client.put\` must pass an options object literal with an explicit \`signal\` property after all spreads. ${REQUIRE_BACKEND_REQUEST_SIGNAL_GUIDANCE}`,
      `\`client.delete\` must pass an options object literal with an explicit \`signal\` property after all spreads. ${REQUIRE_BACKEND_REQUEST_SIGNAL_GUIDANCE}`,
      `\`readBindings().httpClient.get\` must pass an options object literal with an explicit \`signal\` property after all spreads. ${REQUIRE_BACKEND_REQUEST_SIGNAL_GUIDANCE}`,
      `\`client.get\` must pass an options object literal with an explicit \`signal\` property after all spreads. ${REQUIRE_BACKEND_REQUEST_SIGNAL_GUIDANCE}`,
      `\`alias["get"]\` must pass an options object literal with an explicit \`signal\` property after all spreads. ${REQUIRE_BACKEND_REQUEST_SIGNAL_GUIDANCE}`,
    ],
  ],
  [
    "require-backend-request-signal",
    "backend-request-scope.server.test.ts",
    [],
  ],
  [
    "require-colocated-test",
    "require-colocated-test",
    [
      "`src/a-orphan.mod.test.ts` has no matching source module. Move it beside the module it tests and rename it to start with that module's stem, such as `src/<module>/<module>.mod.test.ts`.",
      "`src/b-wrong-place/c-widget-extra.mod.test.tsx` is not beside `src/c-widget/c-widget.mod.tsx`. Move it to `src/c-widget/c-widget-extra.mod.test.tsx` and update its imports.",
      "`src/d-server/api-split.mod.test.ts` tests server module `src/d-server/api-split.mod.server.ts`. Rename it to `src/d-server/api-split.mod.server.test.ts` so Vitest uses the node environment.",
      "`src/e-server-tsx/service.mod.server.test.tsx` tests server module `src/e-server-tsx/service.mod.server.ts`. Rename it to `src/e-server-tsx/service.mod.server.test.ts` so Vitest uses the node environment.",
      "`src/routes/-missing.test.tsx` has no matching source module. Move it beside the module it tests and rename it to start with that module's stem, such as `src/routes/-<route>.test.tsx`.",
    ],
  ],
  [
    "require-ky-json-schema",
    "require-ky-json-schema.server.ts",
    [
      `\`client.get\` calls \`.json()\` without a response schema. ${REQUIRE_KY_JSON_SCHEMA_GUIDANCE}`,
      `\`request\` calls \`.json()\` without a response schema. ${REQUIRE_KY_JSON_SCHEMA_GUIDANCE}`,
      `\`request.get\` calls \`.json()\` without a response schema. ${REQUIRE_KY_JSON_SCHEMA_GUIDANCE}`,
      `\`fetchJson.post\` calls \`.json()\` without a response schema. ${REQUIRE_KY_JSON_SCHEMA_GUIDANCE}`,
      `\`kyModule.default\` calls \`.json()\` without a response schema. ${REQUIRE_KY_JSON_SCHEMA_GUIDANCE}`,
    ],
  ],
  [
    "require-relative-backend-path",
    "require-relative-backend-path.server.ts",
    [
      `\`client.get\` must use a path that starts with a single \`/\`. ${REQUIRE_RELATIVE_BACKEND_PATH_GUIDANCE}`,
      `\`client.post\` must use a path that starts with a single \`/\`. ${REQUIRE_RELATIVE_BACKEND_PATH_GUIDANCE}`,
      `\`client.put\` must use a path that starts with a single \`/\`. ${REQUIRE_RELATIVE_BACKEND_PATH_GUIDANCE}`,
      `\`client.patch\` must use a path that starts with a single \`/\`. ${REQUIRE_RELATIVE_BACKEND_PATH_GUIDANCE}`,
      `\`client.delete\` must use a path that starts with a single \`/\`. ${REQUIRE_RELATIVE_BACKEND_PATH_GUIDANCE}`,
      `\`client.head\` must use a path that starts with a single \`/\`. ${REQUIRE_RELATIVE_BACKEND_PATH_GUIDANCE}`,
      `\`readBindings().httpClient.get\` must use a path that starts with a single \`/\`. ${REQUIRE_RELATIVE_BACKEND_PATH_GUIDANCE}`,
    ],
  ],
  ["require-relative-backend-path", "backend-request-scope.server.test.ts", []],
  [
    "require-strict-msw-server",
    "require-strict-msw-server.test.ts",
    [
      '`createServer()` creates an unnamed MSW server. Assign it with `const server = createServer();`. Call `server.listen({ onUnhandledFrame: "error" })`, `server.resetHandlers()` inside an `afterEach` callback, and `server.close()` inside an `afterAll` callback. Import the hooks from `vitest`.',
      '`missing` is missing strict MSW lifecycle calls. Call `missing.listen({ onUnhandledFrame: "error" })`, `missing.resetHandlers()` inside an `afterEach` callback, and `missing.close()` inside an `afterAll` callback. Import the hooks from `vitest`.',
      '`warning` is missing strict MSW lifecycle calls. Call `warning.listen({ onUnhandledFrame: "error" })`, `warning.resetHandlers()` inside an `afterEach` callback, and `warning.close()` inside an `afterAll` callback. Import the hooks from `vitest`.',
      '`warning.listen` does not set `onUnhandledFrame` to `"error"`. Call `warning.listen({ onUnhandledFrame: "error" })`, `warning.resetHandlers()` inside an `afterEach` callback, and `warning.close()` inside an `afterAll` callback. Import the hooks from `vitest`.',
      '`outside` is missing strict MSW lifecycle calls. Call `outside.listen({ onUnhandledFrame: "error" })`, `outside.resetHandlers()` inside an `afterEach` callback, and `outside.close()` inside an `afterAll` callback. Import the hooks from `vitest`.',
      '`shadowed` is missing strict MSW lifecycle calls. Call `shadowed.listen({ onUnhandledFrame: "error" })`, `shadowed.resetHandlers()` inside an `afterEach` callback, and `shadowed.close()` inside an `afterAll` callback. Import the hooks from `vitest`.',
      '`legacy` is missing strict MSW lifecycle calls. Call `legacy.listen({ onUnhandledFrame: "error" })`, `legacy.resetHandlers()` inside an `afterEach` callback, and `legacy.close()` inside an `afterAll` callback. Import the hooks from `vitest`.',
      '`legacy.listen` does not set `onUnhandledFrame` to `"error"`. Call `legacy.listen({ onUnhandledFrame: "error" })`, `legacy.resetHandlers()` inside an `afterEach` callback, and `legacy.close()` inside an `afterAll` callback. Import the hooks from `vitest`.',
      '`noOptions` is missing strict MSW lifecycle calls. Call `noOptions.listen({ onUnhandledFrame: "error" })`, `noOptions.resetHandlers()` inside an `afterEach` callback, and `noOptions.close()` inside an `afterAll` callback. Import the hooks from `vitest`.',
      '`noOptions.listen` does not set `onUnhandledFrame` to `"error"`. Call `noOptions.listen({ onUnhandledFrame: "error" })`, `noOptions.resetHandlers()` inside an `afterEach` callback, and `noOptions.close()` inside an `afterAll` callback. Import the hooks from `vitest`.',
    ],
  ],
  [
    "use-effect-in-custom-hook",
    "use-effect-in-custom-hook.tsx",
    [
      `React \`useEffect\` is outside a named custom hook. ${USE_EFFECT_IN_CUSTOM_HOOK_GUIDANCE}`,
      `React \`declarationEffect\` is outside a named custom hook. ${USE_EFFECT_IN_CUSTOM_HOOK_GUIDANCE}`,
      `React \`React.useEffect\` is outside a named custom hook. ${USE_EFFECT_IN_CUSTOM_HOOK_GUIDANCE}`,
      `React \`ReactNamespace["useEffect"]\` is outside a named custom hook. ${USE_EFFECT_IN_CUSTOM_HOOK_GUIDANCE}`,
      `React \`FinalNamespace.useEffect\` is outside a named custom hook. ${USE_EFFECT_IN_CUSTOM_HOOK_GUIDANCE}`,
      `Do not extract React \`savedEffect\`. Call it directly inside a named custom hook. Extraction hides the call owner. ${USE_EFFECT_IN_CUSTOM_HOOK_GUIDANCE}`,
      `Do not extract React \`SavedNamespace.useEffect\`. Call it directly inside a named custom hook. Extraction hides the call owner. ${USE_EFFECT_IN_CUSTOM_HOOK_GUIDANCE}`,
      `Do not extract React \`DestructuredNamespace.useEffect\`. Call it directly inside a named custom hook. Extraction hides the call owner. ${USE_EFFECT_IN_CUSTOM_HOOK_GUIDANCE}`,
      `React \`wrappedOwnerEffect\` is outside a named custom hook. ${USE_EFFECT_IN_CUSTOM_HOOK_GUIDANCE}`,
      `React \`callbackEffect\` is outside a named custom hook. ${USE_EFFECT_IN_CUSTOM_HOOK_GUIDANCE}`,
    ],
  ],
  [
    "use-shared-render-helper",
    "use-shared-render-helper.test.tsx",
    [
      `Do not use \`render\` from the \`@testing-library/react\` package directly. ${USE_SHARED_RENDER_HELPER_GUIDANCE}`,
      `Do not use \`renderAgain\` from the \`@testing-library/react\` package directly. ${USE_SHARED_RENDER_HELPER_GUIDANCE}`,
      `Do not use \`pureRender\` from the \`@testing-library/react/pure\` package directly. ${USE_SHARED_RENDER_HELPER_GUIDANCE}`,
      `Do not use \`testingLibrary.render\` from the \`@testing-library/react\` package directly. ${USE_SHARED_RENDER_HELPER_GUIDANCE}`,
    ],
  ],
];
