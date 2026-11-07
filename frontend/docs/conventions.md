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
  const responseResult = await ResultAsync.fromPromise(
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
  if (responseResult.isErr()) {
    throw responseResult.error;
  }
  return responseResult.value;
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
  const telemetryHttpClient = createTelemetryHttpClient(
    safeEnvironmentVariables.BACKEND_URL,
    options.request.headers,
  );

  return AppBindingsStore.run(
    {
      captureNonProduction:
        safeEnvironmentVariables.POSTHOG_CAPTURE_NON_PRODUCTION,
      contactUrl: safeEnvironmentVariables.CONTACT_URL,
      earlyAccessEndpoint: safeEnvironmentVariables.EARLY_ACCESS_ENDPOINT,
      httpClient,
      posthogDebug: safeEnvironmentVariables.POSTHOG_DEBUG,
      posthogProjectToken: safeEnvironmentVariables.POSTHOG_PROJECT_TOKEN,
      privacyContactEmail: safeEnvironmentVariables.PRIVACY_CONTACT_EMAIL,
      siteEnvironment: safeEnvironmentVariables.VERCEL_ENV,
      siteUrl: safeEnvironmentVariables.SITE_URL,
      telemetryHttpClient,
    },
    options.next,
  );
});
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
telemetryHttpClient.get("/api/events", {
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

ky.create({
  baseUrl,
  retry: 0,
  timeout: 10_000,
  totalTimeout: 10_000,
});

z.url({ protocol: /^https?$/v });
```

## Errors and asynchronous code

Map one dependency failure with `ResultAsync.fromPromise`. Await the result, check `isErr()`, and throw at the tRPC boundary.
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
if (
  cause instanceof HTTPError &&
  contracts.backendErrorResponseSchema.safeParse(cause.data).success
) {
  code = backendStatusCodes[cause.response.status] ?? "BAD_GATEWAY";
}
```

Leave schema checks with tRPC `.input()` and Ky `.json()` when those APIs handle the call.

```ts
publicProcedure.query(async ({ signal }) => {
  const responseResult = await ResultAsync.fromPromise(
    httpClient
      .get("/api/health", { signal: signal ?? null })
      .json(messageResponseSchema),
    (cause: unknown) =>
      new TRPCError({
        cause,
        code: "BAD_GATEWAY",
        message: BACKEND_HEALTH_CHECK_FAILURE_MESSAGE,
      }),
  );
```

Do not parse the same success body again after Ky returns:

```ts
const raw = await httpClient.get("/api/health").json();
return messageResponseSchema.parse(raw);
```

Let a direct `.parse()` at a boundary throw unless the handler maps that failure.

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
      analytics={data.analytics}
      contactUrl={data.contactUrl}
      isEarlyAccessAvailable={data.isEarlyAccessAvailable}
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

The browser receives the loader result. Return only values that are safe to expose.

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

Do not invent a parallel type that the schema does not check.

```ts
type MessageResponse = { status: string };
```

Reject padding before `.trim()` for exact contract strings. Accepted strings must keep their original value.

```ts
const exactTokenSchema = z
  .string()
  .refine((value) => value === value.trim(), {
    error: "The token must not start or end with whitespace.",
  })
  .trim();
```

Do not trim first and accept padded strings:

```ts
const exactTokenSchema = z.string().trim().min(1);
```

## Tests

Call tRPC procedures through `createCallerFactory` with the real router type.

```ts
const createAppCaller = createCallerFactory(appRouter);

const caller = createAppCaller(createTRPCRequestContext(request), {
  signal: request.signal,
}).products;

const health = await caller.getMessage();
```

Do not call a procedure through a string path that drops router inference.

```ts
await caller.query("products.getMessage");
```

Use MSW at network boundaries in unit tests. Keep request construction and response handling in the test.

Keep a direct fetch fake only when MSW cannot keep the behavior, such as an exact injected error or a timeout that stays the same.

```ts
const transportFailure = new Error("provider-credential-sentinel");
const fetchMock = vi.fn<typeof fetch>().mockRejectedValue(transportFailure);
vi.stubGlobal("fetch", fetchMock);
```

Run end-to-end tests against the built landing. Start the landing preview with the environment that the suite tests before you run the suite.

```ts
export default defineConfig({
  testDir: "./e2e",
  use: {
    baseURL: PREVIEW_URL,
  },
});
```

Point each external endpoint in the suite environment, such as the list sink, at a reserved `.invalid` host. The request then fails at once, and the suite does not depend on a third-party host.

## Components and functions

Keep anonymous callbacks inline when you pass or store them.

```ts
const loadLandingPageData = createServerFn({ method: "GET" }).handler(() =>
  getLandingPageData(),
);
```

## File names

Name server-only modules `*.mod.server.ts`. The server suffix keeps them out of browser bundles.
Name tests `*.test.ts` or `*.test.tsx`.
Keep only setup and shared helpers in `src/tests/`. The colocated-test check skips that directory.

Regenerate `src/routeTree.gen.ts` after route changes. Do not edit that file.

## Lint rules and checks

Leave `.oxlintrc.json` unchanged. The user owns rule activation in Oxlint. Put agent rule changes in the ESLint configuration.

When you add a Vitest discovery pattern, check that the ESLint test patterns cover it. Add a pattern only when the existing patterns do not cover it.

Keep React Doctor checks on the full frontend with the configured ignored paths. A changed-file scan can miss relationships between files.

Put each new ESLint rule in the configuration module for its topic. This keeps related policy together.

Register custom rules in `oxlint-plugin-actalog/index.ts`. Enable each rule in `fixture.config.json` for fixture checks. Enable global custom rules in `eslint-config/actalog-rules.ts`. Enable file-scoped custom rules in the topic configuration module that owns their file globs.

Resolve bindings through `sourceCode.getScope` and resolved references. Spelling alone misses aliases and shadowing.

Add a positive fixture and a negative fixture for each custom rule. Keep the exact count and ordered messages in `oxlint-plugin-actalog/fixture-cases.ts`. These expectations check which code the rule accepts and rejects.

Name the failing binding or source and the exact repair API or import path in each error message. This makes the correction specific to the failure.
