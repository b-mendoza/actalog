# Decided frontend conventions

Report code that disagrees with a convention. Do not copy it.

## Server code

Keep the frontend a small proxy. Use a Start server function or route handler at the network edge. Each procedure owns its domain response schema and its public result. Use the shared HTTP adapter (`src/shared/libs/http/http-client.mod.server.ts`) for fixed destinations, response cleanup and the [request limits](../nfr/runtime.md#request-limits). Resolve a backend path against the validated origin with a fixed leading slash. Never interpolate an origin into that path.

Check CSRF before constructing application services (`src/start.ts`). The failure callback issues a local refusal record and a request reference without loading the application configuration. `appBindingsMiddleware` (`src/shared/middlewares/app-bindings/app-bindings.mod.ts`) validates the environment once and supplies `runtime` in trusted server context. Pass `runtime` to server operations. The SSR tRPC proxy (`src/shared/libs/trpc/client/client-runtime.mod.ts`) reads Start’s server context lazily inside its `ctx` callback. Do not use an application-owned async-local store or serialize services into loader data.

Define services with function-style `Context.Service` keys. Yield services inside `Effect.gen`. Keep request mutation in request-local closures. Import server-only code from a `.server` module only in server-reachable callbacks. Use `createServerOnlyFn` for an exported server-only function in a mixed module. Vite development and SSR constants are not raw runtime configuration.

## Errors and asynchronous code

Return a lazy program from dependency code and compose it with `yield*`. Map only the dependency call or decoder that can fail into `RequestFailure` via `failure(...)` (`src/shared/libs/effect/failure.mod.server.ts`, `src/shared/libs/http/http-client.mod.server.ts`):

```ts
const program = Effect.gen(function* () {
  const response = yield* client
    .get(new URL(HEALTH_PATH, environment.BACKEND_URL), HEALTH_REQUEST_OPTIONS)
    .pipe(
      Effect.catchTag("HttpClientError", (error) =>
        error.reason._tag === "TransportError"
          ? Effect.fail(failure("BACKEND_TRANSPORT", error.reason.cause))
          : Effect.die(error),
      ),
    );
  return response;
});
```

Run server work through `runtime.run` at the boundary and pass the procedure `signal` when present. The executor combines that signal with `request.signal` and checks cancellation before dispatch. The HTTP adapter applies the independent attempt and total budgets. Do not create an unrelated caller signal.

Use `onFailure` when the public contract returns a typed fallback value, and `toRejection` when the boundary throws a translated client-safe error.

Fallback value (`src/domains/landing/early-access-store.mod.server.ts`):

```ts
return runtime.run<EarlyAccessServerResult>(
  "early_access.store",
  Effect.gen(function* () {
    const value = yield* Schema.decodeUnknownEffect(earlyAccessInputSchema)(
      data,
    ).pipe(Effect.mapError(mapInvalidInput));
    const { email, form, framework } = value;
    yield* postEarlyAccess({
      email,
      form,
      framework,
      incident: form === "waitlist" ? "" : value.incident,
    });
    return STORED_RESULT;
  }),
  { onFailure: mapFailureResult },
);
```

Public error (`src/domains/products/products-router.mod.server.ts`):

```ts
getMessage: publicProcedure.query(async ({ ctx, signal }) =>
  ctx.runtime.run("products.getMessage", getHealth(messageResponseSchema), {
    signal,
    toRejection: createBadGatewayError,
  }),
),
```

Decode unknown input with Effect Schema. Recover only for a named condition such as the one permitted health retry. A defect and a cancellation are not dependency failures; follow [the dependency error decision](../adr/0001-dependency-errors.md). Do not log exception objects, arbitrary messages or raw `Cause` values in application diagnostics. Start’s renderer can print an exception directly to platform logs. Never put visitor data in thrown messages.

Do not change `error.message` on the server after `error.stack` has been read. `describeDefect` (`src/shared/libs/effect/defect.mod.server.ts`) reads `stack` before `message` and strips the exact `: ${message}\n` header prefix so forged frames inside multi-line messages cannot survive; a mismatched message drops all application frames.

### Error boundaries

All server work runs in `runtime.run`. If an unexpected error escapes `runtime.run`, it is logged once (`runtime.report` skips an error that it has already seen in the same request) and hidden behind a generic message by four safety-net boundaries:

- Server function middleware: `serverFunctionErrorsMiddleware` (`src/shared/middlewares/server-function-errors/server-function-errors.mod.ts`, registered in `src/start.ts`).
- tRPC procedure middleware and HTTP handler: `reportUnexpectedProcedureError` (`src/shared/libs/trpc/utils/initializer/initializer.mod.server.ts`) and `onError` in `trpcRequestHandler` (`src/routes/api/trpc.$.ts`).
- Request middleware: `appBindingsMiddleware` (`src/shared/middlewares/app-bindings/app-bindings.mod.ts`).
- Server entry: `render` (`src/server.mod.server.ts`) for failed SSR loaders.

These boundaries are a safety net and not a replacement for `runtime.run`, because they emit `UNEXPECTED_DEFECT` with no domain failure `code` and no operation-specific `next` step.

These cases bypass the boundaries. They can send the original message to the browser without a log record:

- Keep `serverFunctionErrorsMiddleware` first in `functionMiddleware`. An error in an earlier middleware escapes it.
- Build each procedure from `publicProcedure`, not from a second `initTRPC`.
- Pass an Effect Schema to `.input()` through `Schema.toStandardSchemaV1`, not a function. tRPC reports a bug in a validator function as `BAD_REQUEST` with its message.
- Return resolved data or a server function result from a `loader`. Start streams the message of any other rejected promise to the page.

Throw an expected `TRPCError` only through `toRejection`. Otherwise an outer boundary logs it as a defect.

### Adding an operation or failure code

To add a new operation:

1. `src/shared/libs/effect/diagnostics.mod.server.ts`: add the operation key and source function name to `SOURCE` (this extends the `Operation` union).
2. `src/shared/libs/effect/failure.mod.server.ts` (only if the operation emits `RequestFailure`): add the operation to `Fields["operation"]`, update `operation` selection in `failure`, and update `describeFailure` if it emits a `*TRANSPORT` code.
3. Call `runtime.run("<operation>", program, options)` at the server boundary.
4. Add a colocated `.mod.server.test.ts` covering the public outcome and `operation.completed` diagnostic record.

To add a new failure code:

1. `src/shared/libs/effect/failure.mod.server.ts`: add the code and operator next step to `ACTIONS`, extend `Details["field"]` or `Fields["operation"]` if needed, and map the code in `describeNonTransportFailure` (or `describeFailure` for `*TRANSPORT` codes).
2. For an `EARLY_ACCESS_*` code only: add its result to `FAILURE_RESULTS` in `src/domains/landing/early-access-store.mod.server.ts`.
3. Emit `failure("<CODE>", cause, details)` at the failing dependency call or decoder.
4. Add unit tests for `describeFailure` in `src/shared/libs/effect/failure.mod.server.test.ts` and for the operation in its colocated `.mod.server.test.ts`.

## Route data

Load route data in the `loader` through a GET server function. Read the result in the route component with `Route.useLoaderData()`.
The loader also runs during browser navigation. Pass `context.runtime` from the GET server function’s server context to the server projection; never call that projection directly in the loader (`src/routes/index.tsx`):

```tsx
const loadLandingPageData = createServerFn({ method: "GET" }).handler(
  async ({ context }) => getLandingPageData(context.runtime),
);

export const Route = createFileRoute("/")({
  component: IndexRoute,
  async loader() {
    return loadLandingPageData();
  },
});
```

Wait only for data required to show useful content. Treat other data as optional until evidence shows otherwise.

In route loaders, read `trpc` and `queryClient` from loader context. In route components, use `Route.useRouteContext()`. Outside routes, use the React contexts. Do not pass clients through props, spreads, hooks or re-exports to bypass context. Provider setup is separate.

The browser receives the loader result. Send values to the browser only through server data. Return only values that are safe to expose.

## Contracts

Use Effect Schema in application code. Import each module as a namespace from its own subpath, such as `import * as Schema from "effect/Schema"`. Browser application code uses only `Schema` directly. React Hook Form uses `effectTsResolver` with the same schemas the server extends for its empty honeypot check. Do not derive analytics categories from validator-specific error codes. Inspect the failed field and the corresponding untrimmed or trimmed value according to that field’s contract.

Derive the wire input from the schema’s `Encoded` type and the checked value from its `Type`. Do not declare an unchecked parallel shape. Preserve significant spaces in untrimmed fields such as the signup email. Trim `framework` and `incident` before checking lengths. Check the honeypot again at the server and construct the stored row explicitly. Tooling may use its existing Zod schemas; application modules do not use Zod.

## Tests

Use `createCallerFactory` with the real router and `createTRPCRequestContext` with the request and its `runtime`. Pass the request signal to the caller. Check the safe public response and the correlated diagnostic outcome independently (`src/domains/products/products-router.mod.server.test.ts`):

```ts
const stdoutLines = captureStdout();
server.use(
  mswHttp.get(HEALTH_ENDPOINT_URL, () =>
    HttpResponse.json(REACHABLE_HEALTH_BODY),
  ),
);

const { outcome, requestIdHeader } = await runWithRequestRuntime(
  new Request(REQUEST_URL),
  async (runtime, request) =>
    createProductsCaller(createTRPCRequestContext(request, runtime), {
      signal: request.signal,
    }).getMessage(),
);

expect.assert(outcome.status === "fulfilled");
expect.assert(outcome.value.status === "reachable");
expect(
  filterOperationCompleted(parseDiagnosticLines(stdoutLines))[0],
).toMatchObject({
  operation: "products.getMessage",
  outcome: "ok",
  request_id: requestIdHeader,
});
```

For schema checks, use the shared schema itself and assert the actual normalized value or safe failure.

Use MSW at network boundaries in unit tests. Keep request construction and response handling in the test.

Call `server.listen`, `server.resetHandlers`, and `server.close` directly in the `beforeAll`, `afterEach`, and `afterAll` callbacks. Do not put them in a condition.

Read or clone a request body in the MSW handler. Do not read it later from mock call records. This also applies through a helper, a returned value, or a reassigned variable.

```ts
const handlerResponse = vi.fn<HttpResponseResolver>(async ({ request }) => {
  bodies.push(await request.json());
  return HttpResponse.json({ ok: true });
});
```

Narrow a value once with `expect.assert` before assertions that always run. Do this in test helpers too.

```ts
const handler = appBindingsMiddleware.options.server;
expect.assert(handler != null);
```

Put each `instanceof` check in `expect.assert`. Do not put it in another assertion, such as `expect.soft`.

In tests, import the schema-derived type from its production module. Do not declare an object type, also not inside a union, an intersection, or an array.

Keep a direct fetch fake only when MSW cannot keep the behavior, such as an exact injected error or a timeout that stays the same.

```ts
const fetchMock = vi
  .fn<typeof fetch>()
  .mockReturnValue(Promise.race<Response>([]));
vi.stubGlobal("fetch", fetchMock);
```

Run the named Playwright projects against the production frontend container. The Compose environment starts only the frontend, not the backend. See [the browser checks](../../AGENTS.md).

Point each external endpoint in the suite environment, such as the list sink, at a reserved `.invalid` host. The suite must not depend on a third-party host.

```yaml
EARLY_ACCESS_ENDPOINT: https://early-access.invalid/
BACKEND_URL: http://backend.invalid:8080
```

## Components and functions

Give each generic a constraint that names the types or operations it needs. This ties the event name to its property type:

```ts
export function trackLandingEvent<Name extends keyof LandingEventProperties>(
  name: Name,
  properties: LandingEventProperties[Name],
): void {
  posthog.capture(name, properties);
}
```

The [fixed data rule](../../../docs/agent/conventions.md#fixed-data-in-functions) does not apply to the Query and tRPC clients.

Use a React `useEffect` hook only to synchronize a component with an external system such as a browser API or analytics client. Name the hook for that work. Calculate derived values during render. A server Effect program is a different abstraction.

```ts
const useEscapeKey = (onEscape: () => void) => {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onEscape();
    };
    addEventListener("keydown", onKeyDown);
    return () => {
      removeEventListener("keydown", onKeyDown);
    };
  }, [onEscape]);
};
```

Keep anonymous callbacks inline when you pass or store them.

## File names

Add the `.server` suffix to each server-only module. The suffix keeps the module out of browser bundles.
For test discovery and generated routes, see [testing and tooling](../architecture.md#testing-and-tooling).

## Lint rules and checks

Put global ignores in the ESLint policy. Keep rule fixtures out of normal lint and fixes so their accepted and rejected inputs stay intact. Give each rule one owner. Use the parity check to confirm a miss or false positive with the frontend options before assigning a native rule to ESLint. See [tool ownership](../architecture.md#testing-and-tooling).

```json
{
  "import/no-absolute-path": "Oxlint skips re-exports, dynamic imports, and TypeScript import-equals."
}
```

For a lint exception, use the disable directive and the rule ID of the tool that reports the error, ESLint or Oxlint. Apply the [shared exception rule](../../../docs/agent/conventions.md#failed-checks-and-exceptions).

Test a waiver with the final ESLint configuration. Check that the waiver suppresses only the specified report.

Here, `serverModulePath` is a server source file in the rule's scope.

```ts
const [result] = await linter.lintText(
  `// eslint-disable-next-line actalog/no-server-try-catch -- Test a policy waiver.
try { class Service {} } catch {}`,
  { filePath: serverModulePath },
);
expect.assert(result != null);
expect(result.suppressedMessages).toMatchObject([
  { ruleId: "actalog/no-server-try-catch" },
]);
expect(result.messages).toMatchObject([{ ruleId: "no-restricted-syntax" }]);
```

For other Vitest projects, check that the ESLint test patterns cover each new discovery pattern. Add an ESLint pattern only if the existing patterns do not cover it.

Keep React Doctor checks on the full frontend with the configured ignored paths. A changed-file scan can miss relationships between files.

### Custom lint rules

Use a core or third-party rule if it covers the required behavior and has a rule ID that lets you waive the policy on its own. For example, restrict a named import with `no-restricted-imports` instead of writing a custom rule:

```ts
const staticTypeAssertionMessage =
  "expectTypeOf tests a static type. Remove this assertion. Put the expected type on the production declaration with `: ExpectedType`, or constrain the value with `satisfies ExpectedType`. TypeScript checks this contract during the type check. Use Vitest `expect(...)` only for runtime behavior.";

const testPaths = [
  ...queryPaths,
  {
    name: "vitest",
    importNames: ["expectTypeOf"],
    allowTypeImports: true,
    message: staticTypeAssertionMessage,
  },
];
```

Keep global syntax bans in core `no-restricted-syntax`. Use `defineSelectorRule` for file-scoped syntax policies (`eslint-plugin-actalog/index.ts`). Give each custom policy a separate rule ID so a waiver affects only that policy:

```ts
const rules = {
  "no-server-try-catch": defineSelectorRule(
    "Disallow catch clauses in server files.",
    [
      {
        selector: 'TryStatement[handler.type="CatchClause"]',
        message:
          "A server catch clause can turn a programming defect into a dependency failure. Map only the dependency Effect with Effect.mapError, recover explicitly with Effect.catchTag, and translate the typed failure in runtime.run. Use try/finally for cleanup.",
      },
    ],
  ),
};
```

Register each custom rule in the plugin. Enable it in the topic module that owns its file scope. For the fetch-body check, include server modules and API routes.

Add a positive fixture and a negative fixture for each custom rule. If the rule reports every file in its scope, test accepted and rejected paths with the real configuration instead. Record the exact messages in source order. Give the failing binding or source and the exact repair API or import path in each message.

Name the `create` parameter `context`. The `actalog/require-rule-contract` rule checks `context.report` for inline messages. It does not check calls on other bindings:

```ts
create(context) {
  return {
    Program(node) {
      context.report({ node, messageId: "policy" });
    },
  };
}
```

Identify an external API member by its declaration in the module export, not by a compatible type. This keeps inherited and mapped members distinct from unrelated methods with the same name. Keep the syntax result when type information is absent or inconclusive. To filter syntax reports, skip a report only for `"no-match"`:

```ts
const { callee } = node;
if (callee.type !== AST_NODE_TYPES.MemberExpression) return;
const member = matchMemberFromModule(callee, context, {
  moduleName: "@playwright/test",
  exportNames: ["BrowserContext", "Page"],
});
if (member === "no-match") return;
context.report({ node, messageId: "policy" });
```

For a type-only extension, add reports only on a definitive match. For example, identify a discarded server program by the `Effect` interface declaration rather than a function name (`eslint-plugin-actalog/rules/no-discarded-effect-program.ts`).

Test assignability to a global type when a compatible shape is sufficient. Resolve the target type in the global scope, so that a local declaration with the same name cannot replace the target. Keep the syntax report if type information is missing or inconclusive. For the global `Request`, use `canBeRequest` on the receiver of a narrowed member expression:

```ts
if (!canBeRequest(callee.object, context)) return;
```

Resolve a member key before you compare it. Use `getMemberName` to read a static name or a computed key with a single string literal type. Do not use the name of the variable that contains the key:

```ts
const name = getMemberName(callee, context);
if (name !== "waitForTimeout") return;
```

Use `doesReferToModuleExport` for a reference that can come from a direct import, a local `const` alias, or a re-export. Do not match by spelling. The helper checks direct imports without type information. The type check resolves re-exports, but it does not follow wrappers:

```ts
const VITEST_EXPECT = { moduleName: "vitest", exportName: "expect" };
const isVitestExpect = doesReferToModuleExport(callee, context, VITEST_EXPECT);
```

Compare type identity when a value must have the exact type of a module export. Accept object members and typed bindings with that type. Reject a compatible shape alone. Return `false` if type information is missing or inconclusive.

```ts
const services = getTypeServices(context);
if (services == null) return false;
const exported = getExportSymbol(context, services.program, {
  moduleName: "@tanstack/react-query",
  exportName: "QueryClientProvider",
});
if (exported == null) return false;
const type = services.getTypeAtLocation(node);
return (
  !isInconclusiveType(type) &&
  type === services.program.getTypeChecker().getTypeOfSymbol(exported)
);
```
