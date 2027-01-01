import {
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { getGlobalStartContext } from "@tanstack/react-start";
import * as Effect from "effect/Effect";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";

import {
  BASE_ORIGIN,
  CLIENT_CLOSED_REQUEST_STATUS_CODE,
  createServerEntryHarness,
  DocumentShell,
  stubEnvironment,
} from "#/server-test-helpers.mod.server";
import {
  FOUND_STATUS_CODE,
  INTERNAL_SERVER_ERROR_STATUS_CODE,
} from "#/shared/constants/http/status-codes/status-codes.mod";
import {
  captureStdout,
  flushMicrotasks,
  OK_RESPONSE_INIT,
  parseDiagnosticLines,
  REQUEST_ID_HEADER,
  REQUEST_ID_HEX_PATTERN,
  REQUEST_URL,
  runInStartEntry,
  SAFE_ERROR_MESSAGE,
  TEST_RAW_ENV,
} from "#/shared/libs/effect/request-runtime-test-helpers.mod.server";
import { appBindingsMiddleware } from "#/shared/middlewares/app-bindings/app-bindings.mod";

const NOT_FOUND_STATUS_CODE = 404;
const FIRST_RECORD_INDEX = 0;
const MULTILINE_SENTINEL_FIRST = "SENTINEL_MIDDLEWARE_ERROR_LINE_ONE";
const MULTILINE_SENTINEL_SECOND = "SENTINEL_MIDDLEWARE_ERROR_LINE_TWO";
const FORGED_FRAME_NAME = "forgedMiddleFrame";
const MULTILINE_SENTINEL_MESSAGE = `${MULTILINE_SENTINEL_FIRST}\n    at ${FORGED_FRAME_NAME} (src/forged.ts:1:1)\n${MULTILINE_SENTINEL_SECOND}`;
const LANDING_DEFECT_SENTINEL = "SENTINEL_LANDING_PROJECTION_DEFECT";
const CANCELLED_ABORT_REASON = "client disconnected mid-request";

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

function createMiddlewareError(): TypeError {
  return new TypeError(MULTILINE_SENTINEL_MESSAGE);
}

function throwLandingProjectionDefect(): never {
  throw new RangeError(LANDING_DEFECT_SENTINEL);
}

test.each(["rejected promise", "synchronous throw"] as const)(
  "app bindings report unexpected %s from next once, return generic 500, and finish once",
  async (failureMode) => {
    stubEnvironment(TEST_RAW_ENV);
    const stdoutLines = captureStdout();
    const handler = appBindingsMiddleware.options.server;
    expect.assert(handler != null);
    const next =
      failureMode === "synchronous throw"
        ? () => {
            throw createMiddlewareError();
          }
        : vi
            .fn<() => Promise<never>>()
            .mockRejectedValue(createMiddlewareError());

    const { requestIdHeader, response } = await runInStartEntry(
      new Request(REQUEST_URL),
      async (incomingRequest) => {
        const result = await handler({
          context: undefined,
          handlerType: "router",
          next,
          pathname: "/landing",
          request: incomingRequest,
        });
        return result instanceof Response ? result : result.response;
      },
    );

    await flushMicrotasks();
    expect(response.status).toBe(INTERNAL_SERVER_ERROR_STATUS_CODE);
    const bodyText = await response.text();
    expect(bodyText).toBe(SAFE_ERROR_MESSAGE);
    expect(bodyText).not.toContain(MULTILINE_SENTINEL_FIRST);
    expect.assert(requestIdHeader != null);
    expect(requestIdHeader).toMatch(REQUEST_ID_HEX_PATTERN);

    const rawStdout = stdoutLines.join("\n");
    expect(rawStdout).not.toContain(MULTILINE_SENTINEL_FIRST);
    expect(rawStdout).not.toContain(MULTILINE_SENTINEL_SECOND);
    expect(rawStdout).not.toContain(FORGED_FRAME_NAME);

    const records = parseDiagnosticLines(stdoutLines);
    const defectRecords = records.filter(
      (record) =>
        record["event"] === "operation.completed" &&
        record["outcome"] === "defect",
    );
    expect(defectRecords).toHaveLength(1);
    expect(defectRecords[FIRST_RECORD_INDEX]).toMatchObject({
      code: "UNEXPECTED_DEFECT",
      error_class: "TypeError",
      operation: "request",
      request_id: requestIdHeader,
    });
    expect(String(defectRecords[FIRST_RECORD_INDEX]?.["frame_0"])).toContain(
      "createMiddlewareError",
    );

    const completedRequests = records.filter(
      (record) => record["event"] === "request.completed",
    );
    expect(completedRequests).toHaveLength(1);
    expect(completedRequests[FIRST_RECORD_INDEX]).toMatchObject({
      outcome: "defect",
      request_id: requestIdHeader,
      status: INTERNAL_SERVER_ERROR_STATUS_CODE,
    });
  },
);

test("app bindings suppress duplicate defect reporting for errors already recorded by runtime.run", async () => {
  stubEnvironment(TEST_RAW_ENV);
  const stdoutLines = captureStdout();

  const response = await harness.fetchWithRouter(
    new Request(`${BASE_ORIGIN}/runtime-defect`),
    () => {
      const rootRoute = createRootRoute({ component: DocumentShell });
      const defectRoute = createRoute({
        getParentRoute: () => rootRoute,
        path: "/runtime-defect",
        server: {
          handlers: {
            async GET() {
              const startContext = getGlobalStartContext();
              expect.assert(startContext != null);
              await startContext.runtime.run(
                "landing.data",
                Effect.sync(throwLandingProjectionDefect),
              );
              return new Response("unreachable", OK_RESPONSE_INIT);
            },
          },
        },
      });
      return createRouter({ routeTree: rootRoute.addChildren([defectRoute]) });
    },
  );

  await flushMicrotasks();
  expect(response.status).toBe(INTERNAL_SERVER_ERROR_STATUS_CODE);
  expect(await response.text()).toBe(SAFE_ERROR_MESSAGE);
  const requestId = response.headers.get(REQUEST_ID_HEADER);
  expect.assert(requestId != null);
  expect(stdoutLines.join("\n")).not.toContain(LANDING_DEFECT_SENTINEL);

  const records = parseDiagnosticLines(stdoutLines);
  const defectRecords = records.filter(
    (record) =>
      record["event"] === "operation.completed" &&
      record["outcome"] === "defect",
  );
  expect(defectRecords).toHaveLength(1);
  expect(defectRecords[FIRST_RECORD_INDEX]).toMatchObject({
    error_class: "RangeError",
    operation: "landing.data",
    request_id: requestId,
  });

  const completedRequests = records.filter(
    (record) => record["event"] === "request.completed",
  );
  expect(completedRequests).toHaveLength(1);
  expect(completedRequests[FIRST_RECORD_INDEX]).toMatchObject({
    outcome: "defect",
    status: INTERNAL_SERVER_ERROR_STATUS_CODE,
  });
});

test.each([
  ["redirect", FOUND_STATUS_CODE],
  ["not found", NOT_FOUND_STATUS_CODE],
] as const)(
  "app bindings re-throw a %s Response unchanged without logging a defect and finish once",
  async (_label, statusCode) => {
    stubEnvironment(TEST_RAW_ENV);
    const stdoutLines = captureStdout();
    const thrownResponse = new Response(null, {
      headers: { location: "https://actalog.invalid/target" },
      status: statusCode,
    });
    const handler = appBindingsMiddleware.options.server;
    expect.assert(handler != null);
    const capturedReasons: unknown[] = [];

    await runInStartEntry(new Request(REQUEST_URL), async (incomingRequest) => {
      const next = vi
        .fn<() => Promise<never>>()
        .mockRejectedValue(thrownResponse);
      const [settled] = await Promise.allSettled([
        handler({
          context: undefined,
          handlerType: "router",
          next,
          pathname: "/landing",
          request: incomingRequest,
        }),
      ]);
      expect.assert(settled.status === "rejected");
      capturedReasons.push(settled.reason);
      return new Response("captured", OK_RESPONSE_INIT);
    });

    await flushMicrotasks();
    expect(capturedReasons).toStrictEqual([thrownResponse]);
    const records = parseDiagnosticLines(stdoutLines);
    expect(
      records.filter((record) => record["outcome"] === "defect"),
    ).toStrictEqual([]);
    const completedRequests = records.filter(
      (record) => record["event"] === "request.completed",
    );
    expect(completedRequests).toHaveLength(1);
    expect(completedRequests[FIRST_RECORD_INDEX]).toMatchObject({
      outcome: "ok",
      status: statusCode,
    });
  },
);

test("app bindings re-throw cancellation unchanged without logging a defect and finish once with 499", async () => {
  stubEnvironment(TEST_RAW_ENV);
  const stdoutLines = captureStdout();
  const controller = new AbortController();
  const abortError = new DOMException(CANCELLED_ABORT_REASON, "AbortError");
  const handler = appBindingsMiddleware.options.server;
  expect.assert(handler != null);
  const capturedReasons: unknown[] = [];

  await runInStartEntry(
    new Request(REQUEST_URL, { signal: controller.signal }),
    async (incomingRequest) => {
      const next = vi
        .fn<() => Promise<never>>()
        .mockImplementation(async () => {
          await Promise.resolve();
          controller.abort(abortError);
          throw abortError;
        });
      const [settled] = await Promise.allSettled([
        handler({
          context: undefined,
          handlerType: "router",
          next,
          pathname: "/landing",
          request: incomingRequest,
        }),
      ]);
      expect.assert(settled.status === "rejected");
      capturedReasons.push(settled.reason);
      return new Response("captured", OK_RESPONSE_INIT);
    },
  );

  await flushMicrotasks();
  expect(capturedReasons).toStrictEqual([abortError]);
  const records = parseDiagnosticLines(stdoutLines);
  expect(
    records.filter((record) => record["outcome"] === "defect"),
  ).toStrictEqual([]);
  const completedRequests = records.filter(
    (record) => record["event"] === "request.completed",
  );
  expect(completedRequests).toHaveLength(1);
  expect(completedRequests[FIRST_RECORD_INDEX]).toMatchObject({
    outcome: "cancelled",
    status: CLIENT_CLOSED_REQUEST_STATUS_CODE,
  });
});
