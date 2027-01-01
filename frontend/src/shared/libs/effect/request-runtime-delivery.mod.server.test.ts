import { getResponseHeader } from "@tanstack/react-start/server";
import * as Effect from "effect/Effect";
import { http as mswHttp, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";

import {
  INTERNAL_SERVER_ERROR_STATUS_CODE,
  NO_CONTENT_STATUS_CODE,
  OK_STATUS_CODE,
} from "#/shared/constants/http/status-codes/status-codes.mod";
import type { RequestRuntime } from "#/shared/libs/effect/request-runtime.mod.server";
import { openRequest } from "#/shared/libs/effect/request-runtime.mod.server";
import {
  attachWaitUntil,
  captureStdout,
  createWaitUntilRecorder,
  decodeExportedLogRecords,
  flushMicrotasks,
  OK_RESPONSE_INIT,
  parseDiagnosticLines,
  POSTHOG_LOGS_URL,
  PRODUCTION_RAW_ENV,
  REQUEST_ID_HEADER,
  REQUEST_ID_HEX_PATTERN,
  REQUEST_URL,
  runInStartEntry,
  SESSION_A,
  SESSION_ID_HEADER,
} from "#/shared/libs/effect/request-runtime-test-helpers.mod.server";

const EXPECTED_CONCURRENT_SPANS = 2;
const EXPECTED_LATE_EXPORT_BATCHES = 2;
const EXPECTED_LATE_WAIT_UNTIL_CALLS = 2;

const server = setupServer();

beforeAll(() => {
  server.listen({ onUnhandledFrame: "error" });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  server.resetHandlers();
});

afterAll(() => {
  server.close();
});

function createSlowProgram(gate: Promise<null>) {
  return Effect.promise(async () => {
    await gate;
    return "slow-ok";
  });
}

test("openRequest sets X-Request-ID header before finish is called", async () => {
  const stdoutLines = captureStdout();
  const headersBeforeFinish: Array<string | undefined> = [];

  await runInStartEntry(new Request(REQUEST_URL), (incomingRequest) => {
    const opened = openRequest(incomingRequest, PRODUCTION_RAW_ENV);
    expect.assert(!(opened instanceof Response));
    headersBeforeFinish.push(getResponseHeader(REQUEST_ID_HEADER));
    return new Response("no-finish-yet", OK_RESPONSE_INIT);
  });

  const [headerBeforeFinish] = headersBeforeFinish;
  expect.assert(headerBeforeFinish != null);
  expect(headerBeforeFinish).toMatch(REQUEST_ID_HEX_PATTERN);
  const records = parseDiagnosticLines(stdoutLines);
  expect(records[0]?.["request_id"]).toBe(headerBeforeFinish);
});

test("openRequest correlates concurrent spans under root span", async () => {
  const stdoutLines = captureStdout();
  server.use(
    mswHttp.post(
      POSTHOG_LOGS_URL,
      () => new HttpResponse(null, { status: NO_CONTENT_STATUS_CODE }),
    ),
  );

  const recorder = createWaitUntilRecorder();
  const request = attachWaitUntil(
    new Request(REQUEST_URL, { headers: { [SESSION_ID_HEADER]: SESSION_A } }),
    recorder.waitUntil,
  );

  const { requestIdHeader, response } = await runInStartEntry(
    request,
    async (incomingRequest) => {
      const opened = openRequest(incomingRequest, PRODUCTION_RAW_ENV);
      expect.assert(!(opened instanceof Response));
      const [first, second] = await Promise.all([
        opened.runtime.run("landing.data", Effect.succeed("landing")),
        opened.runtime.run("analytics.config", Effect.succeed("analytics")),
      ]);
      opened.finish(OK_STATUS_CODE);
      return new Response(`${first}:${second}`, OK_RESPONSE_INIT);
    },
  );

  await recorder.settle();
  expect(response.status).toBe(OK_STATUS_CODE);
  expect(await response.text()).toBe("landing:analytics");
  expect.assert(requestIdHeader != null);

  const records = parseDiagnosticLines(stdoutLines);
  const rootStart = records[0];
  expect.assert(rootStart != null);
  const rootSpanId = rootStart["span_id"];
  expect.assert(typeof rootSpanId === "string");
  expect(
    records.every((record) => record["request_id"] === requestIdHeader),
  ).toBe(true);
  const completedOps = records.filter(
    (record) => record["event"] === "operation.completed",
  );
  expect(completedOps).toHaveLength(EXPECTED_CONCURRENT_SPANS);
  expect(
    completedOps.every((record) => record["parent_span_id"] === rootSpanId),
  ).toBe(true);
});

test("response resolves before collector answers and background task delivers the matching batch", async () => {
  captureStdout();
  const collectorEntered = Promise.withResolvers<null>();
  const releaseCollector = Promise.withResolvers<null>();
  const exportedBatches: Uint8Array[] = [];

  server.use(
    mswHttp.post(POSTHOG_LOGS_URL, async ({ request }) => {
      exportedBatches.push(await request.bytes());
      collectorEntered.resolve(null);
      await releaseCollector.promise;
      return new HttpResponse(null, { status: NO_CONTENT_STATUS_CODE });
    }),
  );

  const recorder = createWaitUntilRecorder();
  const request = attachWaitUntil(new Request(REQUEST_URL), recorder.waitUntil);

  const { requestIdHeader, response } = await runInStartEntry(
    request,
    async (incomingRequest) => {
      const opened = openRequest(incomingRequest, PRODUCTION_RAW_ENV);
      expect.assert(!(opened instanceof Response));
      await opened.runtime.run("landing.data", Effect.succeed("landing"));
      opened.finish(OK_STATUS_CODE);
      return new Response("fast", OK_RESPONSE_INIT);
    },
  );
  const didCollectorAnswerBeforeResponse = exportedBatches.length > 0;

  expect(didCollectorAnswerBeforeResponse).toBe(false);
  expect(await response.text()).toBe("fast");
  expect.assert(requestIdHeader != null);
  expect(recorder.waitUntil).toHaveBeenCalledTimes(1);

  await collectorEntered.promise;
  releaseCollector.resolve(null);
  await recorder.settle();

  expect(exportedBatches).toHaveLength(1);
  const [batch] = exportedBatches;
  expect.assert(batch != null);
  const decoded = decodeExportedLogRecords(batch);
  expect(
    decoded.every((record) => record["request_id"] === requestIdHeader),
  ).toBe(true);
  expect(
    decoded.some(
      (record) =>
        record["event"] === "operation.completed" &&
        record["operation"] === "landing.data",
    ),
  ).toBe(true);
});

test("finish waits for pending slow operation before completing and draining", async () => {
  captureStdout();
  const exportedBatches: Uint8Array[] = [];
  server.use(
    mswHttp.post(POSTHOG_LOGS_URL, async ({ request }) => {
      exportedBatches.push(await request.bytes());
      return new HttpResponse(null, { status: NO_CONTENT_STATUS_CODE });
    }),
  );

  const slowGate = Promise.withResolvers<null>();
  const recorder = createWaitUntilRecorder();
  const request = attachWaitUntil(new Request(REQUEST_URL), recorder.waitUntil);
  const slowPromises: Array<Promise<string>> = [];

  const { response } = await runInStartEntry(request, (incomingRequest) => {
    const opened = openRequest(incomingRequest, PRODUCTION_RAW_ENV);
    expect.assert(!(opened instanceof Response));
    slowPromises.push(
      opened.runtime.run(
        "products.getMessage",
        createSlowProgram(slowGate.promise),
      ),
    );
    opened.finish(OK_STATUS_CODE);
    return new Response("immediate", OK_RESPONSE_INIT);
  });

  expect(await response.text()).toBe("immediate");
  await flushMicrotasks();
  expect(exportedBatches).toHaveLength(0);

  slowGate.resolve(null);
  const [slowPromise] = slowPromises;
  expect.assert(slowPromise != null);
  expect(await slowPromise).toBe("slow-ok");
  await recorder.settle();

  expect(exportedBatches).toHaveLength(1);
  const [batch] = exportedBatches;
  expect.assert(batch != null);
  const decoded = decodeExportedLogRecords(batch);
  expect(
    decoded.filter(
      (record) =>
        record["event"] === "operation.completed" &&
        record["operation"] === "products.getMessage",
    ),
  ).toHaveLength(1);
  expect(
    decoded.filter((record) => record["event"] === "request.completed"),
  ).toHaveLength(1);
});

test("duplicate finish calls emit only one root completion and export batch", async () => {
  const stdoutLines = captureStdout();
  const postSpy = vi.fn(
    () => new HttpResponse(null, { status: NO_CONTENT_STATUS_CODE }),
  );
  server.use(mswHttp.post(POSTHOG_LOGS_URL, postSpy));

  const recorder = createWaitUntilRecorder();
  const request = attachWaitUntil(new Request(REQUEST_URL), recorder.waitUntil);

  await runInStartEntry(request, (incomingRequest) => {
    const opened = openRequest(incomingRequest, PRODUCTION_RAW_ENV);
    expect.assert(!(opened instanceof Response));
    opened.finish(OK_STATUS_CODE);
    opened.finish(INTERNAL_SERVER_ERROR_STATUS_CODE);
    return new Response("once", OK_RESPONSE_INIT);
  });

  await recorder.settle();
  expect(recorder.waitUntil).toHaveBeenCalledTimes(1);
  expect(postSpy).toHaveBeenCalledTimes(1);
  const rootCompletions = parseDiagnosticLines(stdoutLines).filter(
    (record) => record["event"] === "request.completed",
  );
  expect(rootCompletions).toHaveLength(1);
  expect(rootCompletions[0]).toMatchObject({ status: OK_STATUS_CODE });
});

test("late operation after initial drain triggers one further export without duplicating root completion", async () => {
  const stdoutLines = captureStdout();
  const exportedBatches: Uint8Array[] = [];
  server.use(
    mswHttp.post(POSTHOG_LOGS_URL, async ({ request }) => {
      exportedBatches.push(await request.bytes());
      return new HttpResponse(null, { status: NO_CONTENT_STATUS_CODE });
    }),
  );

  const recorder = createWaitUntilRecorder();
  const request = attachWaitUntil(new Request(REQUEST_URL), recorder.waitUntil);
  const runtimes: RequestRuntime[] = [];

  await runInStartEntry(request, async (incomingRequest) => {
    const opened = openRequest(incomingRequest, PRODUCTION_RAW_ENV);
    expect.assert(!(opened instanceof Response));
    runtimes.push(opened.runtime);
    await opened.runtime.run("products.getMessage", Effect.succeed("first"));
    opened.finish(OK_STATUS_CODE);
    return new Response("ok", OK_RESPONSE_INIT);
  });

  await recorder.settle();
  expect(exportedBatches).toHaveLength(1);

  const [runtime] = runtimes;
  expect.assert(runtime != null);
  expect(await runtime.run("site.origin", Effect.succeed("late-ok"))).toBe(
    "late-ok",
  );
  await recorder.settle();

  expect(recorder.waitUntil).toHaveBeenCalledTimes(
    EXPECTED_LATE_WAIT_UNTIL_CALLS,
  );
  expect(exportedBatches).toHaveLength(EXPECTED_LATE_EXPORT_BATCHES);
  const secondBatch = exportedBatches[1];
  expect.assert(secondBatch != null);
  const secondRecords = decodeExportedLogRecords(secondBatch);
  expect(
    secondRecords.filter(
      (record) =>
        record["event"] === "operation.completed" &&
        record["operation"] === "site.origin",
    ),
  ).toHaveLength(1);
  expect(
    secondRecords.some(
      (record) =>
        record["operation"] === "products.getMessage" ||
        record["event"] === "request.completed",
    ),
  ).toBe(false);
  expect(
    parseDiagnosticLines(stdoutLines).filter(
      (record) => record["event"] === "request.completed",
    ),
  ).toHaveLength(1);
});

test("aborting the visitor request signal does not cancel background export", async () => {
  const stdoutLines = captureStdout();
  const postSpy = vi.fn(
    () => new HttpResponse(null, { status: NO_CONTENT_STATUS_CODE }),
  );
  server.use(mswHttp.post(POSTHOG_LOGS_URL, postSpy));

  const controller = new AbortController();
  const recorder = createWaitUntilRecorder();
  const request = attachWaitUntil(
    new Request(REQUEST_URL, { signal: controller.signal }),
    recorder.waitUntil,
  );

  await runInStartEntry(request, (incomingRequest) => {
    const opened = openRequest(incomingRequest, PRODUCTION_RAW_ENV);
    expect.assert(!(opened instanceof Response));
    opened.finish(OK_STATUS_CODE);
    controller.abort(new Error("visitor disconnected"));
    return new Response("ok", OK_RESPONSE_INIT);
  });

  await recorder.settle();
  expect(postSpy).toHaveBeenCalledTimes(1);
  const warnings = parseDiagnosticLines(stdoutLines).filter(
    (record) => record["code"] === "TELEMETRY_EXPORT_FAILED",
  );
  expect(warnings).toHaveLength(0);
});
