# Decided frontend conventions

This file records the frontend patterns the project chose.
Follow these choices in new and changed code.
Report code that conflicts with a choice instead of copying that code.

## Server code

Keep the frontend server a small proxy to the Go backend.
Use TanStack Start route handlers and server functions for small operations.

Write each backend call in its own procedure. That procedure owns the request contract and how failures become errors.

```ts
getMessage: publicProcedure.query(async ({ signal }) => {
  const { httpClient } = getAppBindings();

  const backendHealthStatusResult = await ResultAsync.fromPromise(
    httpClient
      .get("/api/health", {
        signal: signal ?? null,
      })
      .json(messageResponseSchema),
    (cause: unknown) =>
      new TRPCError({
        cause,
        code: "BAD_GATEWAY",
        message: BACKEND_HEALTH_CHECK_FAILURE_MESSAGE,
      }),
  );

  if (backendHealthStatusResult.isErr()) {
    throw backendHealthStatusResult.error;
  }

  return backendHealthStatusResult.value;
}),
```

Do not add a shared transport wrapper that many procedures call:

```ts
const requestBackend = <T>(path: string, schema: z.ZodType<T>) =>
  httpClient.get(path).json(schema);

getMessage: publicProcedure.query(() =>
  requestBackend("/api/health", messageResponseSchema),
),
```

Create server clients in `appBindingsMiddleware` for each request. Read them with `getAppBindings()`.

```ts
export const appBindingsMiddleware = createMiddleware({
  type: "request",
}).server(async (options) => {
  const safeEnvironmentVariables = environmentSchema.parse(process.env);

  const httpClient = createHttpClient(safeEnvironmentVariables.BACKEND_URL);

  return AppBindingsStore.run(
    { environment: safeEnvironmentVariables, httpClient },
    options.next,
  );
});
```

Do not create a client at module scope. This also applies to a local factory wrapper:

```ts
const createBackendClient = () => ky.create({ baseUrl });
const backendClient = createBackendClient();
```

Set `signal` on each backend call to the request `AbortSignal` from the procedure options.
Do not create a new signal or pass a signal from another request.

```ts
httpClient.get("/api/health", { signal: signal ?? null });
```

Interpolate only path segments into a backend path, after a fixed leading `/`.
Do not interpolate an origin or a full URL.

```ts
httpClient.get(`/api/products/${productId}`, { signal: signal ?? null });
```

Wrap server-only functions exported from modules without the `.server` suffix with `createServerOnlyFn`.
This prevents a browser from executing the server implementation.

```ts
export const getAppBindings = createServerOnlyFn(() => {
  const store = AppBindingsStore.getStore();

  invariant(store != null, "Failed to retrieve app bindings store");

  return store;
});
```

Change timeout or retry policy only for the use case that needs it. Set the change on that request.

```ts
httpClient.get("/api/health", {
  signal: signal ?? null,
  timeout: 20_000,
  totalTimeout: 20_000,
});
```

Do not change the shared client factory for one operation:

```ts
return ky.create({
  baseUrl,
  retry: 0,
  timeout: 20_000,
  totalTimeout: 20_000,
});
```

Keep these limits when you replace Ky or Zod. A replacement must not run longer or accept new protocols.

```ts
ky.create({
  baseUrl,
  retry: {
    backoffLimit: 250,
    limit: 1,
    maxRetryAfter: 250,
    retryOnTimeout: false,
  },
  timeout: 3000,
  totalTimeout: 5000,
});

z.httpUrl();
```

## Errors and asynchronous code

Wrap only the dependency call in `ResultAsync.fromPromise`, not the whole handler.
Throw the mapped error at the tRPC boundary.
This keeps programming errors out of dependency error mapping.

```ts
const backendHealthStatusResult = await ResultAsync.fromPromise(
  httpClient
    .get("/api/health", {
      signal: signal ?? null,
    })
    .json(messageResponseSchema),
  (cause: unknown) =>
    new TRPCError({
      cause,
      code: "BAD_GATEWAY",
      message: BACKEND_HEALTH_CHECK_FAILURE_MESSAGE,
    }),
);

if (backendHealthStatusResult.isErr()) {
  throw backendHealthStatusResult.error;
}

return backendHealthStatusResult.value;
```

Use `safeParse` when you check a value without throwing. Then branch on `success`.

```ts
const parsed = earlyAccessInputSchema.safeParse(data);
if (!parsed.success) {
  return { reason: "invalid", stored: false };
}
```

Let tRPC `.input()` and Ky `.json()` own their schema checks. Give `.json()` a Zod schema.
Do not parse the same value again after these APIs return:

```ts
const health = await httpClient
  .get("/api/health", { signal: signal ?? null })
  .json(messageResponseSchema);
return messageResponseSchema.parse(health);
```

Chain `.json(schema)` directly on the request. Do not keep the request for a later `.json()` call:

```ts
const request = httpClient.get("/api/health", { signal: signal ?? null });
const health = await request.json();
```

Let a direct `.parse()` at a boundary throw unless the handler maps that failure.

```ts
const safeEnvironmentVariables = environmentSchema.parse(process.env);
```

## Route data

Load route data in the `loader` through a GET server function. Read the result in the route component with `Route.useLoaderData()`.
The loader also runs in the browser on client navigation. The server function keeps the server-only work, such as `getAppBindings()`, on the server.

```tsx
const loadLandingPageData = createServerFn({ method: "GET" }).handler(() =>
  getLandingPageData(),
);

export const Route = createFileRoute("/")({
  component: IndexRoute,
  async loader() {
    return loadLandingPageData();
  },
});

function IndexRoute() {
  const data = Route.useLoaderData();
  return (
    <LandingPage
      contactUrl={data.contactUrl}
      privacyContactEmail={data.privacyContactEmail}
    />
  );
}
```

Do not call server-only code directly in the `loader`. That call fails when the loader runs in the browser.

```ts
export const Route = createFileRoute("/")({
  loader() {
    return getLandingPageData();
  },
});
```

The browser receives the loader result. Send values to the browser only through server data. Return only values that are safe to expose.

## Contracts

Use Zod for validation in application code and tools.

```ts
const safeEnvironmentVariables = environmentSchema.parse(process.env);

const health = await httpClient
  .get("/api/health", { signal: signal ?? null })
  .json(messageResponseSchema);
```

Export a schema-derived type when later code needs the checked shape.

```ts
export type MessageResponse = z.output<typeof messageResponseSchema>;
```

In source modules, do not declare a parallel type that the schema does not check.

```ts
type MessageResponse = { status: string };
```

When trimming can change an accepted value, keep the string schema untrimmed.
Put an `eslint-disable-next-line zod/prefer-string-schema-with-trim` directive on the schema declaration.
In the directive, explain why the untrimmed value is safe.

`zod-compiler` compiles exported schemas at build time.
A compiled schema returns arrays and other pass-through containers by reference, not as copies.
It also ignores per-call `parse` and `safeParse` parameters, so put error maps on the schema.

## Tests

Call tRPC procedures through `createCallerFactory` with the real router type.

```ts
const createProductsCaller = createCallerFactory(productsRouter);

await createProductsCaller(createTRPCRequestContext(request), {
  signal: request.signal,
}).getMessage();
```

Do not call a procedure through a string path that drops router inference.

```ts
await caller.query("products.getMessage");
```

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

Run end-to-end tests against the production runtime. `compose.e2e.yaml` builds the services from the production Dockerfile and starts them.
Keep the suites as named projects in one Playwright configuration.

```ts
export default defineConfig({
  projects: [
    {
      name: "main",
      testIgnore: /analytics\.test\.ts/v,
      use: { baseURL: "http://127.0.0.1:3000" },
    },
    {
      name: "analytics",
      testMatch: /analytics\.test\.ts/v,
      use: {
        baseURL: "http://127.0.0.1:3000",
        ...devices["Desktop Chrome"],
      },
    },
  ],
  testDir: "./e2e",
});
```

Point each external endpoint in the suite environment, such as the list sink, at a reserved `.invalid` host. The request then fails at once, and the suite does not depend on a third-party host.

```yaml
EARLY_ACCESS_ENDPOINT: https://early-access.invalid/
BACKEND_URL: http://backend.invalid:8080
```

## Components and functions

Use an Effect only to keep a component in sync with an external system, such as a browser API or an analytics client. Calculate derived values during render.
Name each Effect hook for the work that it keeps in sync.

```ts
const useWindowResize = () => {
  useEffect(() => {
    const onResize = () => {
      setWidth(window.innerWidth);
    };
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
    };
  }, []);
};
```

Keep anonymous callbacks inline when you pass or store them.

```ts
const loadLandingPageData = createServerFn({ method: "GET" }).handler(() =>
  getLandingPageData(),
);
```

Read the tRPC client and the query client from their React contexts where you use them. Do not pass them as props. This also applies through a prop spread, a custom hook, or a re-export.

## File names

Add the `.server` suffix to each server-only module. The suffix keeps the module out of browser bundles.
Name tests `*.test.ts` or `*.test.tsx`. Vitest discovers only these names.
A test name that matches a module does not show that the test covers the module.
Keep only setup and shared helpers in `src/tests/`. The colocated-test check skips that directory.

Regenerate `src/routeTree.gen.ts` after route changes. Do not edit that file.

## Lint rules and checks

Put rule and ignore changes in the ESLint configuration, then regenerate the Oxlint configuration. Do not edit `.oxlintrc.json`. Keep the ESLint setting when both files contain it. The generated copy does not replace the source policy.

```ts
"getter-return": SEVERITY_LEVELS.Error,
```

Put global ignores in the `globalIgnores` call in `eslint.config.ts`. The Oxlint bridge only turns off ESLint rules that Oxlint runs. Do not let it supply ESLint ignores.

Keep `eslint-plugin-actalog/fixtures/` in the global ignores. Fixes from the main lint rewrite fixtures. Each fixture must keep the exact code that its rule accepts or rejects.

Write lint configuration tests against the ESLint configuration. A test must fail when the ESLint configuration loses the behavior, even when `.oxlintrc.json` still has a copy.

When you add a Vitest discovery pattern, check that the ESLint test patterns cover it. Add a pattern only when the existing patterns do not cover it.

Keep React Doctor checks on the full frontend with the configured ignored paths. A changed-file scan can miss relationships between files.

Put each new ESLint rule in the configuration module for its topic. This keeps related policy together.

Register custom rules in `eslint-plugin-actalog/index.ts`. The fixture runner lints each `eslint-plugin-actalog/fixtures/<rule-id>/` tree from its own working directory. It enables only that registered rule and skips `require-module-file-name`. Enable global custom rules in `eslint-config/actalog-rules.ts`. Enable file-scoped custom rules in the topic configuration module that owns their file globs.

Resolve bindings through `sourceCode.getScope` and resolved references. Spelling alone misses aliases and shadowing.

Name the `create` parameter of each custom rule `context`. The rule-contract check finds `context.report` calls only by that name.

Leave accepted code unmarked. Put an `eslint-disable-next-line` directive before each rejected line. For a file-level report, use a block `eslint-disable` directive on line 1. Enable the rule again on line 2 so that it still checks the code below. Use one directive for each expected report. Give the directive the justification `<messageId> [computed text]`. Include computed text when the message has interpolated data. Otherwise, give only the message ID.

The runner rejects unsuppressed messages and unused directives. It requires at least one suppressed report per rule. It checks that each file has one report per directive. It matches the message ID. It checks that the report contains the required computed text.

For `no-module-scope-http-client`, quote the callee as it appears in the report:

```ts
import request from "ky";

// eslint-disable-next-line actalog/no-module-scope-http-client -- moduleClient `request.extend`
export const extended = request.extend({});
```

A rule that reports every file in its scope has no accepted shape. Add no fixtures for that rule. Check its file scopes in the ESLint configuration test.

Name the failing binding or source and the exact repair API or import path in each error message. This makes the correction specific to the failure.

Identify an external API member by its declaration in the module export, not by a compatible type. This keeps inherited and mapped members distinct from unrelated methods with the same name. Keep the syntax result when type information is absent or inconclusive. To filter syntax reports, skip a report only for `"no-match"`:

```ts
const member = matchMemberFromModule(node.callee, context, {
  moduleName: "@playwright/test",
  exportNames: ["BrowserContext", "Page"],
});
if (member === "no-match") return;
context.report({ node, messageId: "policy" });
```

To extend a syntax check, add reports only for `"match"`:

```ts
const isKyJson =
  isTrackedRequest ||
  matchMemberFromModule(callee, context, {
    moduleName: "ky",
    exportNames: ["ResponsePromise"],
  }) === "match";
if (!isKyJson) return;
```

Test assignability to a global type when a compatible shape is sufficient. Resolve the target type in the global scope, so that a local declaration with the same name cannot replace the target. Keep the syntax report if type information is missing or inconclusive.

```ts
const services = ESLintUtils.getParserServices(context, true);
if (services.program == null) return true;
const checker = services.program.getTypeChecker();
const symbol = checker.resolveName(
  "Request",
  undefined,
  ts.SymbolFlags.Type,
  false,
);
if (symbol == null) return true;
const target = checker.getDeclaredTypeOfSymbol(symbol);
return constituentsOf(services.getTypeAtLocation(node)).some(
  (part) =>
    isInconclusiveType(part) || checker.isTypeAssignableTo(part, target),
);
```

Identify a class or interface instance by its declaration. If the declaration does not match, check its base types. A compatible shape alone does not identify an instance. Without type information, add no report to the syntax result.

```ts
const symbol = type.getSymbol();
// A class constructor shares its symbol with the instance type.
if (symbol == null || type === checker.getTypeOfSymbol(symbol)) {
  return false;
}
if (
  symbol.declarations?.some((declaration) => targets.includes(declaration)) ===
  true
) {
  return true;
}
const bases = checker.getDeclaredTypeOfSymbol(symbol).getBaseTypes() ?? [];
return bases.some((base) => hasClientDeclaration(base, visited));
```

Identify an imported value through re-exports by its TypeScript symbol, not by its name or import source. `isModuleExport` follows import aliases to the export. A wrapper and a parameter with the same name are different symbols. Without type information it gives `false`, so the syntax result stays:

```ts
const isBindingsGetter = isModuleExport(definition.name, context, {
  moduleName: "#/shared/middlewares/app-bindings/app-bindings.mod",
  exportName: "getAppBindings",
});
```

Compare type identity when a value must have the exact type of a module export. Accept object members and typed bindings with that type. Reject a compatible shape alone. Return `false` if type information is missing or inconclusive.

```ts
const services = ESLintUtils.getParserServices(context, true);
if (services.program == null) return false;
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
