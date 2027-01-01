import { TRPCError } from "@trpc/server";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import type { HttpResponseResolver } from "msw";
import { http as mswHttp, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";

import {
  BACKEND_HEALTH_CHECK_FAILURE_MESSAGE,
  productsRouter,
} from "#/domains/products/products-router.mod.server";
import {
  B3_SENTINEL,
  COOKIE_SENTINEL,
  DISTINCT_ID_SENTINEL,
  EXPECTED_ABSENT_HEADERS,
  filterOperationCompleted,
  FIRST_RECORD_INDEX,
  HEALTH_ENDPOINT_URL,
  INCOMING_SENSITIVE_HEADERS,
  INVALID_JSON_SENTINEL,
  REACHABLE_HEALTH_BODY,
  readForbiddenHeaders,
  RETRIED_CALL_COUNT,
  runWithRequestRuntime,
  SERVICE_UNAVAILABLE_RESPONSE_INIT,
  SINGLE_CALL_COUNT,
  TRACEPARENT_SENTINEL,
  UNEXPECTED_STATUS_SENTINEL,
} from "#/domains/products/products-router-test-helpers.mod.server";
import { OK_STATUS_CODE } from "#/shared/constants/http/status-codes/status-codes.mod";
import {
  captureStdout,
  parseDiagnosticLines,
  REQUEST_URL,
  SAFE_ERROR_MESSAGE,
  SERVICE_UNAVAILABLE_STATUS_CODE,
  SESSION_A,
} from "#/shared/libs/effect/request-runtime-test-helpers.mod.server";
import {
  createCallerFactory,
  createTRPCRequestContext,
  createTRPCRouter,
  publicProcedure,
} from "#/shared/libs/trpc/utils/initializer/initializer.mod.server";

const TRANSPORT_FAILURE_SENTINEL = "SENTINEL_BACKEND_TRANSPORT_FAILURE";
const PROCEDURE_DEFECT_SENTINEL = "SENTINEL_PROCEDURE_RUNTIME_DEFECT";
const ABORT_REASON_MESSAGE = "Caller stopped the health check";
const ABORT_ERROR_NAME = "AbortError";
const JSON_CONTENT_TYPE_HEADERS = {
  "Content-Type": "application/json",
} as const;
const PROCEDURE_DEFECT_FRAME_PATTERN =
  /^throwProcedureRuntimeDefect src\/domains\/products\/products-router\.mod\.server\.test\.ts:\d+:\d+$/v;

const createProductsCaller = createCallerFactory(productsRouter);
const server = setupServer();

beforeAll(() => {
  server.listen({ onUnhandledFrame: "error" });
});

afterEach(() => {
  vi.unstubAllGlobals();
  server.resetHandlers();
});

afterAll(() => {
  server.close();
});

function throwProcedureRuntimeDefect(): never {
  throw new RangeError(PROCEDURE_DEFECT_SENTINEL);
}

test("getMessage returns reachable health, correlates valid PostHog session, ignores distinct ID, and forwards zero incoming PostHog, cookie or trace headers", async () => {
  const stdoutLines = captureStdout();
  const capturedBackendHeaders: Array<Array<string | null>> = [];
  const backendHandler = vi.fn<HttpResponseResolver>(({ request }) => {
    capturedBackendHeaders.push(readForbiddenHeaders(request));
    return HttpResponse.json(REACHABLE_HEALTH_BODY);
  });
  server.use(mswHttp.get(HEALTH_ENDPOINT_URL, backendHandler));

  const incomingRequest = new Request(REQUEST_URL, {
    headers: INCOMING_SENSITIVE_HEADERS,
  });
  const { outcome, requestIdHeader } = await runWithRequestRuntime(
    incomingRequest,
    async (runtime, request) =>
      createProductsCaller(createTRPCRequestContext(request, runtime), {
        signal: request.signal,
      }).getMessage(),
  );

  expect.assert(outcome.status === "fulfilled");
  expect(outcome.value).toStrictEqual(REACHABLE_HEALTH_BODY);
  expect(backendHandler).toHaveBeenCalledTimes(SINGLE_CALL_COUNT);
  expect(capturedBackendHeaders).toStrictEqual([EXPECTED_ABSENT_HEADERS]);

  const rawStdout = stdoutLines.join("\n");
  expect(rawStdout).not.toContain(DISTINCT_ID_SENTINEL);
  expect(rawStdout).not.toContain(COOKIE_SENTINEL);
  expect(rawStdout).not.toContain(TRACEPARENT_SENTINEL);
  expect(rawStdout).not.toContain(B3_SENTINEL);

  const records = parseDiagnosticLines(stdoutLines);
  const completedOperations = filterOperationCompleted(records);
  expect(completedOperations).toHaveLength(SINGLE_CALL_COUNT);
  expect(completedOperations[FIRST_RECORD_INDEX]).toMatchObject({
    operation: "products.getMessage",
    outcome: "ok",
    request_id: requestIdHeader,
    sessionId: SESSION_A,
  });
});

test("getMessage strips extra fields from a reachable backend health reply", async () => {
  captureStdout();
  server.use(
    mswHttp.get(HEALTH_ENDPOINT_URL, () =>
      HttpResponse.json({
        extraSecretField: "SENTINEL_EXTRA_HEALTH_FIELD",
        status: "reachable",
      }),
    ),
  );

  const { outcome } = await runWithRequestRuntime(
    new Request(REQUEST_URL),
    async (runtime, request) =>
      createProductsCaller(createTRPCRequestContext(request, runtime), {
        signal: request.signal,
      }).getMessage(),
  );

  expect.assert(outcome.status === "fulfilled");
  expect(outcome.value).toStrictEqual(REACHABLE_HEALTH_BODY);
  expect(Object.keys(outcome.value)).toStrictEqual(["status"]);
});

test("getMessage maps an injected transport rejection to BAD_GATEWAY, preserves exact cause, emits one BACKEND_TRANSPORT failure, and omits exception text and headers from diagnostics", async () => {
  const stdoutLines = captureStdout();
  const injectedFailure = new Error(TRANSPORT_FAILURE_SENTINEL);
  const fetchMock = vi.fn<typeof fetch>().mockRejectedValue(injectedFailure);
  vi.stubGlobal("fetch", fetchMock);

  const incomingRequest = new Request(REQUEST_URL, {
    headers: INCOMING_SENSITIVE_HEADERS,
  });
  const { outcome, requestIdHeader } = await runWithRequestRuntime(
    incomingRequest,
    async (runtime, request) =>
      createProductsCaller(createTRPCRequestContext(request, runtime), {
        signal: request.signal,
      }).getMessage(),
  );

  expect.assert(outcome.status === "rejected");
  const failure: unknown = outcome.reason;
  expect.assert(failure instanceof TRPCError);
  expect(failure.code).toBe("BAD_GATEWAY");
  expect(failure.message).toBe(BACKEND_HEALTH_CHECK_FAILURE_MESSAGE);
  expect(failure.cause).toBe(injectedFailure);

  const rawStdout = stdoutLines.join("\n");
  expect(rawStdout).not.toContain(TRANSPORT_FAILURE_SENTINEL);
  expect(rawStdout).not.toContain(DISTINCT_ID_SENTINEL);
  expect(rawStdout).not.toContain(COOKIE_SENTINEL);
  expect(rawStdout).not.toContain(TRACEPARENT_SENTINEL);

  const records = parseDiagnosticLines(stdoutLines);
  expect(filterOperationCompleted(records, "defect")).toStrictEqual([]);
  const failureRecords = filterOperationCompleted(records, "failure");
  expect(failureRecords).toHaveLength(SINGLE_CALL_COUNT);
  expect(failureRecords[FIRST_RECORD_INDEX]).toMatchObject({
    code: "BACKEND_TRANSPORT",
    operation: "products.getMessage",
    outcome: "failure",
    request_id: requestIdHeader,
    sessionId: SESSION_A,
  });
});

test.each([
  ["missing status field", {}],
  ["non-reachable status value", { status: UNEXPECTED_STATUS_SENTINEL }],
  ["non-string status value", { status: OK_STATUS_CODE }],
] as const)(
  "getMessage maps a 2xx response with %s to BAD_GATEWAY, preserves SchemaError cause, emits one BACKEND_SCHEMA failure, and omits schema values from diagnostics",
  async (_label, invalidBody) => {
    const stdoutLines = captureStdout();
    server.use(
      mswHttp.get(HEALTH_ENDPOINT_URL, () => HttpResponse.json(invalidBody)),
    );

    const { outcome, requestIdHeader } = await runWithRequestRuntime(
      new Request(REQUEST_URL),
      async (runtime, request) =>
        createProductsCaller(createTRPCRequestContext(request, runtime), {
          signal: request.signal,
        }).getMessage(),
    );

    expect.assert(outcome.status === "rejected");
    const failure: unknown = outcome.reason;
    expect.assert(failure instanceof TRPCError);
    expect(failure.code).toBe("BAD_GATEWAY");
    expect(failure.message).toBe(BACKEND_HEALTH_CHECK_FAILURE_MESSAGE);
    expect.assert(failure.cause instanceof Schema.SchemaError);

    const rawStdout = stdoutLines.join("\n");
    expect(rawStdout).not.toContain(UNEXPECTED_STATUS_SENTINEL);

    const records = parseDiagnosticLines(stdoutLines);
    expect(filterOperationCompleted(records, "defect")).toStrictEqual([]);
    const failureRecords = filterOperationCompleted(records, "failure");
    expect(failureRecords).toHaveLength(SINGLE_CALL_COUNT);
    expect(failureRecords[FIRST_RECORD_INDEX]).toMatchObject({
      code: "BACKEND_SCHEMA",
      operation: "products.getMessage",
      outcome: "failure",
      request_id: requestIdHeader,
    });
  },
);

test("getMessage maps an invalid JSON 2xx health response to BAD_GATEWAY, emits one BACKEND_BODY failure, and omits raw body text from diagnostics", async () => {
  const stdoutLines = captureStdout();
  server.use(
    mswHttp.get(
      HEALTH_ENDPOINT_URL,
      () =>
        new HttpResponse(INVALID_JSON_SENTINEL, {
          headers: JSON_CONTENT_TYPE_HEADERS,
          status: OK_STATUS_CODE,
        }),
    ),
  );

  const { outcome, requestIdHeader } = await runWithRequestRuntime(
    new Request(REQUEST_URL),
    async (runtime, request) =>
      createProductsCaller(createTRPCRequestContext(request, runtime), {
        signal: request.signal,
      }).getMessage(),
  );

  expect.assert(outcome.status === "rejected");
  const failure: unknown = outcome.reason;
  expect.assert(failure instanceof TRPCError);
  expect(failure.code).toBe("BAD_GATEWAY");
  expect(failure.message).toBe(BACKEND_HEALTH_CHECK_FAILURE_MESSAGE);

  expect(stdoutLines.join("\n")).not.toContain(INVALID_JSON_SENTINEL);
  const records = parseDiagnosticLines(stdoutLines);
  expect(filterOperationCompleted(records, "defect")).toStrictEqual([]);
  const failureRecords = filterOperationCompleted(records, "failure");
  expect(failureRecords).toHaveLength(SINGLE_CALL_COUNT);
  expect(failureRecords[FIRST_RECORD_INDEX]).toMatchObject({
    cause_kind: "invalid_json",
    code: "BACKEND_BODY",
    operation: "products.getMessage",
    outcome: "failure",
    request_id: requestIdHeader,
  });
});

test("getMessage retries a transient 503 health response once and returns reachable on retry success", async () => {
  const stdoutLines = captureStdout();
  const backendHandler = vi
    .fn<HttpResponseResolver>()
    .mockImplementationOnce(
      () => new HttpResponse(null, SERVICE_UNAVAILABLE_RESPONSE_INIT),
    )
    .mockImplementationOnce(() => HttpResponse.json(REACHABLE_HEALTH_BODY));
  server.use(mswHttp.get(HEALTH_ENDPOINT_URL, backendHandler));

  const { outcome, requestIdHeader } = await runWithRequestRuntime(
    new Request(REQUEST_URL),
    async (runtime, request) =>
      createProductsCaller(createTRPCRequestContext(request, runtime), {
        signal: request.signal,
      }).getMessage(),
  );

  expect.assert(outcome.status === "fulfilled");
  expect(outcome.value).toStrictEqual(REACHABLE_HEALTH_BODY);
  expect(backendHandler).toHaveBeenCalledTimes(RETRIED_CALL_COUNT);

  const records = parseDiagnosticLines(stdoutLines);
  expect(
    records.filter((record) => record["event"] === "retry.scheduled"),
  ).toHaveLength(SINGLE_CALL_COUNT);
  const completedOperations = filterOperationCompleted(records);
  expect(completedOperations).toHaveLength(SINGLE_CALL_COUNT);
  expect(completedOperations[FIRST_RECORD_INDEX]).toMatchObject({
    operation: "products.getMessage",
    outcome: "ok",
    request_id: requestIdHeader,
  });
});

test("getMessage maps a backend outage that persists after retry to BAD_GATEWAY with one BACKEND_STATUS failure and no UNEXPECTED_DEFECT", async () => {
  const stdoutLines = captureStdout();
  const backendHandler = vi.fn<HttpResponseResolver>(
    () => new HttpResponse(null, SERVICE_UNAVAILABLE_RESPONSE_INIT),
  );
  server.use(mswHttp.get(HEALTH_ENDPOINT_URL, backendHandler));

  const { outcome, requestIdHeader } = await runWithRequestRuntime(
    new Request(REQUEST_URL),
    async (runtime, request) =>
      createProductsCaller(createTRPCRequestContext(request, runtime), {
        signal: request.signal,
      }).getMessage(),
  );

  expect.assert(outcome.status === "rejected");
  const failure: unknown = outcome.reason;
  expect.assert(failure instanceof TRPCError);
  expect(failure.code).toBe("BAD_GATEWAY");
  expect(failure.message).toBe(BACKEND_HEALTH_CHECK_FAILURE_MESSAGE);
  expect(backendHandler).toHaveBeenCalledTimes(RETRIED_CALL_COUNT);

  const records = parseDiagnosticLines(stdoutLines);
  expect(filterOperationCompleted(records, "defect")).toStrictEqual([]);
  const failureRecords = filterOperationCompleted(records, "failure");
  expect(failureRecords).toHaveLength(SINGLE_CALL_COUNT);
  expect(failureRecords[FIRST_RECORD_INDEX]).toMatchObject({
    code: "BACKEND_STATUS",
    dependency_status: SERVICE_UNAVAILABLE_STATUS_CODE,
    operation: "products.getMessage",
    outcome: "failure",
    request_id: requestIdHeader,
  });
});

test("getMessage cancels the backend request when the procedure signal aborts independently of request.signal, preserves abort reason on BAD_GATEWAY, and logs REQUEST_CANCELLED with no defect", async () => {
  const stdoutLines = captureStdout();
  const requestStarted = Promise.withResolvers<null>();
  const backendAborted = Promise.withResolvers<null>();
  server.use(
    mswHttp.get(HEALTH_ENDPOINT_URL, async ({ request }) => {
      request.signal.addEventListener(
        "abort",
        () => {
          backendAborted.resolve(null);
        },
        { once: true },
      );
      requestStarted.resolve(null);
      await backendAborted.promise;
      return HttpResponse.json(REACHABLE_HEALTH_BODY);
    }),
  );

  const procedureController = new AbortController();
  const cancellation = new DOMException(ABORT_REASON_MESSAGE, ABORT_ERROR_NAME);

  const { outcome, requestIdHeader } = await runWithRequestRuntime(
    new Request(REQUEST_URL),
    async (runtime, request) => {
      const pending = createProductsCaller(
        createTRPCRequestContext(request, runtime),
        { signal: procedureController.signal },
      ).getMessage();
      await requestStarted.promise;
      procedureController.abort(cancellation);
      return pending;
    },
  );

  expect.assert(outcome.status === "rejected");
  const failure: unknown = outcome.reason;
  expect.assert(failure instanceof TRPCError);
  expect(failure.code).toBe("BAD_GATEWAY");
  expect(failure.message).toBe(BACKEND_HEALTH_CHECK_FAILURE_MESSAGE);
  expect(failure.cause).toBe(cancellation);

  const records = parseDiagnosticLines(stdoutLines);
  expect(filterOperationCompleted(records, "defect")).toStrictEqual([]);
  const cancelledRecords = filterOperationCompleted(records, "cancelled");
  expect(cancelledRecords).toHaveLength(SINGLE_CALL_COUNT);
  expect(cancelledRecords[FIRST_RECORD_INDEX]).toMatchObject({
    code: "REQUEST_CANCELLED",
    operation: "products.getMessage",
    outcome: "cancelled",
    request_id: requestIdHeader,
  });
});

test("an unexpected defect inside runtime.run rejects as INTERNAL_SERVER_ERROR with generic message, never BAD_GATEWAY, and emits one UNEXPECTED_DEFECT with original source line", async () => {
  const stdoutLines = captureStdout();
  const defectRouter = createTRPCRouter({
    brokenHealth: publicProcedure.query(async ({ ctx, signal }) =>
      ctx.runtime.run(
        "products.getMessage",
        Effect.sync(throwProcedureRuntimeDefect),
        {
          signal,
          toRejection: (cause) =>
            new TRPCError({
              cause,
              code: "BAD_GATEWAY",
              message: BACKEND_HEALTH_CHECK_FAILURE_MESSAGE,
            }),
        },
      ),
    ),
  });
  const createDefectCaller = createCallerFactory(defectRouter);

  const { outcome, requestIdHeader } = await runWithRequestRuntime(
    new Request(REQUEST_URL),
    async (runtime, request) =>
      createDefectCaller(createTRPCRequestContext(request, runtime), {
        signal: request.signal,
      }).brokenHealth(),
  );

  expect.assert(outcome.status === "rejected");
  const failure: unknown = outcome.reason;
  expect.assert(failure instanceof TRPCError);
  expect(failure.code).toBe("INTERNAL_SERVER_ERROR");
  expect(failure.message).toBe(SAFE_ERROR_MESSAGE);
  expect(failure.message).not.toContain(PROCEDURE_DEFECT_SENTINEL);

  expect(stdoutLines.join("\n")).not.toContain(PROCEDURE_DEFECT_SENTINEL);
  const records = parseDiagnosticLines(stdoutLines);
  const defectRecords = filterOperationCompleted(records, "defect");
  expect(defectRecords).toHaveLength(SINGLE_CALL_COUNT);
  expect(defectRecords[FIRST_RECORD_INDEX]).toMatchObject({
    code: "UNEXPECTED_DEFECT",
    error_class: "RangeError",
    operation: "products.getMessage",
    outcome: "defect",
    request_id: requestIdHeader,
  });
  expect(String(defectRecords[FIRST_RECORD_INDEX]?.["frame_0"])).toMatch(
    PROCEDURE_DEFECT_FRAME_PATTERN,
  );
});
