import type { QueryClient } from "@tanstack/react-query";
import {
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { createServerEntry } from "@tanstack/react-start/server-entry";
import { TRPCError } from "@trpc/server";
import { http as mswHttp, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { createElement } from "react";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";

import { BACKEND_HEALTH_CHECK_FAILURE_MESSAGE } from "#/domains/products/products-router.mod.server";
import {
  B3_SENTINEL,
  COOKIE_SENTINEL,
  DISTINCT_ID_SENTINEL,
  EXPECTED_ABSENT_HEADERS,
  filterOperationCompleted,
  FIRST_RECORD_INDEX,
  HEALTH_ENDPOINT_URL,
  INCOMING_SENSITIVE_HEADERS,
  REACHABLE_HEALTH_BODY,
  readForbiddenHeaders,
  SERVICE_UNAVAILABLE_RESPONSE_INIT,
  SINGLE_CALL_COUNT,
  TRACEPARENT_SENTINEL,
} from "#/domains/products/products-router-test-helpers.mod.server";
import {
  BASE_ORIGIN,
  createServerEntryHarness,
  DocumentShell,
  stubEnvironment,
} from "#/server-test-helpers.mod.server";
import {
  INTERNAL_SERVER_ERROR_STATUS_CODE,
  OK_STATUS_CODE,
} from "#/shared/constants/http/status-codes/status-codes.mod";
import {
  captureStdout,
  flushMicrotasks,
  parseDiagnosticLines,
  REQUEST_ID_HEADER,
  REQUEST_ID_HEX_PATTERN,
  SAFE_ERROR_MESSAGE,
  SERVICE_UNAVAILABLE_STATUS_CODE,
  SESSION_A,
  SESSION_B,
  SESSION_ID_HEADER,
  TEST_RAW_ENV,
} from "#/shared/libs/effect/request-runtime-test-helpers.mod.server";
import {
  getBaseTRPCURL,
  getRouterContext,
  initializeTRPCClient,
  ONE_MINUTE_STALE_TIME,
} from "#/shared/libs/trpc/client/client-runtime.mod";
import { appBindingsMiddleware } from "#/shared/middlewares/app-bindings/app-bindings.mod";

const EXPECTED_STALE_TIME_MS = 60_000;
const SSR_HEALTH_ROUTE_PATH = "/health-ssr";
const MISSING_CONTEXT_ERROR_MESSAGE = "Request context is unavailable.";
const CONCURRENT_RENDER_COUNT = 2;

const server = setupServer();
const harness = createServerEntryHarness();

beforeAll(async () => {
  server.listen({ onUnhandledFrame: "error" });
  await harness.install();
});

afterEach(() => {
  harness.clearRouter();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  server.resetHandlers();
});

afterAll(() => {
  harness.uninstall();
  server.close();
});

function isQueryClientReader(value: unknown): value is () => unknown {
  return typeof value === "function";
}

function createSsrHealthRouter() {
  const trpcClient = initializeTRPCClient(getBaseTRPCURL());
  const routerContext = getRouterContext(trpcClient);
  const rootRoute = createRootRoute({ component: DocumentShell });
  const healthRoute = createRoute({
    component: () => {
      const data = routerContext.queryClient.getQueryData(
        routerContext.trpc.products.getMessage.queryKey(),
      );
      return createElement("main", null, data?.status ?? "missing");
    },
    getParentRoute: () => rootRoute,
    loader: async () =>
      routerContext.queryClient.query(
        routerContext.trpc.products.getMessage.queryOptions(),
      ),
    path: SSR_HEALTH_ROUTE_PATH,
  });
  return createRouter({ routeTree: rootRoute.addChildren([healthRoute]) });
}

test("each server request owns its query cache", async () => {
  const clients: QueryClient[] = [];
  const entry = createServerEntry({
    fetch(request) {
      const client = initializeTRPCClient(new URL("/api/trpc", request.url));
      clients.push(getRouterContext(client).queryClient);
      return new Response();
    },
  });
  await entry.fetch(new Request("https://frontend.test/first"));
  const [first] = clients;
  expect.assert(first != null);
  const queryKey = ["request-local"];
  first.setQueryData(queryKey, "first request");
  await entry.fetch(new Request("https://frontend.test/second"));
  const [, second] = clients;
  expect.assert(second != null);
  expect(second.getQueryData(queryKey)).toBeUndefined();
  expect(ONE_MINUTE_STALE_TIME).toBe(EXPECTED_STALE_TIME_MS);
  expect(second.getDefaultOptions().queries?.staleTime).toBe(
    ONE_MINUTE_STALE_TIME,
  );
});

test("two server requests receive distinct tRPC option proxies, each bound to its own query client", async () => {
  const contexts: Array<ReturnType<typeof getRouterContext>> = [];
  const entry = createServerEntry({
    fetch(request) {
      const client = initializeTRPCClient(new URL("/api/trpc", request.url));
      contexts.push(getRouterContext(client));
      return new Response();
    },
  });

  await entry.fetch(new Request(`${BASE_ORIGIN}/first`));
  await entry.fetch(new Request(`${BASE_ORIGIN}/second`));

  const [first, second] = contexts;
  expect.assert(first != null && second != null);
  expect(first.queryClient).not.toBe(second.queryClient);
  expect(first.trpc).not.toBe(second.trpc);
  const readFirstBoundClient: unknown = Reflect.get(first.trpc, "~queryClient");
  const readSecondBoundClient: unknown = Reflect.get(
    second.trpc,
    "~queryClient",
  );
  expect.assert(isQueryClientReader(readFirstBoundClient));
  expect.assert(isQueryClientReader(readSecondBoundClient));
  expect(readFirstBoundClient()).toBe(first.queryClient);
  expect(readSecondBoundClient()).toBe(second.queryClient);
});

test("SSR options proxy invokes real caller with scoped Start context, makes no HTTP round-trip to /api/trpc, and forwards zero incoming PostHog, cookie or trace headers", async () => {
  stubEnvironment(TEST_RAW_ENV);
  const stdoutLines = captureStdout();
  const capturedBackendHeaders: Array<Array<string | null>> = [];
  server.use(
    mswHttp.get(HEALTH_ENDPOINT_URL, ({ request }) => {
      capturedBackendHeaders.push(readForbiddenHeaders(request));
      return HttpResponse.json(REACHABLE_HEALTH_BODY);
    }),
  );

  const request = new Request(`${BASE_ORIGIN}${SSR_HEALTH_ROUTE_PATH}`, {
    headers: INCOMING_SENSITIVE_HEADERS,
  });
  const response = await harness.fetchWithRouter(
    request,
    createSsrHealthRouter,
  );
  const html = await response.text();
  await flushMicrotasks();

  expect(response.status).toBe(OK_STATUS_CODE);
  expect(html).toContain(REACHABLE_HEALTH_BODY.status);
  expect(capturedBackendHeaders).toStrictEqual([EXPECTED_ABSENT_HEADERS]);
  const requestId = response.headers.get(REQUEST_ID_HEADER);
  expect.assert(requestId != null);
  expect(requestId).toMatch(REQUEST_ID_HEX_PATTERN);

  const rawStdout = stdoutLines.join("\n");
  expect(rawStdout).not.toContain(DISTINCT_ID_SENTINEL);
  expect(rawStdout).not.toContain(COOKIE_SENTINEL);
  expect(rawStdout).not.toContain(TRACEPARENT_SENTINEL);
  expect(rawStdout).not.toContain(B3_SENTINEL);

  const records = parseDiagnosticLines(stdoutLines);
  const operations = filterOperationCompleted(records);
  expect(operations).toHaveLength(SINGLE_CALL_COUNT);
  expect(operations[FIRST_RECORD_INDEX]).toMatchObject({
    operation: "products.getMessage",
    outcome: "ok",
    request_id: requestId,
    sessionId: SESSION_A,
  });
});

test("SSR options proxy in a Start request without app bindings middleware rejects with Request context is unavailable", async () => {
  vi.spyOn(appBindingsMiddleware.options, "server").mockImplementationOnce(
    async ({ next }) => next(),
  );
  const rejectedErrors: unknown[] = [];
  const request = new Request(`${BASE_ORIGIN}${SSR_HEALTH_ROUTE_PATH}`);

  await harness.fetchWithRouter(request, () => {
    const trpcClient = initializeTRPCClient(getBaseTRPCURL());
    const routerContext = getRouterContext(trpcClient);
    const rootRoute = createRootRoute({ component: DocumentShell });
    const route = createRoute({
      component: () => createElement("main", null, "missing-context"),
      getParentRoute: () => rootRoute,
      async loader() {
        const [settled] = await Promise.allSettled([
          routerContext.queryClient.query(
            routerContext.trpc.products.getMessage.queryOptions(),
          ),
        ]);
        if (settled.status === "rejected") {
          rejectedErrors.push(settled.reason);
        }
        return null;
      },
      path: SSR_HEALTH_ROUTE_PATH,
    });
    return createRouter({ routeTree: rootRoute.addChildren([route]) });
  });

  expect(rejectedErrors).toHaveLength(SINGLE_CALL_COUNT);
  const [error] = rejectedErrors;
  expect.assert(error instanceof Error);
  expect(error.message).toBe(MISSING_CONTEXT_ERROR_MESSAGE);
});

test("SSR backend outage rejects with safe BAD_GATEWAY message and logs one BACKEND_STATUS failure with zero UNEXPECTED_DEFECT", async () => {
  stubEnvironment(TEST_RAW_ENV);
  const stdoutLines = captureStdout();
  server.use(
    mswHttp.get(
      HEALTH_ENDPOINT_URL,
      () => new HttpResponse(null, SERVICE_UNAVAILABLE_RESPONSE_INIT),
    ),
  );

  const observedRejections: unknown[] = [];
  const request = new Request(`${BASE_ORIGIN}${SSR_HEALTH_ROUTE_PATH}`);
  const response = await harness.fetchWithRouter(request, () => {
    const trpcClient = initializeTRPCClient(getBaseTRPCURL());
    const routerContext = getRouterContext(trpcClient);
    const rootRoute = createRootRoute({ component: DocumentShell });
    const failingRoute = createRoute({
      component: () => createElement("main", null, "never"),
      getParentRoute: () => rootRoute,
      async loader() {
        const pending = routerContext.queryClient.query(
          routerContext.trpc.products.getMessage.queryOptions(),
        );
        const [settled] = await Promise.allSettled([pending]);
        if (settled.status === "rejected") {
          observedRejections.push(settled.reason);
        }
        return pending;
      },
      path: SSR_HEALTH_ROUTE_PATH,
    });
    return createRouter({ routeTree: rootRoute.addChildren([failingRoute]) });
  });
  const bodyText = await response.text();
  await flushMicrotasks();

  expect(response.status).toBe(INTERNAL_SERVER_ERROR_STATUS_CODE);
  expect(bodyText).toBe(SAFE_ERROR_MESSAGE);
  expect(observedRejections).toHaveLength(SINGLE_CALL_COUNT);
  const [rejection] = observedRejections;
  expect.assert(rejection instanceof TRPCError);
  expect(rejection.code).toBe("BAD_GATEWAY");
  expect(rejection.message).toBe(BACKEND_HEALTH_CHECK_FAILURE_MESSAGE);

  const records = parseDiagnosticLines(stdoutLines);
  expect(filterOperationCompleted(records, "defect")).toStrictEqual([]);
  const failureRecords = filterOperationCompleted(records, "failure");
  expect(failureRecords).toHaveLength(SINGLE_CALL_COUNT);
  expect(failureRecords[FIRST_RECORD_INDEX]).toMatchObject({
    code: "BACKEND_STATUS",
    dependency_status: SERVICE_UNAVAILABLE_STATUS_CODE,
    operation: "products.getMessage",
    outcome: "failure",
  });
});

test("concurrent server renders never reuse one request runtime for a second request", async () => {
  stubEnvironment(TEST_RAW_ENV);
  const stdoutLines = captureStdout();
  const bothStarted = Promise.withResolvers<null>();
  const releaseResponses = Promise.withResolvers<null>();
  let inFlightCount = 0;

  server.use(
    mswHttp.get(HEALTH_ENDPOINT_URL, async () => {
      inFlightCount += 1;
      if (inFlightCount === CONCURRENT_RENDER_COUNT) {
        bothStarted.resolve(null);
      }
      await releaseResponses.promise;
      return HttpResponse.json(REACHABLE_HEALTH_BODY);
    }),
  );

  const firstRequest = new Request(`${BASE_ORIGIN}${SSR_HEALTH_ROUTE_PATH}`, {
    headers: { [SESSION_ID_HEADER]: SESSION_A },
  });
  const secondRequest = new Request(`${BASE_ORIGIN}${SSR_HEALTH_ROUTE_PATH}`, {
    headers: { [SESSION_ID_HEADER]: SESSION_B },
  });

  const firstResponsePromise = harness.fetchWithRouter(
    firstRequest,
    createSsrHealthRouter,
  );
  const secondResponsePromise = harness.fetchWithRouter(
    secondRequest,
    createSsrHealthRouter,
  );

  await bothStarted.promise;
  releaseResponses.resolve(null);
  const [firstResponse, secondResponse] = await Promise.all([
    firstResponsePromise,
    secondResponsePromise,
  ]);
  await Promise.all([firstResponse.text(), secondResponse.text()]);
  await flushMicrotasks();

  const firstRequestId = firstResponse.headers.get(REQUEST_ID_HEADER);
  const secondRequestId = secondResponse.headers.get(REQUEST_ID_HEADER);
  expect.assert(firstRequestId != null && secondRequestId != null);
  expect(firstRequestId).not.toBe(secondRequestId);

  const records = parseDiagnosticLines(stdoutLines);
  const completedOperations = filterOperationCompleted(records, "ok");
  expect(completedOperations).toHaveLength(CONCURRENT_RENDER_COUNT);
  expect(
    completedOperations.map((record) => ({
      operation: record["operation"],
      request_id: record["request_id"],
      sessionId: record["sessionId"],
    })),
  ).toStrictEqual(
    expect.arrayContaining([
      {
        operation: "products.getMessage",
        request_id: firstRequestId,
        sessionId: SESSION_A,
      },
      {
        operation: "products.getMessage",
        request_id: secondRequestId,
        sessionId: SESSION_B,
      },
    ]),
  );
});
