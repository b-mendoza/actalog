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
Use an [ESLint exception](#lint-exceptions) on the schema declaration. Explain why the untrimmed value is safe.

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
        baseURL: "http://127.0.0.1:3001",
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

## Responsive layout

Keep the responsive rules for the landing page in `src/app.css`.
Use one `max-width` block for each breakpoint, in this order: `1200px`, `1130px`, `970px`, `760px`, `560px`, `370px`.
Use `data-layout` on the container.
Do not add a second viewport rule in JSX or JavaScript.
Use `minmax(0, 1fr)` and `min-width: 0` on shrinking tracks.

```tsx
<section data-layout="major">
  <div data-layout="track">
    <article>
      <svg aria-hidden="true" data-layout="diagram" viewBox="0 0 200 150" />
      <h3>Set the task</h3>
    </article>
  </div>
</section>
```

```css
.landing [data-layout="track"] {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
}

@media (max-width: 970px) {
  .landing [data-layout="track"] {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 560px) {
  .landing [data-layout="track"] {
    grid-template-columns: minmax(0, 1fr);
  }
}
```

## File names

Add the `.server` suffix to each server-only module. The suffix keeps the module out of browser bundles.
Name tests `*.test.ts` or `*.test.tsx`. Vitest discovers only these names.
A test name that matches a module does not show that the test covers the module.
Keep only setup and shared helpers in `src/tests/`. The colocated-test check skips that directory.

Regenerate `src/routeTree.gen.ts` after route changes. Do not edit that file.

## Lint rules and checks

Put global ignores in the ESLint policy. Regenerate the Oxlint configuration after a policy change:

```sh
pnpm run generate:oxlintrc
```

Give each rule one owner. Use the parity tool for native Oxlint rules. If the tool confirms a miss or a false positive with the frontend options, add the native rule ID and the reason to `eslint-config/eslint-only-rules.json`. For example:

```json
{
  "import/no-absolute-path": "Oxlint skips re-exports, dynamic imports, and TypeScript import-equals."
}
```

Keep fixtures out of main lint and its fixes. Fixture tests need the exact code that each rule accepts or rejects. Put their path in the global ignores:

```ts
globalIgnores(["eslint-plugin-actalog/fixtures/"]);
```

Test a waiver with the final ESLint configuration. Check that the waiver suppresses only the specified report.

```ts
const [result] = await linter.lintText(
  `// eslint-disable-next-line actalog/no-server-try-catch -- Test a policy waiver.
try { class Service {} } catch {}`,
  { filePath: "src/policy.mod.server.ts" },
);
expect.assert(result != null);
expect(result.suppressedMessages).toMatchObject([
  { ruleId: "actalog/no-server-try-catch" },
]);
expect(result.messages).toMatchObject([{ ruleId: "no-restricted-syntax" }]);
```

Add tooling globs such as `scripts/**/*.test.ts` to `eslint-config/tooling-test-files.json`. Vitest and ESLint both read that file.
For other Vitest projects, check that the ESLint test patterns cover each new discovery pattern. Add an ESLint pattern only if the existing patterns do not cover it.

Keep React Doctor checks on the full frontend with the configured ignored paths. A changed-file scan can miss relationships between files.

### Lint exceptions

Follow the [shared exception rules](../../docs/conventions.md#failed-checks-and-exceptions).
Use the rule ID from the tool that reports the error.

```ts
// eslint-disable-next-line zod/prefer-string-schema-with-trim -- Spaces are part of the external ID.
const externalIdSchema = z.string();
```

### Custom lint rules

Use a core or third-party rule if it covers the required behavior and has a rule ID that lets you waive the policy on its own. For example, restrict a named import with `no-restricted-imports` instead of writing a custom rule:

```ts
"no-restricted-imports": [
  "error",
  {
    paths: [
      {
        name: "vitest",
        importNames: ["expectTypeOf"],
        allowTypeImports: true,
        message: "Use a runtime assertion to check behavior in this test.",
      },
    ],
  },
],
```

Keep global syntax bans in core `no-restricted-syntax`. Use `defineSelectorRule` for each file-scoped syntax policy. Give each policy a separate rule ID so a disable directive waives only that policy:

```ts
const noServerTryCatch = defineSelectorRule(
  "Disallow catch clauses in server files.",
  [
    {
      selector: 'TryStatement[handler.type="CatchClause"]',
      message:
        "Use try/finally for cleanup. Handle dependency failures with ResultAsync.fromPromise.",
    },
  ],
);
```

Register each custom rule in the plugin. Enable it in the topic module that owns its file scope:

```ts
{
  files: ["src/**/*.server.{ts,tsx}"],
  rules: { "actalog/require-fetch-body-handling": "error" },
}
```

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

Resolve a member key before you compare it. Use `getMemberName` to read a static name or a computed key with a single string literal type. Do not use the name of the variable that contains the key:

```ts
const name = getMemberName(callee, context);
if (name !== "waitForTimeout") return;
```

Use `doesReferToModuleExport` for a reference that can come from a direct import, a local `const` alias, or a re-export. Do not match by spelling. The helper checks direct imports without type information. The type check resolves re-exports, but it does not follow wrappers:

```ts
const isBindingsGetter = doesReferToModuleExport(callee, context, {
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
