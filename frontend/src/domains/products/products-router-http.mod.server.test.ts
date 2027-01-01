import { http as mswHttp, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";

import {
  B3_SENTINEL,
  COOKIE_SENTINEL,
  createTrpcApiTestRouter,
  decodeTrpcSuccessPayload,
  DISTINCT_ID_SENTINEL,
  EXPECTED_ABSENT_HEADERS,
  filterOperationCompleted,
  filterRequestCompleted,
  FIRST_RECORD_INDEX,
  HEALTH_ENDPOINT_URL,
  INCOMING_SENSITIVE_HEADERS,
  REACHABLE_HEALTH_BODY,
  readForbiddenHeaders,
  SINGLE_CALL_COUNT,
  TRACEPARENT_SENTINEL,
  TRPC_HEALTH_URL,
} from "#/domains/products/products-router-test-helpers.mod.server";
import {
  BASE_ORIGIN,
  createServerEntryHarness,
  stubEnvironment,
} from "#/server-test-helpers.mod.server";
import {
  captureStdout,
  flushMicrotasks,
  parseDiagnosticLines,
  REQUEST_ID_HEADER,
  REQUEST_ID_HEX_PATTERN,
  SESSION_A,
  TEST_RAW_ENV,
} from "#/shared/libs/effect/request-runtime-test-helpers.mod.server";

const TRPC_BATCH_HEALTH_URL = `${BASE_ORIGIN}/api/trpc/products.getMessage,products.getMessage?batch=1`;
const BATCH_CALL_COUNT = 2;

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
  });
});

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
