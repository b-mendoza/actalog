type FixtureCase = readonly [
  ruleId: string,
  fixtureFile: string,
  expectedNegativeMessages: readonly string[],
];

const NO_SERVER_TRY_CATCH_GUIDANCE =
  "A server catch clause can treat programming errors as dependency failures. Await ResultAsync.fromPromise for the dependency call, check result.isErr(), then throw result.error at the tRPC boundary. Use try/finally without catch for cleanup.";
const NO_SERVER_MODULE_STATE_GUIDANCE =
  "Concurrent server requests share this module-scope let or var state. Move request-local mutation into request scope. Put request dependencies in `appBindingsMiddleware` and read them with `getAppBindings()`. Use `const` only when no request changes the value or its contents. Do not move the mutation into a module-scope object or array.";
const REQUIRE_MODULE_JSX_GUIDANCE =
  "This .mod.tsx file contains no JSX. Rename it to .mod.ts and update its imports.";
const REQUIRE_RULE_CONTRACT_GUIDANCE =
  "context.report uses inline message text instead of a shared template. Add the template to meta.messages, then report with messageId and data so diagnostics stay consistent.";
const REQUIRE_RULE_CONTRACT_DEFAULT_GUIDANCE =
  "This default export does not show the defineRule call that checks the rule contract. Use export default defineRule({ meta, create }) so the export states that contract.";
const NO_E2E_NETWORK_MOCK_GUIDANCE =
  "route, routeFromHAR, and routeWebSocket replace real network behavior in an end-to-end test. Remove the mocking call and use the real frontend and backend services.";
const NO_PLAYWRIGHT_WEB_SERVER_GUIDANCE =
  "A webServer property makes Playwright start services. Remove webServer from defineConfig and start the frontend and backend before running the suite.";
const NO_TEST_OBJECT_TYPE_GUIDANCE =
  "This declaration defines a test-local object type. Export a schema-derived type beside its schema, such as `export type X = z.output<typeof xSchema>`, and import it into this test. Do not keep a parallel test-only object type.";
const NO_TEST_INSTANCEOF_ASSERTION_GUIDANCE =
  'expect(value instanceof Type) checks a boolean and does not narrow value for later assertions. Use expect.assert(value instanceof Type) before assertions that need the narrowed value. unicorn/no-instanceof-builtins rejects instanceof with Array, Function, String, Number, Boolean, BigInt, and Symbol. For Array, use expect.assert(Array.isArray(value)). For the other six types, use a typeof check, such as expect.assert(typeof value === "string"). For a negative check, use expect(value).not.toBeInstanceOf(Type).';
const NO_TEST_TYPE_ASSERTION_IMPORT_GUIDANCE =
  "expectTypeOf tests a static type. Remove this assertion. Put the expected type on the production declaration with `: ExpectedType`, or constrain the value with `satisfies ExpectedType`. TypeScript checks this contract during the type check. Use Vitest `expect(...)` only for runtime behavior.";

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

const placementMessage = (source: string) =>
  `This function defines the literal \`${source}\`. The literal uses no binding from an enclosing function or block. The function creates a new object or array each time it evaluates the literal. Fixed data is an input to the function. Move fixed data to a named module-scope constant. If the function changes or computes the value, pass it in as an argument or build it without the literal. If the function returns the constant or passes it to other code, give the receiver a copy when the receiver can change it. If the receiver compares objects by identity or uses them as keys, keep only the fixed inputs at module scope. Pass them in as arguments and build a new object where the literal is now.`;

export const fixtureCases: readonly FixtureCase[] = [
  [
    "no-function-scope-static-literal",
    "no-function-scope-static-literal.ts",
    [
      placementMessage("[K]"),
      placementMessage("{ tag: K }"),
      placementMessage("[K]"),
      placementMessage("{ [K]: true }"),
      placementMessage("{ ...BASE }"),
      placementMessage("[K]"),
      placementMessage("[K]"),
      placementMessage("{ K }"),
      placementMessage(`[\`\${K}\${sep}\`]`),
      placementMessage("{ map: (item: string) => item }"),
      placementMessage("{ now: Date.now() }"),
      placementMessage("[{}, []]"),
      placementMessage("[K]"),
      placementMessage("[K]"),
      placementMessage("{ arguments: K }"),
      placementMessage("[K]"),
      placementMessage('["active", "archived", "scheduled", "...'),
      placementMessage('{ kind: "in progress" as const, }'),
    ],
  ],
  [
    "no-function-scope-static-literal",
    "no-function-scope-static-literal-jsx.tsx",
    [placementMessage('{ color: "red" }'), placementMessage("[<span />]")],
  ],
  [
    "no-function-scope-static-literal",
    "no-function-scope-static-literal-defaults.ts",
    ["[K]", "{ active: true }", "{ active: true }"].map((source) =>
      placementMessage(source),
    ),
  ],
  [
    "no-function-scope-static-literal",
    "no-function-scope-static-literal-nesting.ts",
    [placementMessage("[true]"), placementMessage("{ flags: [true] }")],
  ],
  [
    "require-start-csrf-middleware",
    "require-start-csrf-middleware.ts",
    [
      "This createStart callback omits CSRF middleware, so cross-site requests can run server functions. Add a createCsrfMiddleware binding before app bindings: `const csrf = createCsrfMiddleware(); createStart(() => ({ requestMiddleware: [csrf, appBindingsMiddleware] }));`.",
      "This createStart callback omits CSRF middleware, so cross-site requests can run server functions. Add a createCsrfMiddleware binding before app bindings: `const csrf = createCsrfMiddleware(); createStart(() => ({ requestMiddleware: [csrf, appBindingsMiddleware] }));`.",
      "This createStart callback omits CSRF middleware, so cross-site requests can run server functions. Add a createCsrfMiddleware binding before app bindings: `const csrf = createCsrfMiddleware(); createStart(() => ({ requestMiddleware: [csrf, appBindingsMiddleware] }));`.",
      "This createStart callback omits CSRF middleware, so cross-site requests can run server functions. Add a createCsrfMiddleware binding before app bindings: `const csrf = createCsrfMiddleware(); createStart(() => ({ requestMiddleware: [csrf, appBindingsMiddleware] }));`.",
      "This createStart callback omits CSRF middleware, so cross-site requests can run server functions. Add a createCsrfMiddleware binding before app bindings: `const csrf = createCsrfMiddleware(); createStart(() => ({ requestMiddleware: [csrf, appBindingsMiddleware] }));`.",
    ],
  ],
  [
    "no-module-scope-time",
    "no-module-scope-time.ts",
    [
      "This clock read runs at module scope, so later requests reuse the process start time. Read the clock inside the function that needs it or pass the time in: `function createRecord() { return { createdAt: new Date() }; }`.",
      "This clock read runs at module scope, so later requests reuse the process start time. Read the clock inside the function that needs it or pass the time in: `function createRecord() { return { createdAt: new Date() }; }`.",
      "This clock read runs at module scope, so later requests reuse the process start time. Read the clock inside the function that needs it or pass the time in: `function createRecord() { return { createdAt: new Date() }; }`.",
    ],
  ],
  [
    "no-playwright-elapsed-wait",
    "no-playwright-elapsed-wait.ts",
    [
      'This elapsed-time wait does not prove that the app finished its work, so the test can pass too early. Install the Playwright clock before navigation and advance it by the duration of the app timer. Declare that duration as a named constant in the test file, such as `const APP_SETTLE_TIME_MS = 2500;`. Then use `await page.clock.install(); await page.goto("/"); await page.clock.runFor(APP_SETTLE_TIME_MS);`. Or wait for an observable app signal.',
      'This elapsed-time wait does not prove that the app finished its work, so the test can pass too early. Install the Playwright clock before navigation and advance it by the duration of the app timer. Declare that duration as a named constant in the test file, such as `const APP_SETTLE_TIME_MS = 2500;`. Then use `await page.clock.install(); await page.goto("/"); await page.clock.runFor(APP_SETTLE_TIME_MS);`. Or wait for an observable app signal.',
      'This elapsed-time wait does not prove that the app finished its work, so the test can pass too early. Install the Playwright clock before navigation and advance it by the duration of the app timer. Declare that duration as a named constant in the test file, such as `const APP_SETTLE_TIME_MS = 2500;`. Then use `await page.clock.install(); await page.goto("/"); await page.clock.runFor(APP_SETTLE_TIME_MS);`. Or wait for an observable app signal.',
      'This elapsed-time wait does not prove that the app finished its work, so the test can pass too early. Install the Playwright clock before navigation and advance it by the duration of the app timer. Declare that duration as a named constant in the test file, such as `const APP_SETTLE_TIME_MS = 2500;`. Then use `await page.clock.install(); await page.goto("/"); await page.clock.runFor(APP_SETTLE_TIME_MS);`. Or wait for an observable app signal.',
      'This elapsed-time wait does not prove that the app finished its work, so the test can pass too early. Install the Playwright clock before navigation and advance it by the duration of the app timer. Declare that duration as a named constant in the test file, such as `const APP_SETTLE_TIME_MS = 2500;`. Then use `await page.clock.install(); await page.goto("/"); await page.clock.runFor(APP_SETTLE_TIME_MS);`. Or wait for an observable app signal.',
      'This elapsed-time wait does not prove that the app finished its work, so the test can pass too early. Install the Playwright clock before navigation and advance it by the duration of the app timer. Declare that duration as a named constant in the test file, such as `const APP_SETTLE_TIME_MS = 2500;`. Then use `await page.clock.install(); await page.goto("/"); await page.clock.runFor(APP_SETTLE_TIME_MS);`. Or wait for an observable app signal.',
      'This elapsed-time wait does not prove that the app finished its work, so the test can pass too early. Install the Playwright clock before navigation and advance it by the duration of the app timer. Declare that duration as a named constant in the test file, such as `const APP_SETTLE_TIME_MS = 2500;`. Then use `await page.clock.install(); await page.goto("/"); await page.clock.runFor(APP_SETTLE_TIME_MS);`. Or wait for an observable app signal.',
      'This elapsed-time wait does not prove that the app finished its work, so the test can pass too early. Install the Playwright clock before navigation and advance it by the duration of the app timer. Declare that duration as a named constant in the test file, such as `const APP_SETTLE_TIME_MS = 2500;`. Then use `await page.clock.install(); await page.goto("/"); await page.clock.runFor(APP_SETTLE_TIME_MS);`. Or wait for an observable app signal.',
      'This elapsed-time wait does not prove that the app finished its work, so the test can pass too early. Install the Playwright clock before navigation and advance it by the duration of the app timer. Declare that duration as a named constant in the test file, such as `const APP_SETTLE_TIME_MS = 2500;`. Then use `await page.clock.install(); await page.goto("/"); await page.clock.runFor(APP_SETTLE_TIME_MS);`. Or wait for an observable app signal.',
    ],
  ],
  [
    "no-cwd-relative-recursive-rm",
    "no-cwd-relative-recursive-rm.ts",
    [
      'This recursive removal uses a working-directory-relative path, so running the script elsewhere can delete unrelated files. Anchor the path to the script: `rm(path.join(import.meta.dirname, "..", target), { recursive: true });`.',
      'This recursive removal uses a working-directory-relative path, so running the script elsewhere can delete unrelated files. Anchor the path to the script: `rm(path.join(import.meta.dirname, "..", target), { recursive: true });`.',
      'This recursive removal uses a working-directory-relative path, so running the script elsewhere can delete unrelated files. Anchor the path to the script: `rm(path.join(import.meta.dirname, "..", target), { recursive: true });`.',
      'This recursive removal uses a working-directory-relative path, so running the script elsewhere can delete unrelated files. Anchor the path to the script: `rm(path.join(import.meta.dirname, "..", target), { recursive: true });`.',
      'This recursive removal uses a working-directory-relative path, so running the script elsewhere can delete unrelated files. Anchor the path to the script: `rm(path.join(import.meta.dirname, "..", target), { recursive: true });`.',
    ],
  ],
  [
    "require-fetch-body-handling",
    "require-fetch-body-handling.ts",
    [
      "This fetch response body is not handled on an exit path, so its connection and buffer can stay allocated until garbage collection. Read, transfer, or cancel the response before exit: `await response.body?.cancel();`.",
      "This fetch response body is not handled on an exit path, so its connection and buffer can stay allocated until garbage collection. Read, transfer, or cancel the response before exit: `await response.body?.cancel();`.",
      "This fetch response body is read before its status, so an error response can allocate a large body before rejection. Check status first: `if (!response.ok) { await response.body?.cancel(); return; } const body = await response.json();`.",
      "This fetch response body is not handled on an exit path, so its connection and buffer can stay allocated until garbage collection. Read, transfer, or cancel the response before exit: `await response.body?.cancel();`.",
    ],
  ],

  [
    "no-server-try-catch",
    "no-server-try-catch.ts",
    [NO_SERVER_TRY_CATCH_GUIDANCE],
  ],
  [
    "no-server-module-state",
    "no-server-module-state.ts",
    [
      NO_SERVER_MODULE_STATE_GUIDANCE,
      NO_SERVER_MODULE_STATE_GUIDANCE,
      NO_SERVER_MODULE_STATE_GUIDANCE,
    ],
  ],
  ["require-module-jsx", "require-module-jsx", [REQUIRE_MODULE_JSX_GUIDANCE]],
  [
    "require-rule-contract",
    "require-rule-contract.ts",
    [
      REQUIRE_RULE_CONTRACT_GUIDANCE,
      REQUIRE_RULE_CONTRACT_GUIDANCE,
      REQUIRE_RULE_CONTRACT_GUIDANCE,
      REQUIRE_RULE_CONTRACT_DEFAULT_GUIDANCE,
    ],
  ],
  [
    "no-e2e-network-mock",
    "no-e2e-network-mock.ts",
    [
      NO_E2E_NETWORK_MOCK_GUIDANCE,
      NO_E2E_NETWORK_MOCK_GUIDANCE,
      NO_E2E_NETWORK_MOCK_GUIDANCE,
      NO_E2E_NETWORK_MOCK_GUIDANCE,
      NO_E2E_NETWORK_MOCK_GUIDANCE,
      NO_E2E_NETWORK_MOCK_GUIDANCE,
      NO_E2E_NETWORK_MOCK_GUIDANCE,
      NO_E2E_NETWORK_MOCK_GUIDANCE,
      NO_E2E_NETWORK_MOCK_GUIDANCE,
    ],
  ],
  [
    "no-playwright-web-server",
    "no-playwright-web-server.ts",
    [NO_PLAYWRIGHT_WEB_SERVER_GUIDANCE, NO_PLAYWRIGHT_WEB_SERVER_GUIDANCE],
  ],
  [
    "no-test-object-type",
    "no-test-object-type.ts",
    [NO_TEST_OBJECT_TYPE_GUIDANCE, NO_TEST_OBJECT_TYPE_GUIDANCE],
  ],
  [
    "no-test-instanceof-assertion",
    "no-test-instanceof-assertion.ts",
    [
      NO_TEST_INSTANCEOF_ASSERTION_GUIDANCE,
      NO_TEST_INSTANCEOF_ASSERTION_GUIDANCE,
      NO_TEST_INSTANCEOF_ASSERTION_GUIDANCE,
    ],
  ],
  [
    "no-test-type-assertion-import",
    "no-test-type-assertion-import.ts",
    [
      NO_TEST_TYPE_ASSERTION_IMPORT_GUIDANCE,
      NO_TEST_TYPE_ASSERTION_IMPORT_GUIDANCE,
      NO_TEST_TYPE_ASSERTION_IMPORT_GUIDANCE,
      NO_TEST_TYPE_ASSERTION_IMPORT_GUIDANCE,
      NO_TEST_TYPE_ASSERTION_IMPORT_GUIDANCE,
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
      `\`untypedMock.mock.calls[0]![0].json()\` reads a request body from a Vitest mock record. Ky can consume the body first. ${NO_LATE_REQUEST_BODY_READ_GUIDANCE}`,
      `\`optionalRequestMock.mock.calls[0]![0]?.clone()\` reads a request body from a Vitest mock record. Ky can consume the body first. ${NO_LATE_REQUEST_BODY_READ_GUIDANCE}`,
    ],
  ],
  [
    "no-module-scope-http-client",
    "no-module-scope-http-client.ts",
    [
      `\`request.extend\` creates an HTTP client at module scope. ${NO_MODULE_SCOPE_HTTP_CLIENT_GUIDANCE}`,
      `\`alias.create\` creates an HTTP client at module scope. ${NO_MODULE_SCOPE_HTTP_CLIENT_GUIDANCE}`,
      `\`buildClient\` creates an HTTP client at module scope. ${NO_MODULE_SCOPE_HTTP_CLIENT_GUIDANCE}`,
      `\`httpClients.createHttpClient\` creates an HTTP client at module scope. ${NO_MODULE_SCOPE_HTTP_CLIENT_GUIDANCE}`,
      `\`kyModule.default.create\` creates an HTTP client at module scope. ${NO_MODULE_SCOPE_HTTP_CLIENT_GUIDANCE}`,
      `\`makeClient\` creates an HTTP client at module scope. ${NO_MODULE_SCOPE_HTTP_CLIENT_GUIDANCE}`,
      `\`shared.extend\` creates an HTTP client at module scope. ${NO_MODULE_SCOPE_HTTP_CLIENT_GUIDANCE}`,
      `\`shared.create\` creates an HTTP client at module scope. ${NO_MODULE_SCOPE_HTTP_CLIENT_GUIDANCE}`,
    ],
  ],
  ["no-module-scope-http-client", "backend-request-scope.server.test.ts", []],
  [
    "no-query-client-props",
    "no-query-client-props.tsx",
    [
      `\`routeRpc\` passes a query client through the \`transport\` prop. ${NO_QUERY_CLIENT_PROPS_GUIDANCE}`,
      `\`routeCache\` passes a query client through the \`cache\` prop. ${NO_QUERY_CLIENT_PROPS_GUIDANCE}`,
      `\`client\` passes a query client through the \`client\` prop. ${NO_QUERY_CLIENT_PROPS_GUIDANCE}`,
      `\`alias\` passes a query client through the \`alias\` prop. ${NO_QUERY_CLIENT_PROPS_GUIDANCE}`,
      `\`readCache()\` passes a query client through the \`direct\` prop. ${NO_QUERY_CLIENT_PROPS_GUIDANCE}`,
      `\`rpc.useTRPC()\` passes a query client through the \`rpc\` prop. ${NO_QUERY_CLIENT_PROPS_GUIDANCE}`,
      `\`"wrong"\` passes a query client through the \`trpc\` prop. ${NO_QUERY_CLIENT_PROPS_GUIDANCE}`,
      `\`null\` passes a query client through the \`queryClient\` prop. ${NO_QUERY_CLIENT_PROPS_GUIDANCE}`,
      `\`constructed\` passes a query client through the \`constructed\` prop. ${NO_QUERY_CLIENT_PROPS_GUIDANCE}`,
      `\`custom\` passes a query client through the \`custom\` prop. ${NO_QUERY_CLIENT_PROPS_GUIDANCE}`,
      `\`subclass\` passes a query client through the \`subclass\` prop. ${NO_QUERY_CLIENT_PROPS_GUIDANCE}`,
      `\`nested\` passes a query client through the \`nested\` prop. ${NO_QUERY_CLIENT_PROPS_GUIDANCE}`,
      `\`maybeClient\` passes a query client through the \`maybe\` prop. ${NO_QUERY_CLIENT_PROPS_GUIDANCE}`,
      `\`tagged\` passes a query client through the \`tagged\` prop. ${NO_QUERY_CLIENT_PROPS_GUIDANCE}`,
      `\`generic\` passes a query client through the \`generic\` prop. ${NO_QUERY_CLIENT_PROPS_GUIDANCE}`,
      `\`nestedGeneric\` passes a query client through the \`nestedGeneric\` prop. ${NO_QUERY_CLIENT_PROPS_GUIDANCE}`,
      `\`client\` passes a query client through the \`value\` prop. ${NO_QUERY_CLIENT_PROPS_GUIDANCE}`,
      `\`cache\` passes a query client through the \`client\` prop. ${NO_QUERY_CLIENT_PROPS_GUIDANCE}`,
      `\`cache\` passes a query client through the \`client\` prop. ${NO_QUERY_CLIENT_PROPS_GUIDANCE}`,
      `\`cache\` passes a query client through the \`queryClient\` prop. ${NO_QUERY_CLIENT_PROPS_GUIDANCE}`,
      `\`cache\` passes a query client through the \`client\` prop. ${NO_QUERY_CLIENT_PROPS_GUIDANCE}`,
      `\`trpc\` passes a query client through the \`trpc\` prop. ${NO_QUERY_CLIENT_PROPS_GUIDANCE}`,
      `\`queryClient\` passes a query client through the \`queryClient\` prop. ${NO_QUERY_CLIENT_PROPS_GUIDANCE}`,
    ],
  ],
  [
    "no-silent-test-prerequisite",
    "no-silent-test-prerequisite.test.ts",
    [
      `The \`!ready\` test prerequisite guard uses a bare \`return\` in \`test.each([false])\`. This return makes the test pass without its behavior assertions. Replace the \`if\` statement with \`expect(ready).toBeTruthy()\`. When the \`if\` statement has an \`else\` branch, keep the statements of that branch after the assertion. ${NO_SILENT_TEST_PREREQUISITE_GUIDANCE}`,
      `The \`value === undefined\` test prerequisite guard uses a bare \`return\` in \`test\`. This return makes the test pass without its behavior assertions. Replace the \`if\` statement with \`expect(value === undefined).toBeFalsy()\`. When the \`if\` statement has an \`else\` branch, keep the statements of that branch after the assertion. ${NO_SILENT_TEST_PREREQUISITE_GUIDANCE}`,
      `The \`value instanceof Error\` test prerequisite guard uses a bare \`return\` in \`test\`. This return makes the test pass without its behavior assertions. Replace the \`if\` statement with \`expect.assert(!(value instanceof Error))\`. When the \`if\` statement has an \`else\` branch, keep the statements of that branch after the assertion. ${NO_SILENT_TEST_PREREQUISITE_GUIDANCE}`,
      `The \`!(value instanceof Error)\` test prerequisite guard uses a bare \`return\` in \`test\`. This return makes the test pass without its behavior assertions. Replace the \`if\` statement with \`expect.assert(value instanceof Error)\`. When the \`if\` statement has an \`else\` branch, keep the statements of that branch after the assertion. ${NO_SILENT_TEST_PREREQUISITE_GUIDANCE}`,
      `The \`prepare(), missing\` test prerequisite guard uses a bare \`return\` in \`test\`. This return makes the test pass without its behavior assertions. Replace the \`if\` statement with \`expect((prepare(), missing)).toBeFalsy()\`. When the \`if\` statement has an \`else\` branch, keep the statements of that branch after the assertion. ${NO_SILENT_TEST_PREREQUISITE_GUIDANCE}`,
      `The \`value instanceof Array\` test prerequisite guard uses a bare \`return\` in \`test\`. This return makes the test pass without its behavior assertions. Replace the \`if\` statement with \`expect.assert(!Array.isArray(value))\`. When the \`if\` statement has an \`else\` branch, keep the statements of that branch after the assertion. ${NO_SILENT_TEST_PREREQUISITE_GUIDANCE}`,
      `The \`!(value instanceof Array)\` test prerequisite guard uses a bare \`return\` in \`test\`. This return makes the test pass without its behavior assertions. Replace the \`if\` statement with \`expect.assert(Array.isArray(value))\`. When the \`if\` statement has an \`else\` branch, keep the statements of that branch after the assertion. ${NO_SILENT_TEST_PREREQUISITE_GUIDANCE}`,
      `The \`value instanceof String\` test prerequisite guard uses a bare \`return\` in \`test\`. This return makes the test pass without its behavior assertions. Replace the \`if\` statement with \`expect.assert(typeof value !== "string")\`. When the \`if\` statement has an \`else\` branch, keep the statements of that branch after the assertion. ${NO_SILENT_TEST_PREREQUISITE_GUIDANCE}`,
      `The \`!(value instanceof String)\` test prerequisite guard uses a bare \`return\` in \`test\`. This return makes the test pass without its behavior assertions. Replace the \`if\` statement with \`expect.assert(typeof value === "string")\`. When the \`if\` statement has an \`else\` branch, keep the statements of that branch after the assertion. ${NO_SILENT_TEST_PREREQUISITE_GUIDANCE}`,
      `The \`value instanceof Function\` test prerequisite guard uses a bare \`return\` in \`test\`. This return makes the test pass without its behavior assertions. Replace the \`if\` statement with \`expect.assert(typeof value !== "function")\`. When the \`if\` statement has an \`else\` branch, keep the statements of that branch after the assertion. ${NO_SILENT_TEST_PREREQUISITE_GUIDANCE}`,
      `The \`value instanceof Number\` test prerequisite guard uses a bare \`return\` in \`test\`. This return makes the test pass without its behavior assertions. Replace the \`if\` statement with \`expect.assert(typeof value !== "number")\`. When the \`if\` statement has an \`else\` branch, keep the statements of that branch after the assertion. ${NO_SILENT_TEST_PREREQUISITE_GUIDANCE}`,
      `The \`value instanceof Boolean\` test prerequisite guard uses a bare \`return\` in \`test\`. This return makes the test pass without its behavior assertions. Replace the \`if\` statement with \`expect.assert(typeof value !== "boolean")\`. When the \`if\` statement has an \`else\` branch, keep the statements of that branch after the assertion. ${NO_SILENT_TEST_PREREQUISITE_GUIDANCE}`,
      `The \`value instanceof BigInt\` test prerequisite guard uses a bare \`return\` in \`test\`. This return makes the test pass without its behavior assertions. Replace the \`if\` statement with \`expect.assert(typeof value !== "bigint")\`. When the \`if\` statement has an \`else\` branch, keep the statements of that branch after the assertion. ${NO_SILENT_TEST_PREREQUISITE_GUIDANCE}`,
      `The \`value instanceof Symbol\` test prerequisite guard uses a bare \`return\` in \`test\`. This return makes the test pass without its behavior assertions. Replace the \`if\` statement with \`expect.assert(typeof value !== "symbol")\`. When the \`if\` statement has an \`else\` branch, keep the statements of that branch after the assertion. ${NO_SILENT_TEST_PREREQUISITE_GUIDANCE}`,
      `The \`(first ?? second) instanceof String\` test prerequisite guard uses a bare \`return\` in \`test\`. This return makes the test pass without its behavior assertions. Replace the \`if\` statement with \`expect.assert(typeof (first ?? second) !== "string")\`. When the \`if\` statement has an \`else\` branch, keep the statements of that branch after the assertion. ${NO_SILENT_TEST_PREREQUISITE_GUIDANCE}`,
      `The \`(prepare(), value) instanceof Array\` test prerequisite guard uses a bare \`return\` in \`test\`. This return makes the test pass without its behavior assertions. Replace the \`if\` statement with \`expect.assert(!Array.isArray((prepare(), value)))\`. When the \`if\` statement has an \`else\` branch, keep the statements of that branch after the assertion. ${NO_SILENT_TEST_PREREQUISITE_GUIDANCE}`,
      `The \`record.value instanceof String\` test prerequisite guard uses a bare \`return\` in \`test\`. This return makes the test pass without its behavior assertions. Replace the \`if\` statement with \`expect.assert(typeof record.value !== "string")\`. When the \`if\` statement has an \`else\` branch, keep the statements of that branch after the assertion. ${NO_SILENT_TEST_PREREQUISITE_GUIDANCE}`,
      `The \`!ready\` test prerequisite guard uses a bare \`return\` in \`v.test\`. This return makes the test pass without its behavior assertions. Replace the \`if\` statement with \`expect(ready).toBeTruthy()\`. When the \`if\` statement has an \`else\` branch, keep the statements of that branch after the assertion. ${NO_SILENT_TEST_PREREQUISITE_GUIDANCE}`,
      `The \`!ready\` test prerequisite guard uses a bare \`return\` in \`v.it.each([false])\`. This return makes the test pass without its behavior assertions. Replace the \`if\` statement with \`expect(ready).toBeTruthy()\`. When the \`if\` statement has an \`else\` branch, keep the statements of that branch after the assertion. ${NO_SILENT_TEST_PREREQUISITE_GUIDANCE}`,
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
      `\`bridgedBindings().httpClient.get\` must pass an options object literal with an explicit \`signal\` property after all spreads. ${REQUIRE_BACKEND_REQUEST_SIGNAL_GUIDANCE}`,
      `\`bridge.getAppBindings().httpClient.get\` must pass an options object literal with an explicit \`signal\` property after all spreads. ${REQUIRE_BACKEND_REQUEST_SIGNAL_GUIDANCE}`,
      `\`viaBridge().httpClient.get\` must pass an options object literal with an explicit \`signal\` property after all spreads. ${REQUIRE_BACKEND_REQUEST_SIGNAL_GUIDANCE}`,
      `\`getAppBindings().httpClient.get\` must pass an options object literal with an explicit \`signal\` property after all spreads. ${REQUIRE_BACKEND_REQUEST_SIGNAL_GUIDANCE}`,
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
      `\`c.get\` calls \`.json()\` without a response schema. ${REQUIRE_KY_JSON_SCHEMA_GUIDANCE}`,
      `\`stored\` calls \`.json()\` without a response schema. ${REQUIRE_KY_JSON_SCHEMA_GUIDANCE}`,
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
      `\`client.head\` must use a path that starts with a single \`/\`. ${REQUIRE_RELATIVE_BACKEND_PATH_GUIDANCE}`,
      `\`readBindings().httpClient.get\` must use a path that starts with a single \`/\`. ${REQUIRE_RELATIVE_BACKEND_PATH_GUIDANCE}`,
      `\`bridgedBindings().httpClient.get\` must use a path that starts with a single \`/\`. ${REQUIRE_RELATIVE_BACKEND_PATH_GUIDANCE}`,
      `\`bridge.getAppBindings().httpClient.get\` must use a path that starts with a single \`/\`. ${REQUIRE_RELATIVE_BACKEND_PATH_GUIDANCE}`,
      `\`viaBridge().httpClient.get\` must use a path that starts with a single \`/\`. ${REQUIRE_RELATIVE_BACKEND_PATH_GUIDANCE}`,
      `\`getAppBindings().httpClient.get\` must use a path that starts with a single \`/\`. ${REQUIRE_RELATIVE_BACKEND_PATH_GUIDANCE}`,
    ],
  ],
  ["require-relative-backend-path", "backend-request-scope.server.test.ts", []],
  [
    "require-strict-msw-server",
    "require-strict-msw-server.test.ts",
    [
      '`missing` is missing strict MSW lifecycle calls. Call `missing.listen({ onUnhandledFrame: "error" })`, `missing.resetHandlers()` inside an `afterEach` callback, and `missing.close()` inside an `afterAll` callback. Import the hooks from `vitest`.',
      '`warning` is missing strict MSW lifecycle calls. Call `warning.listen({ onUnhandledFrame: "error" })`, `warning.resetHandlers()` inside an `afterEach` callback, and `warning.close()` inside an `afterAll` callback. Import the hooks from `vitest`.',
      '`warning.listen` does not set `onUnhandledFrame` to `"error"`. Call `warning.listen({ onUnhandledFrame: "error" })`, `warning.resetHandlers()` inside an `afterEach` callback, and `warning.close()` inside an `afterAll` callback. Import the hooks from `vitest`.',
      '`outside` is missing strict MSW lifecycle calls. Call `outside.listen({ onUnhandledFrame: "error" })`, `outside.resetHandlers()` inside an `afterEach` callback, and `outside.close()` inside an `afterAll` callback. Import the hooks from `vitest`.',
      '`shadowed` is missing strict MSW lifecycle calls. Call `shadowed.listen({ onUnhandledFrame: "error" })`, `shadowed.resetHandlers()` inside an `afterEach` callback, and `shadowed.close()` inside an `afterAll` callback. Import the hooks from `vitest`.',
      '`legacy` is missing strict MSW lifecycle calls. Call `legacy.listen({ onUnhandledFrame: "error" })`, `legacy.resetHandlers()` inside an `afterEach` callback, and `legacy.close()` inside an `afterAll` callback. Import the hooks from `vitest`.',
      '`legacy.listen` does not set `onUnhandledFrame` to `"error"`. Call `legacy.listen({ onUnhandledFrame: "error" })`, `legacy.resetHandlers()` inside an `afterEach` callback, and `legacy.close()` inside an `afterAll` callback. Import the hooks from `vitest`.',
      '`noOptions` is missing strict MSW lifecycle calls. Call `noOptions.listen({ onUnhandledFrame: "error" })`, `noOptions.resetHandlers()` inside an `afterEach` callback, and `noOptions.close()` inside an `afterAll` callback. Import the hooks from `vitest`.',
      '`noOptions.listen` does not set `onUnhandledFrame` to `"error"`. Call `noOptions.listen({ onUnhandledFrame: "error" })`, `noOptions.resetHandlers()` inside an `afterEach` callback, and `noOptions.close()` inside an `afterAll` callback. Import the hooks from `vitest`.',
      '`createServer()` creates an unnamed MSW server. Assign it with `const server = createServer();`. Call `server.listen({ onUnhandledFrame: "error" })`, `server.resetHandlers()` inside an `afterEach` callback, and `server.close()` inside an `afterAll` callback. Import the hooks from `vitest`.',
    ],
  ],
  [
    "use-effect-in-custom-hook",
    "use-effect-in-custom-hook.tsx",
    [
      `React \`useEffect\` is outside a named custom hook. ${USE_EFFECT_IN_CUSTOM_HOOK_GUIDANCE}`,
      `React \`bridgedEffect\` is outside a named custom hook. ${USE_EFFECT_IN_CUSTOM_HOOK_GUIDANCE}`,
      `React \`bridge.useEffect\` is outside a named custom hook. ${USE_EFFECT_IN_CUSTOM_HOOK_GUIDANCE}`,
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
      `Do not use \`renderAgain\` from the \`@testing-library/react\` package directly. ${USE_SHARED_RENDER_HELPER_GUIDANCE}`,
      `Do not use \`pureRender\` from the \`@testing-library/react/pure\` package directly. ${USE_SHARED_RENDER_HELPER_GUIDANCE}`,
      `Do not use \`testingLibrary.render\` from the \`@testing-library/react\` package directly. ${USE_SHARED_RENDER_HELPER_GUIDANCE}`,
      `Do not use \`bridgedRender\` from the \`@testing-library/react\` package directly. ${USE_SHARED_RENDER_HELPER_GUIDANCE}`,
      `Do not use \`bridge.render\` from the \`@testing-library/react\` package directly. ${USE_SHARED_RENDER_HELPER_GUIDANCE}`,
    ],
  ],
];
