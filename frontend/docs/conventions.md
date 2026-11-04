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

Do not store a client in a module-level `const`. That client can share state between requests.

```ts
const telemetryHttpClient = createTelemetryHttpClient(backendUrl);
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

Pass the request `AbortSignal` to each backend HTTP call. Use a relative path after app bindings set the base URL.

```ts
httpClient.get("/api/health", { signal: signal ?? null });
```

Do not rebuild the backend origin in the procedure:

```ts
httpClient.get(`${backendUrl}/api/health`, { signal });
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

Keep `neverthrow` in non-test `.server` modules under `src/` and in `scripts/`.
Use `async`/`await` in other source files and in tests.
This keeps `neverthrow` out of browser code.

```ts
import { ResultAsync } from "neverthrow";

const backendHealthStatusResult = await ResultAsync.fromPromise(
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

```ts
export async function requestEarlyAccess(
  input: EarlyAccessInput,
): Promise<EarlyAccessResult> {
  try {
    return await submitEarlyAccess({ data: input });
  } catch (error: unknown) {
    if (error instanceof Error) {
      return { reason: "network", stored: false };
    }
    return { reason: "network", stored: false };
  }
}
```

Do not import `neverthrow` in a route, component, or test.

```ts
import { ResultAsync } from "neverthrow";

const result = await ResultAsync.fromPromise(
  submitEarlyAccess({ data: input }),
  () => ({ reason: "network", stored: false }) as const,
);
```

`scripts/hard-clean.ts` and `scripts/soft-clean.ts` must run without installed dependencies. Use Node built-ins only.

```ts
import { rm } from "node:fs/promises";

await Promise.all(
  PATHS.map(async (path) =>
    rm(path, {
      force: true,
      recursive: true,
    }),
  ),
);
```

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
Handle every `Result` and awaited `ResultAsync`. Thenable lint checks do not prove that the code reads the inner result.

```ts
const responseResult = await ResultAsync.fromPromise(/* ... */);
if (responseResult.isErr()) {
  throw responseResult.error;
}
return responseResult.value;
```

Do not ignore the inner result:

```ts
await ResultAsync.fromPromise(/* ... */);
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

The browser receives the loader result. Return only values that are safe to expose. Pass the landing analytics configuration with that result and then through component props. This keeps its source explicit without a separate context or provider.

The router has no `queryClient` or `trpc` context, and no app code mounts `TRPCProvider`. Keep tRPC and TanStack Query out of the landing routes. They add to the first JavaScript of `/`, and the build fails when that JavaScript is over its budget or contains `QueryClient`, `createTRPCClient`, or `createTRPCContext`.
The project has not decided how a route reaches tRPC in the browser. Ask the owner before you add a route that needs a tRPC query.

## Contracts

Use Zod for validation in application code and tools.
Treat dependency and tool output as `unknown` until a schema checks it. A type name does not check external data.

```ts
const safeEnvironmentVariables = environmentSchema.parse(process.env);

const health = await httpClient
  .get("/api/health", { signal: signal ?? null })
  .json(messageResponseSchema);
```

Do not trust a type name or a cast:

```ts
type MessageResponse = { status: string };

const health = (await response.json()) as MessageResponse;
return health.status;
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

Export a schema-derived type beside its schema when tests need it.

```ts
export const backendErrorResponseSchema = z.object({
  error: z.string().trim().nonempty(),
});

export type BackendErrorResponse = z.output<typeof backendErrorResponseSchema>;
```

```ts
const response: BackendErrorResponse = {
  error: "processing capacity temporarily unavailable",
};
```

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
Set `onUnhandledFrame` to `"error"` and reset handlers after each test.

```ts
const server = setupServer();

beforeAll(() => {
  server.listen({ onUnhandledFrame: "error" });
});

afterEach(() => {
  server.resetHandlers();
});

afterAll(() => {
  server.close();
});
```

Read or clone the request body inside the MSW handler. Ky can consume the body before a later assertion reads it.

```ts
const backendBodies: unknown[] = [];
const handler = vi.fn<HttpResponseResolver>(
  async ({ request: backendRequest }) => {
    backendBodies.push(await backendRequest.json());
    return HttpResponse.json(response);
  },
);
server.use(http.get("https://backend.test/api/events", handler));

const { telemetryHttpClient } = getAppBindings();
await telemetryHttpClient.get("/api/events");

expect(handler).toHaveBeenCalledOnce();
```

Do not read `handlerInfo.request.json()` after Ky has already consumed the body.

Keep a direct fetch fake only when MSW cannot keep the behavior, such as an exact injected error or a timeout that stays the same.

```ts
const transportFailure = new Error("provider-credential-sentinel");
const fetchMock = vi.fn<typeof fetch>().mockRejectedValue(transportFailure);
vi.stubGlobal("fetch", fetchMock);
```

Do not use MSW to replace a running service in end-to-end tests.

Capture a rejected error, then narrow it once with `expect.assert` before assertions that always run. Apply this in test helpers too.

```ts
let failure: unknown = null;
try {
  await caller.getMessage();
} catch (error) {
  failure = error;
}

expect.assert(failure instanceof TRPCError);
expect(failure.code).toBe("BAD_GATEWAY");
expect(failure.message).toBe(BACKEND_HEALTH_CHECK_FAILURE_MESSAGE);
```

Run end-to-end tests against the built landing. Start the landing preview with the environment that the suite tests before you run the suite. The Playwright config does not start servers.

```ts
export default defineConfig({
  testDir: "./e2e",
  use: {
    baseURL: PREVIEW_URL,
  },
});
```

Point each external endpoint in the suite environment, such as the list sink, at a reserved `.invalid` host. The request then fails at once, and the suite does not depend on a third-party host.

The suite uses no network mocks, with one exception. The analytics suite stubs the PostHog `/relay` path. That suite uses a dummy project token, and the stub keeps its events out of PostHog Cloud. The stub has one narrow lint exception that states this reason. Do not add other network stubs.

## Components and functions

Name Effect hooks for the work they keep in sync, not for mount timing.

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

Do not name the hook for mount timing.

```ts
const useMount = (callback: () => void) => {
  useEffect(callback, []);
};
```

Keep anonymous callbacks inline when you pass or store them.

```ts
const loadLandingPageData = createServerFn({ method: "GET" }).handler(() =>
  getLandingPageData(),
);
```

## File names

Name server-only modules `*.mod.server.ts`. The server suffix keeps them out of browser bundles.
Name tests `*.test.ts` or `*.test.tsx`. Use `*.server.test.ts` for server tests so Vitest runs them in Node instead of a DOM environment.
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
