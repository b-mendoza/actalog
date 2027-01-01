import * as Effect from "effect/Effect";
import { http as mswHttp, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";

import {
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
  REQUEST_URL,
  runInStartEntry,
} from "#/shared/libs/effect/request-runtime-test-helpers.mod.server";

const EXPECTED_LATE_EXPORT_BATCHES = 2;
const EXPECTED_TWO_WAIT_UNTIL_REGISTRATIONS = 2;
const MAX_MICROTASK_OFFSET = 20;
const MICROTASK_OFFSETS = Array.from(
  { length: MAX_MICROTASK_OFFSET + 1 },
  (_item, index) => index,
);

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

const OPERATION_COLLATOR = new Intl.Collator("en");

function createSlowDyingProgram(gate: Promise<null>) {
  const defect = new TypeError("late dying operation");
  const dieEffect = Effect.die(defect);
  const waitEffect = Effect.promise(async () => {
    await gate;
  });
  return waitEffect.pipe(Effect.andThen(dieEffect));
}

function createOffsetDyingProgram() {
  const defect = new TypeError("offset-defect");
  const dieEffect = Effect.die(defect);
  const waitEffect = Effect.promise(async () => {
    await Promise.resolve();
  });
  return waitEffect.pipe(Effect.andThen(dieEffect));
}

async function captureRejection(operation: Promise<unknown>): Promise<unknown> {
  try {
    await operation;
  } catch (error: unknown) {
    return error;
  }
  return undefined;
}

test("late report after initial drain schedules one further export without duplicating root completion", async () => {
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

  await runInStartEntry(request, (incomingRequest) => {
    const opened = openRequest(incomingRequest, PRODUCTION_RAW_ENV);
    expect.assert(!(opened instanceof Response));
    runtimes.push(opened.runtime);
    opened.finish(OK_STATUS_CODE);
    return new Response("ok", OK_RESPONSE_INIT);
  });

  await recorder.settle();
  expect(exportedBatches).toHaveLength(1);

  const [runtime] = runtimes;
  expect.assert(runtime != null);
  runtime.report("trpc", new TypeError("late onError defect"));
  await recorder.settle();

  expect(recorder.waitUntil).toHaveBeenCalledTimes(
    EXPECTED_TWO_WAIT_UNTIL_REGISTRATIONS,
  );
  expect(exportedBatches).toHaveLength(EXPECTED_LATE_EXPORT_BATCHES);
  const secondBatch = exportedBatches[1];
  expect.assert(secondBatch != null);
  const secondRecords = decodeExportedLogRecords(secondBatch);
  expect(
    secondRecords.filter(
      (record) =>
        record["event"] === "operation.completed" &&
        record["operation"] === "trpc" &&
        record["code"] === "UNEXPECTED_DEFECT",
    ),
  ).toHaveLength(1);
  expect(
    secondRecords.some((record) => record["event"] === "request.completed"),
  ).toBe(false);
  expect(
    parseDiagnosticLines(stdoutLines).filter(
      (record) => record["event"] === "request.completed",
    ),
  ).toHaveLength(1);
});

test("request.completed comes after a pending dying operation and records defect outcome", async () => {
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
  const pendingRejections: Array<Promise<unknown>> = [];

  const dyingProgram = createSlowDyingProgram(slowGate.promise);

  await runInStartEntry(request, (incomingRequest) => {
    const opened = openRequest(incomingRequest, PRODUCTION_RAW_ENV);
    expect.assert(!(opened instanceof Response));
    const runPromise = opened.runtime.run("products.getMessage", dyingProgram);
    pendingRejections.push(captureRejection(runPromise));
    opened.finish(OK_STATUS_CODE);
    return new Response("ok", OK_RESPONSE_INIT);
  });

  slowGate.resolve(null);
  const [rejectionPromise] = pendingRejections;
  expect.assert(rejectionPromise != null);
  await rejectionPromise;
  await recorder.settle();

  expect(exportedBatches).toHaveLength(1);
  const [batch] = exportedBatches;
  expect.assert(batch != null);
  const records = decodeExportedLogRecords(batch);
  const opIndex = records.findIndex(
    (record) =>
      record["event"] === "operation.completed" &&
      record["operation"] === "products.getMessage",
  );
  const rootIndex = records.findIndex(
    (record) => record["event"] === "request.completed",
  );
  expect(opIndex).toBeGreaterThan(-1);
  expect(rootIndex).toBeGreaterThan(opIndex);
  expect(records[rootIndex]).toMatchObject({
    event: "request.completed",
    outcome: "defect",
  });
});

test("finish starts no export synchronously and includes a same-tick operation before request.completed", async () => {
  captureStdout();
  const exportedBatches: Uint8Array[] = [];
  const postSpy = vi.fn(async ({ request }: { readonly request: Request }) => {
    exportedBatches.push(await request.bytes());
    return new HttpResponse(null, { status: NO_CONTENT_STATUS_CODE });
  });
  server.use(mswHttp.post(POSTHOG_LOGS_URL, postSpy));

  const recorder = createWaitUntilRecorder();
  const request = attachWaitUntil(new Request(REQUEST_URL), recorder.waitUntil);
  let callsImmediatelyAfterFinish = -1;
  const sameTickPromises: Array<Promise<string>> = [];

  await runInStartEntry(request, (incomingRequest) => {
    const opened = openRequest(incomingRequest, PRODUCTION_RAW_ENV);
    expect.assert(!(opened instanceof Response));
    opened.finish(OK_STATUS_CODE);
    callsImmediatelyAfterFinish = postSpy.mock.calls.length;
    sameTickPromises.push(
      opened.runtime.run("site.origin", Effect.succeed("same-tick")),
    );
    return new Response("ok", OK_RESPONSE_INIT);
  });

  const [sameTickPromise] = sameTickPromises;
  expect.assert(sameTickPromise != null);
  expect(await sameTickPromise).toBe("same-tick");
  await recorder.settle();

  expect(callsImmediatelyAfterFinish).toBe(0);
  expect(exportedBatches).toHaveLength(1);
  const [batch] = exportedBatches;
  expect.assert(batch != null);
  const records = decodeExportedLogRecords(batch);
  const opIndex = records.findIndex(
    (record) =>
      record["event"] === "operation.completed" &&
      record["operation"] === "site.origin",
  );
  const rootIndex = records.findIndex(
    (record) => record["event"] === "request.completed",
  );
  expect(opIndex).toBeGreaterThan(-1);
  expect(rootIndex).toBeGreaterThan(opIndex);
});

test("two late operations started together after initial drain register one additional background task", async () => {
  captureStdout();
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

  await runInStartEntry(request, (incomingRequest) => {
    const opened = openRequest(incomingRequest, PRODUCTION_RAW_ENV);
    expect.assert(!(opened instanceof Response));
    runtimes.push(opened.runtime);
    opened.finish(OK_STATUS_CODE);
    return new Response("ok", OK_RESPONSE_INIT);
  });

  await recorder.settle();
  expect(recorder.waitUntil).toHaveBeenCalledTimes(1);

  const [runtime] = runtimes;
  expect.assert(runtime != null);
  await Promise.all([
    runtime.run("site.origin", Effect.succeed("origin")),
    runtime.run("analytics.config", Effect.succeed("config")),
  ]);
  await recorder.settle();

  expect(recorder.waitUntil).toHaveBeenCalledTimes(
    EXPECTED_TWO_WAIT_UNTIL_REGISTRATIONS,
  );
  expect(exportedBatches).toHaveLength(EXPECTED_LATE_EXPORT_BATCHES);
  const secondBatch = exportedBatches[1];
  expect.assert(secondBatch != null);
  const secondRecords = decodeExportedLogRecords(secondBatch);
  expect(
    secondRecords
      .filter((record) => record["event"] === "operation.completed")
      .map((record) => record["operation"] ?? "")
      .toSorted((left, right) => OPERATION_COLLATOR.compare(left, right)),
  ).toStrictEqual(["analytics.config", "site.origin"]);
});

test.each(MICROTASK_OFFSETS)(
  "operation started %i microtasks after pending work settles is exported once and never after early request.completed",
  async (offset) => {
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
    const request = attachWaitUntil(
      new Request(REQUEST_URL),
      recorder.waitUntil,
    );
    const runtimes: RequestRuntime[] = [];
    const slowPromises: Array<Promise<string>> = [];

    await runInStartEntry(request, (incomingRequest) => {
      const opened = openRequest(incomingRequest, PRODUCTION_RAW_ENV);
      expect.assert(!(opened instanceof Response));
      runtimes.push(opened.runtime);
      slowPromises.push(
        opened.runtime.run(
          "products.getMessage",
          createSlowProgram(slowGate.promise),
        ),
      );
      opened.finish(OK_STATUS_CODE);
      return new Response("ok", OK_RESPONSE_INIT);
    });

    slowGate.resolve(null);
    await flushMicrotasks(offset);

    const [runtime] = runtimes;
    const [slowPromise] = slowPromises;
    expect.assert(runtime != null && slowPromise != null);
    const offsetProgram = createOffsetDyingProgram();
    const secondRun = runtime.run("site.origin", offsetProgram);
    const secondPromise = captureRejection(secondRun);

    expect(await slowPromise).toBe("slow-ok");
    await secondPromise;
    await recorder.settle();

    const decodedBatches = exportedBatches.map((batch) =>
      decodeExportedLogRecords(batch),
    );
    const allExported = decodedBatches.flat();
    expect(
      allExported.filter(
        (record) =>
          record["event"] === "operation.completed" &&
          record["operation"] === "products.getMessage",
      ),
    ).toHaveLength(1);
    expect(
      allExported.filter(
        (record) =>
          record["event"] === "operation.completed" &&
          record["operation"] === "site.origin",
      ),
    ).toHaveLength(1);
    const rootCompletions = allExported.filter(
      (record) => record["event"] === "request.completed",
    );
    expect(rootCompletions).toHaveLength(1);

    const batchWithRoot = decodedBatches.find((batch) =>
      batch.some((record) => record["event"] === "request.completed"),
    );
    expect.assert(batchWithRoot != null);
    const hasStartedSiteOriginInRootBatch = batchWithRoot.some(
      (record) =>
        record["event"] === "operation.started" &&
        record["operation"] === "site.origin",
    );
    const completedSiteOriginIndex = batchWithRoot.findIndex(
      (record) =>
        record["event"] === "operation.completed" &&
        record["operation"] === "site.origin",
    );
    const rootIndex = batchWithRoot.findIndex(
      (record) => record["event"] === "request.completed",
    );
    const expectedRootBatchState = hasStartedSiteOriginInRootBatch
      ? { hasCompletedBeforeRoot: true, rootOutcome: "defect" }
      : { hasCompletedBeforeRoot: false, rootOutcome: "ok" };
    expect({
      hasCompletedBeforeRoot:
        completedSiteOriginIndex !== -1 && rootIndex > completedSiteOriginIndex,
      rootOutcome: batchWithRoot[rootIndex]?.["outcome"],
    }).toStrictEqual(expectedRootBatchState);
  },
);
