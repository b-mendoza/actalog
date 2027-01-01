import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { http as mswHttp, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";

import { BACKEND_HEALTH_CHECK_FAILURE_MESSAGE } from "#/domains/products/products-router.mod.server";
import {
  B3_SENTINEL,
  BACKEND_HOST_DETAIL,
  BACKEND_PATH_DETAIL,
  COOKIE_SENTINEL,
  createTrpcApiTestRouter,
  decodeTrpcErrorPayload,
  decodeTrpcSuccessPayload,
  DISTINCT_ID_SENTINEL,
  EXPECTED_ABSENT_HEADERS,
  filterOperationCompleted,
  filterRequestCompleted,
  FIRST_RECORD_INDEX,
  HEALTH_ENDPOINT_URL,
  HTTP_NOT_FOUND_STATUS_CODE,
  INCOMING_SENSITIVE_HEADERS,
  REACHABLE_HEALTH_BODY,
  readForbiddenHeaders,
  SERVICE_UNAVAILABLE_RESPONSE_INIT,
  SINGLE_CALL_COUNT,
  TRACEPARENT_SENTINEL,
  TRPC_HEALTH_URL,
  TRPC_UNKNOWN_PROCEDURE_URL,
  UNEXPECTED_STATUS_SENTINEL,
} from "#/domains/products/products-router-test-helpers.mod.server";
import { Route as TrpcRoute } from "#/routes/api/trpc.$";
import {
  BASE_ORIGIN,
  CLIENT_CLOSED_REQUEST_STATUS_CODE,
  createServerEntryHarness,
  stubEnvironment,
} from "#/server-test-helpers.mod.server";
import {
  BAD_GATEWAY_STATUS_CODE,
  METHOD_NOT_ALLOWED_STATUS_CODE,
  OK_STATUS_CODE,
} from "#/shared/constants/http/status-codes/status-codes.mod";
import { openRequest } from "#/shared/libs/effect/request-runtime.mod.server";
import {
  captureStdout,
  DEVELOPMENT_RAW_ENV,
  flushMicrotasks,
  parseDiagnosticLines,
  REQUEST_ID_HEADER,
  REQUEST_ID_HEX_PATTERN,
  runInStartEntry,
  SERVICE_UNAVAILABLE_STATUS_CODE,
  SESSION_A,
  TEST_RAW_ENV,
} from "#/shared/libs/effect/request-runtime-test-helpers.mod.server";
import {
  createTRPCRequestContext,
  createTRPCRouter,
  publicProcedure,
} from "#/shared/libs/trpc/utils/initializer/initializer.mod.server";

const TRPC_ENDPOINT = "/api/trpc";
const TRPC_BATCH_HEALTH_URL = `${BASE_ORIGIN}/api/trpc/products.getMessage,products.getMessage?batch=1`;
const BATCH_CALL_COUNT = 2;
const SIGNAL_ABORT_READ_INDEX = 2;
const JSON_POST_HEADERS = {
  "content-type": "application/json",
  origin: BASE_ORIGIN,
} as const;
const EMPTY_JSON_BODY = "{}";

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

test("HTTP GET /api/trpc/products.getMessage returns reachable health, sets X-Request-ID, and forwards zero incoming PostHog, cookie or trace headers", async () => {
  stubEnvironment(TEST_RAW_ENV);
  const stdoutLines = captureStdout();
  const capturedBackendHeaders: Array<Array<string | null>> = [];
  server.use(
    mswHttp.get(HEALTH_ENDPOINT_URL, ({ request }) => {
      capturedBackendHeaders.push(readForbiddenHeaders(request));
      return HttpResponse.json(REACHABLE_HEALTH_BODY);
    }),
  );

  const response = await harness.fetchWithRouter(
    new Request(TRPC_HEALTH_URL, { headers: INCOMING_SENSITIVE_HEADERS }),
    createTrpcApiTestRouter,
  );
  await flushMicrotasks();

  expect(response.status).toBe(OK_STATUS_CODE);
  const requestId = response.headers.get(REQUEST_ID_HEADER);
  expect.assert(requestId != null);
  expect(requestId).toMatch(REQUEST_ID_HEX_PATTERN);
  expect(decodeTrpcSuccessPayload(await response.text())).toStrictEqual(
    REACHABLE_HEALTH_BODY,
  );
  expect(capturedBackendHeaders).toStrictEqual([EXPECTED_ABSENT_HEADERS]);

  const rawStdout = stdoutLines.join("\n");
  expect(rawStdout).not.toContain(DISTINCT_ID_SENTINEL);
  expect(rawStdout).not.toContain(COOKIE_SENTINEL);
  expect(rawStdout).not.toContain(TRACEPARENT_SENTINEL);
  expect(rawStdout).not.toContain(B3_SENTINEL);

  const records = parseDiagnosticLines(stdoutLines);
  expect(filterRequestCompleted(records)[FIRST_RECORD_INDEX]).toMatchObject({
    outcome: "ok",
    request_id: requestId,
    sessionId: SESSION_A,
    status: OK_STATUS_CODE,
  });
});

test.each([
  ["test environment", TEST_RAW_ENV],
  ["development environment", DEVELOPMENT_RAW_ENV],
] as const)(
  "HTTP backend outage in %s returns safe BAD_GATEWAY without stack, cause or path detail and logs one BACKEND_STATUS failure with no UNEXPECTED_DEFECT",
  async (_label, rawEnvironment) => {
    stubEnvironment(rawEnvironment);
    const stdoutLines = captureStdout();
    server.use(
      mswHttp.get(
        HEALTH_ENDPOINT_URL,
        () => new HttpResponse(null, SERVICE_UNAVAILABLE_RESPONSE_INIT),
      ),
    );

    const response = await harness.fetchWithRouter(
      new Request(TRPC_HEALTH_URL),
      createTrpcApiTestRouter,
    );
    await flushMicrotasks();

    expect(response.status).toBe(BAD_GATEWAY_STATUS_CODE);
    const bodyText = await response.text();
    expect(bodyText).not.toContain("stack");
    expect(bodyText).not.toContain("cause");
    expect(bodyText).not.toContain(BACKEND_HOST_DETAIL);
    expect(bodyText).not.toContain(BACKEND_PATH_DETAIL);
    expect(bodyText).not.toContain("products-router.mod.server.ts");

    const errorPayload = decodeTrpcErrorPayload(bodyText);
    expect(errorPayload.message).toBe(BACKEND_HEALTH_CHECK_FAILURE_MESSAGE);
    expect(errorPayload.data).toStrictEqual({
      code: "BAD_GATEWAY",
      httpStatus: BAD_GATEWAY_STATUS_CODE,
      path: "products.getMessage",
    });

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
  },
);

test("HTTP schema mismatch in development returns safe BAD_GATEWAY without stack, schema value or backend path detail and logs one BACKEND_SCHEMA failure", async () => {
  stubEnvironment(DEVELOPMENT_RAW_ENV);
  const stdoutLines = captureStdout();
  server.use(
    mswHttp.get(HEALTH_ENDPOINT_URL, () =>
      HttpResponse.json({ status: UNEXPECTED_STATUS_SENTINEL }),
    ),
  );

  const response = await harness.fetchWithRouter(
    new Request(TRPC_HEALTH_URL),
    createTrpcApiTestRouter,
  );
  await flushMicrotasks();

  expect(response.status).toBe(BAD_GATEWAY_STATUS_CODE);
  const bodyText = await response.text();
  expect(bodyText).not.toContain(UNEXPECTED_STATUS_SENTINEL);
  expect(bodyText).not.toContain("stack");
  expect(bodyText).not.toContain(BACKEND_HOST_DETAIL);
  expect(bodyText).not.toContain(BACKEND_PATH_DETAIL);
  expect(decodeTrpcErrorPayload(bodyText)).toStrictEqual({
    data: {
      code: "BAD_GATEWAY",
      httpStatus: BAD_GATEWAY_STATUS_CODE,
      path: "products.getMessage",
    },
    message: BACKEND_HEALTH_CHECK_FAILURE_MESSAGE,
  });

  const records = parseDiagnosticLines(stdoutLines);
  expect(filterOperationCompleted(records, "defect")).toStrictEqual([]);
  const failureRecords = filterOperationCompleted(records, "failure");
  expect(failureRecords).toHaveLength(SINGLE_CALL_COUNT);
  expect(failureRecords[FIRST_RECORD_INDEX]).toMatchObject({
    code: "BACKEND_SCHEMA",
    operation: "products.getMessage",
    outcome: "failure",
  });
});

test.each([
  {
    expectedCode: "NOT_FOUND",
    expectedStatus: HTTP_NOT_FOUND_STATUS_CODE,
    label: "GET unknown procedure",
    method: "GET" as const,
    url: TRPC_UNKNOWN_PROCEDURE_URL,
  },
  {
    expectedCode: "METHOD_NOT_SUPPORTED",
    expectedStatus: METHOD_NOT_ALLOWED_STATUS_CODE,
    label: "POST to query procedure",
    method: "POST" as const,
    url: TRPC_HEALTH_URL,
  },
])(
  "HTTP ordinary client error ($label) strips stack in development and logs zero UNEXPECTED_DEFECT records",
  async ({ expectedCode, expectedStatus, method, url }) => {
    stubEnvironment(DEVELOPMENT_RAW_ENV);
    const stdoutLines = captureStdout();
    const request = new Request(
      url,
      method === "POST"
        ? {
            body: EMPTY_JSON_BODY,
            headers: JSON_POST_HEADERS,
            method,
          }
        : { method },
    );

    const response = await harness.fetchWithRouter(
      request,
      createTrpcApiTestRouter,
    );
    await flushMicrotasks();

    expect(response.status).toBe(expectedStatus);
    const bodyText = await response.text();
    expect(bodyText).not.toContain("stack");
    const errorPayload = decodeTrpcErrorPayload(bodyText);
    expect(errorPayload.data["code"]).toBe(expectedCode);
    expect("stack" in errorPayload.data).toBe(false);

    const records = parseDiagnosticLines(stdoutLines);
    expect(filterOperationCompleted(records, "defect")).toStrictEqual([]);
    expect(filterRequestCompleted(records)[FIRST_RECORD_INDEX]).toMatchObject({
      outcome: "ok",
      status: expectedStatus,
    });
  },
);

test.each([
  {
    expectedCancelledCount: SINGLE_CALL_COUNT,
    label: "single call",
    url: TRPC_HEALTH_URL,
  },
  {
    expectedCancelledCount: BATCH_CALL_COUNT,
    label: "batch of two calls",
    url: TRPC_BATCH_HEALTH_URL,
  },
])(
  "HTTP cancelled $label through the tRPC route aborts backend health check and logs REQUEST_CANCELLED with zero defects",
  async ({ expectedCancelledCount, url }) => {
    stubEnvironment(TEST_RAW_ENV);
    const stdoutLines = captureStdout();
    let startedCount = 0;
    const allStarted = Promise.withResolvers<null>();
    server.use(
      mswHttp.get(HEALTH_ENDPOINT_URL, async ({ request }) => {
        const aborted = Promise.withResolvers<null>();
        request.signal.addEventListener(
          "abort",
          () => {
            aborted.resolve(null);
          },
          { once: true },
        );
        startedCount += 1;
        if (startedCount === expectedCancelledCount) {
          allStarted.resolve(null);
        }
        await aborted.promise;
        return HttpResponse.json(REACHABLE_HEALTH_BODY);
      }),
    );

    const controller = new AbortController();
    const responsePromise = harness.fetchWithRouter(
      new Request(url, { signal: controller.signal }),
      createTrpcApiTestRouter,
    );
    await allStarted.promise;
    controller.abort(new DOMException("Client disconnected", "AbortError"));
    await responsePromise;
    await flushMicrotasks();

    const records = parseDiagnosticLines(stdoutLines);
    expect(filterOperationCompleted(records, "defect")).toStrictEqual([]);
    const cancelledRecords = filterOperationCompleted(records, "cancelled");
    expect(cancelledRecords).toHaveLength(expectedCancelledCount);
    expect(cancelledRecords[FIRST_RECORD_INDEX]).toMatchObject({
      code: "REQUEST_CANCELLED",
      operation: "products.getMessage",
      outcome: "cancelled",
    });
  },
);

test.each([
  { label: "single call", url: TRPC_HEALTH_URL },
  { label: "batch of two calls", url: TRPC_BATCH_HEALTH_URL },
])(
  "HTTP visitor disconnect during the tRPC route context ($label) logs zero UNEXPECTED_DEFECT records",
  async ({ url }) => {
    const stdoutLines = captureStdout();
    const trpcHandlers = TrpcRoute.options.server?.handlers;
    expect.assert(
      typeof trpcHandlers === "object" &&
        typeof trpcHandlers.GET === "function",
    );
    const controller = new AbortController();
    const disconnectError = new DOMException(
      "Visitor disconnected",
      "AbortError",
    );
    let signalReadCount = 0;
    const request = new Request(url, { signal: controller.signal });
    Object.defineProperty(request, "signal", {
      configurable: true,
      get() {
        signalReadCount += 1;
        if (signalReadCount === SIGNAL_ABORT_READ_INDEX) {
          controller.abort(disconnectError);
          throw disconnectError;
        }
        return controller.signal;
      },
    });

    await runInStartEntry(request, async (incomingRequest) => {
      const opened = openRequest(incomingRequest, TEST_RAW_ENV);
      expect.assert(!(opened instanceof Response));
      expect.assert(typeof trpcHandlers.GET === "function");
      const result = await trpcHandlers.GET({
        context: { runtime: opened.runtime },
        next: vi.fn(),
        params: { _splat: "products.getMessage" },
        pathname: "/api/trpc/$",
        request: incomingRequest,
      });
      expect.assert(result instanceof Response);
      opened.finish(CLIENT_CLOSED_REQUEST_STATUS_CODE);
      return result;
    });
    await flushMicrotasks();

    const records = parseDiagnosticLines(stdoutLines);
    expect(filterOperationCompleted(records, "defect")).toStrictEqual([]);
    expect(filterRequestCompleted(records)[FIRST_RECORD_INDEX]).toMatchObject({
      outcome: "cancelled",
      status: CLIENT_CLOSED_REQUEST_STATUS_CODE,
    });
  },
);

test.each([
  {
    expectedCalls: SINGLE_CALL_COUNT,
    label: "single call",
    url: `${BASE_ORIGIN}/api/trpc/pendingOutsideRuntime`,
  },
  {
    expectedCalls: BATCH_CALL_COUNT,
    label: "batch of two calls",
    url: `${BASE_ORIGIN}/api/trpc/pendingOutsideRuntime,pendingOutsideRuntime?batch=1`,
  },
])(
  "HTTP visitor disconnect during a procedure outside runtime.run ($label) logs zero UNEXPECTED_DEFECT records",
  async ({ expectedCalls, url }) => {
    const stdoutLines = captureStdout();
    let enteredCount = 0;
    const allEntered = Promise.withResolvers<null>();
    const outsideRuntimeRouter = createTRPCRouter({
      pendingOutsideRuntime: publicProcedure.query(async ({ ctx }) => {
        const pending = Promise.withResolvers<string>();
        ctx.signal.addEventListener(
          "abort",
          () => {
            pending.reject(
              new DOMException("Visitor disconnected", "AbortError"),
            );
          },
          { once: true },
        );
        enteredCount += 1;
        if (enteredCount === expectedCalls) {
          allEntered.resolve(null);
        }
        return pending.promise;
      }),
    });

    const controller = new AbortController();
    const request = new Request(url, { signal: controller.signal });
    const pendingEntry = runInStartEntry(request, async (incomingRequest) => {
      const opened = openRequest(incomingRequest, TEST_RAW_ENV);
      expect.assert(!(opened instanceof Response));
      const result = await fetchRequestHandler({
        createContext: () =>
          createTRPCRequestContext(incomingRequest, opened.runtime),
        endpoint: TRPC_ENDPOINT,
        onError({ error }) {
          if (
            error.code === "INTERNAL_SERVER_ERROR" &&
            !incomingRequest.signal.aborted
          ) {
            opened.runtime.report("trpc", error.cause ?? error);
          }
        },
        req: incomingRequest,
        router: outsideRuntimeRouter,
      });
      opened.finish(
        incomingRequest.signal.aborted
          ? CLIENT_CLOSED_REQUEST_STATUS_CODE
          : result.status,
      );
      return result;
    });

    await allEntered.promise;
    controller.abort(new DOMException("Visitor disconnected", "AbortError"));
    await pendingEntry;
    await flushMicrotasks();

    const records = parseDiagnosticLines(stdoutLines);
    expect(filterOperationCompleted(records, "defect")).toStrictEqual([]);
    expect(filterRequestCompleted(records)[FIRST_RECORD_INDEX]).toMatchObject({
      outcome: "cancelled",
      status: CLIENT_CLOSED_REQUEST_STATUS_CODE,
    });
  },
);
