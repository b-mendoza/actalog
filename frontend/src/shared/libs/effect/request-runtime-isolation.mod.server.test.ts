import * as Effect from "effect/Effect";
import { http as mswHttp, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";

import { EnvironmentService } from "#/shared/config/env/environment.mod.server";
import {
  INTERNAL_SERVER_ERROR_STATUS_CODE,
  NO_CONTENT_STATUS_CODE,
  OK_STATUS_CODE,
} from "#/shared/constants/http/status-codes/status-codes.mod";
import { openRequest } from "#/shared/libs/effect/request-runtime.mod.server";
import {
  attachWaitUntil,
  captureStdout,
  createWaitUntilRecorder,
  decodeExportedLogRecords,
  flushMicrotasks,
  INTERNAL_ERROR_RESPONSE_INIT,
  OK_RESPONSE_INIT,
  parseDiagnosticLines,
  POSTHOG_LOGS_URL,
  PREVIEW_RAW_ENV,
  PRODUCTION_LOGS_OFF_RAW_ENV,
  PRODUCTION_RAW_ENV,
  REQUEST_URL,
  runInStartEntry,
  SAFE_ERROR_MESSAGE,
  SESSION_A,
  SESSION_B,
  SESSION_ID_HEADER,
  TEST_RAW_ENV,
} from "#/shared/libs/effect/request-runtime-test-helpers.mod.server";

const RAW_DEFECT_SENTINEL = "SENTINEL_RAW_DEFECT_MESSAGE_901";
const RAW_UNRELATED_SENTINEL = "SENTINEL_UNRELATED_REPORT_903";
const EFFECT_LOG_SECRET_SENTINEL = "SENTINEL_EFFECT_LOG_SECRET_999";
const EXPECTED_SEPARATE_REQUEST_DEFECTS = 2;
const EXPECTED_OVERLAPPING_EXPORT_BATCHES = 2;
const FAST_EXPORT_DEADLINE_MS = 100;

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

function createNamedLandingDefect(): TypeError {
  return new TypeError(RAW_DEFECT_SENTINEL);
}

function createDyingLandingProgram(defect: Error) {
  return Effect.gen(function* () {
    yield* Effect.void;
    return yield* Effect.sync((): string => {
      throw defect;
    });
  });
}

function createGatedStageProgram(waitGate: Promise<null>) {
  return Effect.gen(function* () {
    const environment = yield* EnvironmentService;
    yield* Effect.promise(async () => waitGate);
    return environment.VERCEL_ENV ?? "unknown";
  });
}

async function captureRejection(operation: Promise<unknown>): Promise<unknown> {
  try {
    await operation;
  } catch (error: unknown) {
    return error;
  }
  return undefined;
}

async function raceWithDeadline(
  promise: Promise<unknown>,
  timeoutMs: number,
): Promise<"settled" | "timed-out"> {
  const timer = Promise.withResolvers<"timed-out">();
  const handle = setTimeout(() => {
    timer.resolve("timed-out");
  }, timeoutMs);
  const waitForSettled = async (): Promise<"settled"> => {
    await promise;
    return "settled";
  };
  const outcome = await Promise.race([waitForSettled(), timer.promise]);
  clearTimeout(handle);
  return outcome;
}

test("defect in Effect.gen logs original test frame, emits one root defect summary, and hides raw text from response", async () => {
  const stdoutLines = captureStdout();
  const original = createNamedLandingDefect();
  let safeRejection: unknown = undefined;

  const { response } = await runInStartEntry(
    new Request(REQUEST_URL),
    async (incomingRequest) => {
      const opened = openRequest(incomingRequest, PRODUCTION_LOGS_OFF_RAW_ENV);
      expect.assert(!(opened instanceof Response));
      safeRejection = await captureRejection(
        opened.runtime.run("landing.data", createDyingLandingProgram(original)),
      );
      opened.finish(INTERNAL_SERVER_ERROR_STATUS_CODE);
      const body = safeRejection instanceof Error ? safeRejection.message : "";
      return new Response(body, INTERNAL_ERROR_RESPONSE_INIT);
    },
  );

  await flushMicrotasks();
  const responseBody = await response.text();
  expect(responseBody).toBe(SAFE_ERROR_MESSAGE);
  expect(responseBody).not.toContain(RAW_DEFECT_SENTINEL);
  expect(stdoutLines.join("\n")).not.toContain(RAW_DEFECT_SENTINEL);
  expect.assert(safeRejection instanceof Error);
  expect(safeRejection.message).toBe(SAFE_ERROR_MESSAGE);
  expect(safeRejection.cause).toBeUndefined();

  const records = parseDiagnosticLines(stdoutLines);
  const defects = records.filter(
    (record) => record["code"] === "UNEXPECTED_DEFECT",
  );
  expect(defects).toHaveLength(1);
  expect(defects[0]).toMatchObject({
    code: "UNEXPECTED_DEFECT",
    error_class: "TypeError",
    event: "operation.completed",
    operation: "landing.data",
    outcome: "defect",
  });
  const firstFrame = defects[0]?.["frame_0"];
  expect.assert(typeof firstFrame === "string");
  expect(firstFrame).toContain(
    "createNamedLandingDefect src/shared/libs/effect/request-runtime-isolation.mod.server.test.ts:",
  );
  expect(firstFrame).not.toContain("request-runtime.mod.server.ts");

  const rootCompleted = records.filter(
    (record) => record["event"] === "request.completed",
  );
  expect(rootCompleted).toHaveLength(1);
  expect(rootCompleted[0]).toMatchObject({
    operation: "request",
    outcome: "defect",
    status: INTERNAL_SERVER_ERROR_STATUS_CODE,
  });
  expect(rootCompleted[0]).not.toHaveProperty("code");
});

test("report suppresses replays of safe rejection, wrappers with safe cause, and original defect", async () => {
  const stdoutLines = captureStdout();
  const original = createNamedLandingDefect();
  let hasSeenOriginal = false;
  let hasSeenSafe = false;

  await runInStartEntry(new Request(REQUEST_URL), async (incomingRequest) => {
    const opened = openRequest(incomingRequest, PRODUCTION_LOGS_OFF_RAW_ENV);
    expect.assert(!(opened instanceof Response));
    const safeRejection = await captureRejection(
      opened.runtime.run("landing.data", createDyingLandingProgram(original)),
    );
    hasSeenOriginal = opened.runtime.hasReported(original);
    hasSeenSafe = opened.runtime.hasReported(safeRejection);
    opened.runtime.report("ssr.loader", safeRejection);
    opened.runtime.report("request", safeRejection);
    opened.runtime.report(
      "trpc",
      new Error("trpc wrapper", { cause: safeRejection }),
    );
    opened.runtime.report("request", original);
    opened.finish(INTERNAL_SERVER_ERROR_STATUS_CODE);
    return new Response(null, INTERNAL_ERROR_RESPONSE_INIT);
  });

  await flushMicrotasks();
  expect(hasSeenOriginal).toBe(true);
  expect(hasSeenSafe).toBe(true);
  const defects = parseDiagnosticLines(stdoutLines).filter(
    (record) => record["code"] === "UNEXPECTED_DEFECT",
  );
  expect(defects).toHaveLength(1);
  expect(defects[0]).toMatchObject({ operation: "landing.data" });
});

test("unrelated error reports once per request and the same error instance is not suppressed on another request", async () => {
  const stdoutLines = captureStdout();
  const sharedError = new ReferenceError(RAW_UNRELATED_SENTINEL);

  let hasSeenBeforeFirstReport = true;
  let hasSeenAfterFirstReport = false;
  let hasSeenOnSecondRequest = true;

  await runInStartEntry(new Request(REQUEST_URL), (incomingRequest) => {
    const opened = openRequest(incomingRequest, TEST_RAW_ENV);
    expect.assert(!(opened instanceof Response));
    hasSeenBeforeFirstReport = opened.runtime.hasReported(sharedError);
    opened.runtime.report("ssr.loader", sharedError);
    hasSeenAfterFirstReport = opened.runtime.hasReported(sharedError);
    opened.runtime.report("request", sharedError);
    opened.runtime.report("trpc", new Error("wrapped", { cause: sharedError }));
    opened.finish(INTERNAL_SERVER_ERROR_STATUS_CODE);
    return new Response(null, INTERNAL_ERROR_RESPONSE_INIT);
  });

  await runInStartEntry(new Request(REQUEST_URL), (incomingRequest) => {
    const opened = openRequest(incomingRequest, TEST_RAW_ENV);
    expect.assert(!(opened instanceof Response));
    hasSeenOnSecondRequest = opened.runtime.hasReported(sharedError);
    opened.runtime.report("ssr.loader", sharedError);
    opened.finish(INTERNAL_SERVER_ERROR_STATUS_CODE);
    return new Response(null, INTERNAL_ERROR_RESPONSE_INIT);
  });

  await flushMicrotasks();
  expect(hasSeenBeforeFirstReport).toBe(false);
  expect(hasSeenAfterFirstReport).toBe(true);
  expect(hasSeenOnSecondRequest).toBe(false);
  expect(stdoutLines.join("\n")).not.toContain(RAW_UNRELATED_SENTINEL);
  const defects = parseDiagnosticLines(stdoutLines).filter(
    (record) => record["code"] === "UNEXPECTED_DEFECT",
  );
  expect(defects).toHaveLength(EXPECTED_SEPARATE_REQUEST_DEFECTS);
  expect(defects[0]?.["request_id"]).not.toBe(defects[1]?.["request_id"]);
});

test("two overlapping requests keep distinct IDs, environments, sessions, events, and seen-error records", async () => {
  const stdoutLines = captureStdout();
  const exportedBatches: string[] = [];
  server.use(
    mswHttp.post(POSTHOG_LOGS_URL, async ({ request }) => {
      const auth = request.headers.get("authorization") ?? "";
      const body = await request.bytes();
      exportedBatches.push(`${auth}:${new TextDecoder().decode(body)}`);
      return new HttpResponse(null, { status: NO_CONTENT_STATUS_CODE });
    }),
  );

  const gateA = Promise.withResolvers<null>();
  const reportedByA = Promise.withResolvers<null>();
  const sharedError = new TypeError("shared across concurrent requests");
  const recorderA = createWaitUntilRecorder();
  const recorderB = createWaitUntilRecorder();

  const requestA = attachWaitUntil(
    new Request(`${REQUEST_URL}?req=a`, {
      headers: { [SESSION_ID_HEADER]: SESSION_A },
    }),
    recorderA.waitUntil,
  );
  const requestB = attachWaitUntil(
    new Request(`${REQUEST_URL}?req=b`, {
      headers: { [SESSION_ID_HEADER]: SESSION_B },
    }),
    recorderB.waitUntil,
  );

  let hasSeenSharedErrorInRequestB = true;

  const [resultA, resultB] = await Promise.all([
    runInStartEntry(requestA, async (incomingRequest) => {
      const opened = openRequest(incomingRequest, PRODUCTION_RAW_ENV);
      expect.assert(!(opened instanceof Response));
      const stage = await opened.runtime.run(
        "landing.data",
        createGatedStageProgram(gateA.promise),
      );
      opened.runtime.report("ssr.loader", sharedError);
      reportedByA.resolve(null);
      opened.finish(OK_STATUS_CODE);
      return new Response(stage, OK_RESPONSE_INIT);
    }),
    runInStartEntry(requestB, async (incomingRequest) => {
      const opened = openRequest(incomingRequest, PREVIEW_RAW_ENV);
      expect.assert(!(opened instanceof Response));
      gateA.resolve(null);
      const stage = await opened.runtime.run(
        "site.origin",
        createGatedStageProgram(reportedByA.promise),
      );
      hasSeenSharedErrorInRequestB = opened.runtime.hasReported(sharedError);
      opened.runtime.report("trpc", sharedError);
      opened.finish(OK_STATUS_CODE);
      return new Response(stage, OK_RESPONSE_INIT);
    }),
  ]);

  await Promise.all([recorderA.settle(), recorderB.settle()]);
  expect(hasSeenSharedErrorInRequestB).toBe(false);
  const idA = resultA.requestIdHeader;
  const idB = resultB.requestIdHeader;
  expect.assert(idA != null && idB != null);
  expect(idA).not.toBe(idB);
  expect(await resultA.response.text()).toBe("production");
  expect(await resultB.response.text()).toBe("preview");

  const records = parseDiagnosticLines(stdoutLines);
  const recordsA = records.filter((record) => record["request_id"] === idA);
  const recordsB = records.filter((record) => record["request_id"] === idB);
  expect(recordsA.length).toBeGreaterThan(0);
  expect(recordsB.length).toBeGreaterThan(0);
  expect(new Set(recordsA.map((record) => record["sessionId"]))).toStrictEqual(
    new Set([SESSION_A]),
  );
  expect(new Set(recordsB.map((record) => record["sessionId"]))).toStrictEqual(
    new Set([SESSION_B]),
  );
  expect(
    new Set(recordsA.map((record) => record["deployment_environment"])),
  ).toStrictEqual(new Set(["production"]));
  expect(
    new Set(recordsB.map((record) => record["deployment_environment"])),
  ).toStrictEqual(new Set(["preview"]));
  expect(
    recordsA.filter((record) => record["code"] === "UNEXPECTED_DEFECT"),
  ).toHaveLength(1);
  expect(
    recordsB.filter((record) => record["code"] === "UNEXPECTED_DEFECT"),
  ).toHaveLength(1);
  expect(exportedBatches).toHaveLength(EXPECTED_OVERLAPPING_EXPORT_BATCHES);
  expect(
    exportedBatches.some(
      (entry) =>
        entry.startsWith("Bearer phc_synthetic_test_token_alpha:") &&
        entry.includes(idA) &&
        !entry.includes(idB),
    ),
  ).toBe(true);
  expect(
    exportedBatches.some(
      (entry) =>
        entry.startsWith("Bearer phc_synthetic_test_token_beta:") &&
        entry.includes(idB) &&
        !entry.includes(idA),
    ),
  ).toBe(true);
});

test("slow operation in request A does not delay telemetry export of request B", async () => {
  captureStdout();
  const exportedIds: string[] = [];
  server.use(
    mswHttp.post(POSTHOG_LOGS_URL, async ({ request }) => {
      const records = decodeExportedLogRecords(await request.bytes());
      const requestId = records[0]?.["request_id"];
      if (requestId != null) {
        exportedIds.push(requestId);
      }
      return new HttpResponse(null, { status: NO_CONTENT_STATUS_CODE });
    }),
  );

  const gateA = Promise.withResolvers<null>();
  const recorderA = createWaitUntilRecorder();
  const recorderB = createWaitUntilRecorder();
  const slowPromisesA: Array<Promise<string>> = [];

  const resultA = await runInStartEntry(
    attachWaitUntil(
      new Request(`${REQUEST_URL}?req=slow`),
      recorderA.waitUntil,
    ),
    (incomingRequest) => {
      const opened = openRequest(incomingRequest, PRODUCTION_RAW_ENV);
      expect.assert(!(opened instanceof Response));
      slowPromisesA.push(
        opened.runtime.run(
          "products.getMessage",
          createGatedStageProgram(gateA.promise),
        ),
      );
      opened.finish(OK_STATUS_CODE);
      return new Response("slow-started", OK_RESPONSE_INIT);
    },
  );

  const resultB = await runInStartEntry(
    attachWaitUntil(
      new Request(`${REQUEST_URL}?req=fast`),
      recorderB.waitUntil,
    ),
    async (incomingRequest) => {
      const opened = openRequest(incomingRequest, PREVIEW_RAW_ENV);
      expect.assert(!(opened instanceof Response));
      await opened.runtime.run("site.origin", Effect.succeed("fast"));
      opened.finish(OK_STATUS_CODE);
      return new Response("fast-done", OK_RESPONSE_INIT);
    },
  );

  const settleBOutcome = await raceWithDeadline(
    recorderB.settle(),
    FAST_EXPORT_DEADLINE_MS,
  );
  const idA = resultA.requestIdHeader;
  const idB = resultB.requestIdHeader;
  expect.assert(idA != null && idB != null);
  expect(settleBOutcome).toBe("settled");
  expect(exportedIds).toStrictEqual([idB]);

  gateA.resolve(null);
  const [slowPromise] = slowPromisesA;
  expect.assert(slowPromise != null);
  await slowPromise;
  await recorderA.settle();
  expect(exportedIds).toStrictEqual([idB, idA]);
});

test("Effect.log with secret text writes nothing to stdout, stderr, or console", async () => {
  const stdoutLines = captureStdout();
  const stderrLines: string[] = [];
  vi.spyOn(process.stderr, "write").mockImplementation((chunk) => {
    stderrLines.push(
      typeof chunk === "string" ? chunk : new TextDecoder().decode(chunk),
    );
    return true;
  });
  const consoleSpies = [
    vi.spyOn(console, "log").mockImplementation(() => undefined),
    vi.spyOn(console, "info").mockImplementation(() => undefined),
    vi.spyOn(console, "warn").mockImplementation(() => undefined),
    vi.spyOn(console, "error").mockImplementation(() => undefined),
    vi.spyOn(console, "debug").mockImplementation(() => undefined),
  ];

  await runInStartEntry(new Request(REQUEST_URL), async (incomingRequest) => {
    const opened = openRequest(incomingRequest, TEST_RAW_ENV);
    expect.assert(!(opened instanceof Response));
    await opened.runtime.run(
      "landing.data",
      Effect.log(EFFECT_LOG_SECRET_SENTINEL),
    );
    opened.finish(OK_STATUS_CODE);
    return new Response(null, OK_RESPONSE_INIT);
  });

  await flushMicrotasks();
  expect(stdoutLines.join("\n")).not.toContain(EFFECT_LOG_SECRET_SENTINEL);
  expect(stderrLines.join("\n")).not.toContain(EFFECT_LOG_SECRET_SENTINEL);
  for (const spy of consoleSpies) {
    expect(JSON.stringify(spy.mock.calls)).not.toContain(
      EFFECT_LOG_SECRET_SENTINEL,
    );
  }
});
