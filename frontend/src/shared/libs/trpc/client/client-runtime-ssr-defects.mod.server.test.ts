import { QueryClient, useSuspenseQuery } from "@tanstack/react-query";
import {
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { setupRouterSsrQueryIntegration } from "@tanstack/react-router-ssr-query";
import { getGlobalStartContext } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { TRPCError } from "@trpc/server";
import { createTRPCOptionsProxy } from "@trpc/tanstack-react-query";
import * as Effect from "effect/Effect";
import { createElement, Suspense } from "react";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";

import { BACKEND_HEALTH_CHECK_FAILURE_MESSAGE } from "#/domains/products/products-router.mod.server";
import {
  filterOperationCompleted,
  filterRequestCompleted,
  FIRST_RECORD_INDEX,
  SINGLE_CALL_COUNT,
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
  SAFE_ERROR_MESSAGE,
  TEST_RAW_ENV,
} from "#/shared/libs/effect/request-runtime-test-helpers.mod.server";
import {
  createCallerFactory,
  createTRPCRequestContext,
  createTRPCRouter,
  publicProcedure,
} from "#/shared/libs/trpc/utils/initializer/initializer.mod.server";

const SSR_DEFECT_ROUTE_PATH = "/ssr-defect";
const RAW_BUG_SENTINEL = "SENTINEL_SSR_RAW_PROCEDURE_BUG";
const RUNTIME_BUG_SENTINEL = "SENTINEL_SSR_RUNTIME_DEFECT";
const TRPC_NO_CAUSE_SENTINEL = "SENTINEL_SSR_TRPC_NO_CAUSE";
const TRPC_WRAPPER_SENTINEL = "SENTINEL_SSR_TRPC_WRAPPER";
const TRPC_CAUSE_SENTINEL = "SENTINEL_SSR_TRPC_CAUSE";
const MISSING_CONTEXT_ERROR_MESSAGE = "Request context is unavailable.";
const DEHYDRATED_STATE_PATTERN =
  /dehydratedAt:\d+,state:\$R\[\d+\]=\{[^\}]+\}/v;
const RAW_BUG_FRAME_PATTERN =
  /^throwSsrRawProcedureBug src\/shared\/libs\/trpc\/client\/client-runtime-ssr-defects\.mod\.server\.test\.ts:\d+:\d+$/v;
const RUNTIME_BUG_FRAME_PATTERN =
  /^throwSsrRuntimeDefect src\/shared\/libs\/trpc\/client\/client-runtime-ssr-defects\.mod\.server\.test\.ts:\d+:\d+$/v;
const TRPC_NO_CAUSE_FRAME_PATTERN =
  /^throwSsrTrpcNoCause src\/shared\/libs\/trpc\/client\/client-runtime-ssr-defects\.mod\.server\.test\.ts:\d+:\d+$/v;
const TRPC_CAUSE_FRAME_PATTERN =
  /^createSsrTrpcCause src\/shared\/libs\/trpc\/client\/client-runtime-ssr-defects\.mod\.server\.test\.ts:\d+:\d+$/v;

const harness = createServerEntryHarness();

beforeAll(async () => {
  await harness.install();
});

afterEach(() => {
  harness.clearRouter();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

afterAll(() => {
  harness.uninstall();
});

function throwSsrRawProcedureBug(): never {
  throw new TypeError(RAW_BUG_SENTINEL);
}

function throwSsrRuntimeDefect(): never {
  throw new RangeError(RUNTIME_BUG_SENTINEL);
}

function throwSsrTrpcNoCause(): never {
  throw new TRPCError({
    code: "INTERNAL_SERVER_ERROR",
    message: TRPC_NO_CAUSE_SENTINEL,
  });
}

function createSsrTrpcCause(): RangeError {
  return new RangeError(TRPC_CAUSE_SENTINEL);
}

function throwSsrTrpcWithCause(): never {
  throw new TRPCError({
    cause: createSsrTrpcCause(),
    code: "INTERNAL_SERVER_ERROR",
    message: TRPC_WRAPPER_SENTINEL,
  });
}

const ssrDefectRouter = createTRPCRouter({
  rawBug: publicProcedure.query(async () => {
    await Promise.resolve();
    return throwSsrRawProcedureBug();
  }),
  runtimeBug: publicProcedure.query(async ({ ctx, signal }) =>
    ctx.runtime.run("products.getMessage", Effect.sync(throwSsrRuntimeDefect), {
      signal,
      toRejection: (cause) =>
        new TRPCError({
          cause,
          code: "BAD_GATEWAY",
          message: BACKEND_HEALTH_CHECK_FAILURE_MESSAGE,
        }),
    }),
  ),
  trpcNoCause: publicProcedure.query(() => throwSsrTrpcNoCause()),
  trpcWithCause: publicProcedure.query(() => throwSsrTrpcWithCause()),
});

const createSsrDefectCaller = createCallerFactory(ssrDefectRouter);

function createScopedDefectProxy() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const request = getRequest();
  const trpc = createTRPCOptionsProxy({
    ctx: () => {
      const runtime = getGlobalStartContext()?.runtime;
      if (runtime == null) {
        throw new Error(MISSING_CONTEXT_ERROR_MESSAGE);
      }
      return createTRPCRequestContext(request, runtime);
    },
    queryClient,
    router: ssrDefectRouter,
  });
  return { queryClient, trpc };
}

function extractSerializedQueryState(html: string): string {
  const match = DEHYDRATED_STATE_PATTERN.exec(html);
  expect.assert(match != null);
  return match[0];
}

function expectCorrelatedDefectBeforeRequestCompletion(
  records: ReadonlyArray<Record<string, unknown>>,
  requestId: string,
  expected: {
    readonly errorClass: string;
    readonly framePattern: RegExp;
    readonly operation: string;
  },
): void {
  const defectRecords = filterOperationCompleted(records, "defect");
  expect(defectRecords).toHaveLength(SINGLE_CALL_COUNT);
  const defectRecord = defectRecords[FIRST_RECORD_INDEX];
  expect.assert(defectRecord != null);
  expect(defectRecord).toMatchObject({
    code: "UNEXPECTED_DEFECT",
    error_class: expected.errorClass,
    operation: expected.operation,
    outcome: "defect",
    request_id: requestId,
  });
  expect(String(defectRecord["frame_0"])).toMatch(expected.framePattern);

  const completedRequests = filterRequestCompleted(records);
  expect(completedRequests).toHaveLength(SINGLE_CALL_COUNT);
  const completedRequest = completedRequests[FIRST_RECORD_INDEX];
  expect.assert(completedRequest != null);
  expect(completedRequest).toMatchObject({
    outcome: "defect",
    request_id: requestId,
  });
  expect(records.indexOf(defectRecord)).toBeLessThan(
    records.indexOf(completedRequest),
  );
}

test("SSR loader query for a procedure bug outside runtime.run returns generic 500 and logs one defect with real error class and source line", async () => {
  stubEnvironment(TEST_RAW_ENV);
  const stdoutLines = captureStdout();
  const request = new Request(`${BASE_ORIGIN}${SSR_DEFECT_ROUTE_PATH}`);

  const response = await harness.fetchWithRouter(request, () => {
    const { queryClient, trpc } = createScopedDefectProxy();
    const rootRoute = createRootRoute({ component: DocumentShell });
    const failingRoute = createRoute({
      component: () => createElement("main", null, "never"),
      getParentRoute: () => rootRoute,
      loader: async () => queryClient.query(trpc.rawBug.queryOptions()),
      path: SSR_DEFECT_ROUTE_PATH,
    });
    const router = createRouter({
      routeTree: rootRoute.addChildren([failingRoute]),
    });
    setupRouterSsrQueryIntegration({ queryClient, router });
    return router;
  });
  const bodyText = await response.text();
  await flushMicrotasks();

  expect(response.status).toBe(INTERNAL_SERVER_ERROR_STATUS_CODE);
  const requestId = response.headers.get(REQUEST_ID_HEADER);
  expect.assert(requestId != null);
  expect(bodyText).toBe(SAFE_ERROR_MESSAGE);
  expect(bodyText).not.toContain(RAW_BUG_SENTINEL);
  expect(stdoutLines.join("\n")).not.toContain(RAW_BUG_SENTINEL);

  expectCorrelatedDefectBeforeRequestCompletion(
    parseDiagnosticLines(stdoutLines),
    requestId,
    {
      errorClass: "TypeError",
      framePattern: RAW_BUG_FRAME_PATTERN,
      operation: "trpc",
    },
  );
});

test.each([
  {
    expectedErrorClass: "TypeError",
    expectedFramePattern: RAW_BUG_FRAME_PATTERN,
    expectedOperation: "trpc",
    label: "procedure bug outside runtime.run",
    procedure: "rawBug" as const,
    sentinelMessages: [RAW_BUG_SENTINEL],
  },
  {
    expectedErrorClass: "TRPCError",
    expectedFramePattern: TRPC_NO_CAUSE_FRAME_PATTERN,
    expectedOperation: "trpc",
    label: "TRPCError INTERNAL_SERVER_ERROR with no cause",
    procedure: "trpcNoCause" as const,
    sentinelMessages: [TRPC_NO_CAUSE_SENTINEL],
  },
  {
    expectedErrorClass: "RangeError",
    expectedFramePattern: TRPC_CAUSE_FRAME_PATTERN,
    expectedOperation: "trpc",
    label: "TRPCError INTERNAL_SERVER_ERROR with cause",
    procedure: "trpcWithCause" as const,
    sentinelMessages: [TRPC_WRAPPER_SENTINEL, TRPC_CAUSE_SENTINEL],
  },
  {
    expectedErrorClass: "RangeError",
    expectedFramePattern: RUNTIME_BUG_FRAME_PATTERN,
    expectedOperation: "products.getMessage",
    label: "defect inside runtime.run",
    procedure: "runtimeBug" as const,
    sentinelMessages: [RUNTIME_BUG_SENTINEL],
  },
])(
  "SSR loader prefetchQuery for $label omits original message, cause and stack from serialized query state and logs one defect with real class and source line",
  async ({
    expectedErrorClass,
    expectedFramePattern,
    expectedOperation,
    procedure,
    sentinelMessages,
  }) => {
    stubEnvironment(TEST_RAW_ENV);
    const stdoutLines = captureStdout();
    const request = new Request(`${BASE_ORIGIN}${SSR_DEFECT_ROUTE_PATH}`);

    const response = await harness.fetchWithRouter(request, () => {
      const { queryClient, trpc } = createScopedDefectProxy();
      const rootRoute = createRootRoute({ component: DocumentShell });
      const prefetchedRoute = createRoute({
        component: () => createElement("main", null, "prefetched-shell"),
        getParentRoute: () => rootRoute,
        loader: async () => {
          await Promise.allSettled([
            queryClient.query(trpc[procedure].queryOptions()),
          ]);
        },
        path: SSR_DEFECT_ROUTE_PATH,
      });
      const router = createRouter({
        routeTree: rootRoute.addChildren([prefetchedRoute]),
      });
      setupRouterSsrQueryIntegration({ queryClient, router });
      return router;
    });
    const html = await response.text();
    await flushMicrotasks();

    expect(response.status).toBe(OK_STATUS_CODE);
    const requestId = response.headers.get(REQUEST_ID_HEADER);
    expect.assert(requestId != null);
    for (const sentinelMessage of sentinelMessages) {
      expect(html).not.toContain(sentinelMessage);
    }
    const serializedState = extractSerializedQueryState(html);
    expect(serializedState).toContain(`new Error("${SAFE_ERROR_MESSAGE}")`);
    expect(serializedState).not.toContain("cause");
    expect(serializedState).not.toContain("stack");
    expect(serializedState).not.toContain("client-runtime-ssr-defects");

    const rawStdout = stdoutLines.join("\n");
    for (const sentinelMessage of sentinelMessages) {
      expect(rawStdout).not.toContain(sentinelMessage);
    }
    expectCorrelatedDefectBeforeRequestCompletion(
      parseDiagnosticLines(stdoutLines),
      requestId,
      {
        errorClass: expectedErrorClass,
        framePattern: expectedFramePattern,
        operation: expectedOperation,
      },
    );
  },
);

test("SSR useSuspenseQuery in Suspense for a procedure bug outside runtime.run omits original message, cause and stack from serialized query state and logs one defect with real class and source line", async () => {
  stubEnvironment(TEST_RAW_ENV);
  const stdoutLines = captureStdout();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const request = new Request(`${BASE_ORIGIN}${SSR_DEFECT_ROUTE_PATH}`);

  const response = await harness.fetchWithRouter(request, () => {
    const { queryClient, trpc } = createScopedDefectProxy();
    function FailingSuspenseChild() {
      const result = useSuspenseQuery(trpc.rawBug.queryOptions());
      return createElement("div", null, String(result.data));
    }
    const rootRoute = createRootRoute({ component: DocumentShell });
    const suspenseRoute = createRoute({
      component: () =>
        createElement(
          "main",
          null,
          createElement(
            Suspense,
            { fallback: createElement("div", null, "loading") },
            createElement(FailingSuspenseChild),
          ),
        ),
      getParentRoute: () => rootRoute,
      path: SSR_DEFECT_ROUTE_PATH,
    });
    const router = createRouter({
      routeTree: rootRoute.addChildren([suspenseRoute]),
    });
    setupRouterSsrQueryIntegration({ queryClient, router });
    return router;
  });
  const html = await response.text();
  await flushMicrotasks();

  expect(response.status).toBe(OK_STATUS_CODE);
  const requestId = response.headers.get(REQUEST_ID_HEADER);
  expect.assert(requestId != null);
  expect(html).not.toContain(RAW_BUG_SENTINEL);
  const serializedState = extractSerializedQueryState(html);
  expect(serializedState).toContain(`new Error("${SAFE_ERROR_MESSAGE}")`);
  expect(serializedState).not.toContain("cause");
  expect(serializedState).not.toContain("stack");
  expect(serializedState).not.toContain("client-runtime-ssr-defects");

  expect(stdoutLines.join("\n")).not.toContain(RAW_BUG_SENTINEL);
  expectCorrelatedDefectBeforeRequestCompletion(
    parseDiagnosticLines(stdoutLines),
    requestId,
    {
      errorClass: "TypeError",
      framePattern: RAW_BUG_FRAME_PATTERN,
      operation: "trpc",
    },
  );
});

test("SSR procedure defect inside runtime.run logs exactly one UNEXPECTED_DEFECT with original source line when server rendering wraps the error twice", async () => {
  stubEnvironment(TEST_RAW_ENV);
  const stdoutLines = captureStdout();
  const request = new Request(`${BASE_ORIGIN}${SSR_DEFECT_ROUTE_PATH}`);

  const response = await harness.fetchWithRouter(request, () => {
    const rootRoute = createRootRoute({ component: DocumentShell });
    const failingRoute = createRoute({
      component: () => createElement("main", null, "never"),
      getParentRoute: () => rootRoute,
      async loader() {
        const startContext = getGlobalStartContext();
        expect.assert(startContext != null);
        const [settled] = await Promise.allSettled([
          createSsrDefectCaller(
            createTRPCRequestContext(request, startContext.runtime),
            { signal: request.signal },
          ).runtimeBug(),
        ]);
        expect.assert(settled.status === "rejected");
        throw new Error("SSR double wrapper", { cause: settled.reason });
      },
      path: SSR_DEFECT_ROUTE_PATH,
    });
    return createRouter({ routeTree: rootRoute.addChildren([failingRoute]) });
  });
  const bodyText = await response.text();
  await flushMicrotasks();

  expect(response.status).toBe(INTERNAL_SERVER_ERROR_STATUS_CODE);
  const requestId = response.headers.get(REQUEST_ID_HEADER);
  expect.assert(requestId != null);
  expect(bodyText).toBe(SAFE_ERROR_MESSAGE);
  expect(bodyText).not.toContain(RUNTIME_BUG_SENTINEL);
  expect(stdoutLines.join("\n")).not.toContain(RUNTIME_BUG_SENTINEL);

  expectCorrelatedDefectBeforeRequestCompletion(
    parseDiagnosticLines(stdoutLines),
    requestId,
    {
      errorClass: "RangeError",
      framePattern: RUNTIME_BUG_FRAME_PATTERN,
      operation: "products.getMessage",
    },
  );
});
