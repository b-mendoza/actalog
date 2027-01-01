import { TRPCError } from "@trpc/server";
import * as Effect from "effect/Effect";
import { afterEach, expect, test, vi } from "vitest";

import {
  INTERNAL_SERVER_ERROR_STATUS_CODE,
  OK_STATUS_CODE,
} from "#/shared/constants/http/status-codes/status-codes.mod";
import { failure } from "#/shared/libs/effect/failure.mod.server";
import { openRequest } from "#/shared/libs/effect/request-runtime.mod.server";
import {
  captureStdout,
  flushMicrotasks,
  INTERNAL_ERROR_RESPONSE_INIT,
  OK_RESPONSE_INIT,
  parseDiagnosticLines,
  REQUEST_URL,
  runInStartEntry,
  SAFE_ERROR_MESSAGE,
  SERVICE_UNAVAILABLE_STATUS_CODE,
  TEST_RAW_ENV,
} from "#/shared/libs/effect/request-runtime-test-helpers.mod.server";

const RAW_DEFECT_SENTINEL = "SENTINEL_RAW_DEFECT_MESSAGE_901";
const RAW_FAILURE_SENTINEL = "SENTINEL_RAW_FAILURE_MESSAGE_902";
const ABORT_REASON_TEXT = "caller cancelled procedure";
const PUBLIC_BAD_GATEWAY_MESSAGE = "Backend health check failed.";
const PUBLIC_CANCELLED_MESSAGE = "The request was cancelled.";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

async function captureRejection(operation: Promise<unknown>): Promise<unknown> {
  try {
    await operation;
  } catch (error: unknown) {
    return error;
  }
  return undefined;
}

function throwBugInOnFailure(): never {
  throw new TypeError("bug inside onFailure callback");
}

function throwBugInToRejection(): never {
  throw new TypeError("bug inside toRejection callback");
}

test("typed failure returns onFailure fallback value and logs its typed code once", async () => {
  const stdoutLines = captureStdout();
  let mappedValue = "";

  await runInStartEntry(new Request(REQUEST_URL), async (incomingRequest) => {
    const opened = openRequest(incomingRequest, TEST_RAW_ENV);
    expect.assert(!(opened instanceof Response));
    const typedError = failure(
      "BACKEND_STATUS",
      new Error(RAW_FAILURE_SENTINEL),
      { status: SERVICE_UNAVAILABLE_STATUS_CODE },
    );
    mappedValue = await opened.runtime.run(
      "products.getMessage",
      Effect.fail(typedError),
      {
        onFailure: (failed) => `handled:${failed.code}`,
      },
    );
    opened.finish(OK_STATUS_CODE);
    return new Response(null, OK_RESPONSE_INIT);
  });

  await flushMicrotasks();
  expect(mappedValue).toBe("handled:BACKEND_STATUS");
  expect(stdoutLines.join("\n")).not.toContain(RAW_FAILURE_SENTINEL);
  const completed = parseDiagnosticLines(stdoutLines).filter(
    (record) => record["event"] === "operation.completed",
  );
  expect(completed).toMatchObject([
    {
      code: "BACKEND_STATUS",
      dependency_status: SERVICE_UNAVAILABLE_STATUS_CODE,
      outcome: "failure",
    },
  ]);
});

test("unmapped typed failure rejects with safe generic error and hides raw failure text", async () => {
  const stdoutLines = captureStdout();
  let unmappedRejection: unknown = undefined;

  await runInStartEntry(new Request(REQUEST_URL), async (incomingRequest) => {
    const opened = openRequest(incomingRequest, TEST_RAW_ENV);
    expect.assert(!(opened instanceof Response));
    const typedError = failure(
      "BACKEND_STATUS",
      new Error(RAW_FAILURE_SENTINEL),
      { status: SERVICE_UNAVAILABLE_STATUS_CODE },
    );
    unmappedRejection = await captureRejection(
      opened.runtime.run("products.getMessage", Effect.fail(typedError)),
    );
    opened.finish(INTERNAL_SERVER_ERROR_STATUS_CODE);
    return new Response(null, INTERNAL_ERROR_RESPONSE_INIT);
  });

  await flushMicrotasks();
  expect.assert(unmappedRejection instanceof Error);
  expect(unmappedRejection.message).toBe(SAFE_ERROR_MESSAGE);
  expect(unmappedRejection.cause).toBeUndefined();
  expect(stdoutLines.join("\n")).not.toContain(RAW_FAILURE_SENTINEL);
});

test("typed failure with toRejection marks translated error as seen so report skips it and wrappers", async () => {
  const stdoutLines = captureStdout();
  const rootCause = new Error(RAW_FAILURE_SENTINEL);
  let receivedCause: unknown = undefined;
  let translatedRejection: unknown = undefined;
  let hasSeenTranslated = false;

  await runInStartEntry(new Request(REQUEST_URL), async (incomingRequest) => {
    const opened = openRequest(incomingRequest, TEST_RAW_ENV);
    expect.assert(!(opened instanceof Response));
    const typedError = failure("BACKEND_STATUS", rootCause, {
      status: SERVICE_UNAVAILABLE_STATUS_CODE,
    });
    translatedRejection = await captureRejection(
      opened.runtime.run("products.getMessage", Effect.fail(typedError), {
        toRejection(cause) {
          receivedCause = cause;
          return new TRPCError({
            code: "BAD_GATEWAY",
            message: PUBLIC_BAD_GATEWAY_MESSAGE,
          });
        },
      }),
    );
    hasSeenTranslated = opened.runtime.hasReported(translatedRejection);
    opened.runtime.report("ssr.loader", translatedRejection);
    opened.runtime.report(
      "request",
      new Error("loader wrapper", { cause: translatedRejection }),
    );
    opened.finish(INTERNAL_SERVER_ERROR_STATUS_CODE);
    return new Response(null, INTERNAL_ERROR_RESPONSE_INIT);
  });

  await flushMicrotasks();
  expect(hasSeenTranslated).toBe(true);
  expect(receivedCause).toBe(rootCause);
  expect.assert(translatedRejection instanceof TRPCError);
  expect(translatedRejection.code).toBe("BAD_GATEWAY");
  const records = parseDiagnosticLines(stdoutLines);
  expect(
    records.filter((record) => record["code"] === "BACKEND_STATUS"),
  ).toHaveLength(1);
  expect(
    records.filter((record) => record["code"] === "UNEXPECTED_DEFECT"),
  ).toHaveLength(0);
});

test("interruption with toRejection marks translated error as seen so report skips it and wrappers", async () => {
  const stdoutLines = captureStdout();
  const controller = new AbortController();
  const abortReason = new Error(ABORT_REASON_TEXT);
  controller.abort(abortReason);
  let translatedRejection: unknown = undefined;
  let hasSeenTranslated = false;

  await runInStartEntry(
    new Request(REQUEST_URL, { signal: controller.signal }),
    async (incomingRequest) => {
      const opened = openRequest(incomingRequest, TEST_RAW_ENV);
      expect.assert(!(opened instanceof Response));
      translatedRejection = await captureRejection(
        opened.runtime.run("products.getMessage", Effect.succeed("never"), {
          toRejection: () =>
            new TRPCError({
              code: "CLIENT_CLOSED_REQUEST",
              message: PUBLIC_CANCELLED_MESSAGE,
            }),
        }),
      );
      hasSeenTranslated = opened.runtime.hasReported(translatedRejection);
      opened.runtime.report("ssr.loader", translatedRejection);
      opened.runtime.report(
        "request",
        new Error("wrapper", { cause: translatedRejection }),
      );
      opened.finish(OK_STATUS_CODE);
      return new Response(null, OK_RESPONSE_INIT);
    },
  );

  await flushMicrotasks();
  expect(hasSeenTranslated).toBe(true);
  expect.assert(translatedRejection instanceof TRPCError);
  const records = parseDiagnosticLines(stdoutLines);
  expect(
    records.filter((record) => record["code"] === "REQUEST_CANCELLED"),
  ).toHaveLength(1);
  expect(
    records.filter((record) => record["code"] === "UNEXPECTED_DEFECT"),
  ).toHaveLength(0);
});

test.each([
  ["onFailure", "throwBugInOnFailure"],
  ["toRejection", "throwBugInToRejection"],
] as const)(
  "TypeError bug thrown by %s stays unmarked and reports once with the callback source line",
  async (callbackName, expectedFunctionName) => {
    const stdoutLines = captureStdout();
    let callbackBug: unknown = undefined;
    let hasSeenBug = true;

    await runInStartEntry(new Request(REQUEST_URL), async (incomingRequest) => {
      const opened = openRequest(incomingRequest, TEST_RAW_ENV);
      expect.assert(!(opened instanceof Response));
      const typedError = failure("BACKEND_STATUS", new Error("status"), {
        status: SERVICE_UNAVAILABLE_STATUS_CODE,
      });
      const options =
        callbackName === "onFailure"
          ? { onFailure: throwBugInOnFailure }
          : { toRejection: throwBugInToRejection };
      callbackBug = await captureRejection(
        opened.runtime.run(
          "products.getMessage",
          Effect.fail(typedError),
          options,
        ),
      );
      hasSeenBug = opened.runtime.hasReported(callbackBug);
      opened.runtime.report("ssr.loader", callbackBug);
      opened.finish(INTERNAL_SERVER_ERROR_STATUS_CODE);
      return new Response(null, INTERNAL_ERROR_RESPONSE_INIT);
    });

    await flushMicrotasks();
    expect(hasSeenBug).toBe(false);
    expect.assert(callbackBug instanceof TypeError);
    const defects = parseDiagnosticLines(stdoutLines).filter(
      (record) => record["code"] === "UNEXPECTED_DEFECT",
    );
    expect(defects).toHaveLength(1);
    const firstFrame = defects[0]?.["frame_0"];
    expect.assert(typeof firstFrame === "string");
    expect(firstFrame).toContain(
      `${expectedFunctionName} src/shared/libs/effect/request-runtime-callbacks.mod.server.test.ts:`,
    );
  },
);

test("defect calls neither onFailure nor toRejection", async () => {
  captureStdout();
  const onFailureSpy = vi.fn(() => "fallback");
  const toRejectionSpy = vi.fn(() => new Error("translated"));
  let rejection: unknown = undefined;

  const defectError = new RangeError(RAW_DEFECT_SENTINEL);
  const dyingProgram = Effect.die(defectError);

  await runInStartEntry(new Request(REQUEST_URL), async (incomingRequest) => {
    const opened = openRequest(incomingRequest, TEST_RAW_ENV);
    expect.assert(!(opened instanceof Response));
    rejection = await captureRejection(
      opened.runtime.run("landing.data", dyingProgram, {
        onFailure: onFailureSpy,
        toRejection: toRejectionSpy,
      }),
    );
    opened.finish(INTERNAL_SERVER_ERROR_STATUS_CODE);
    return new Response(null, INTERNAL_ERROR_RESPONSE_INIT);
  });

  await flushMicrotasks();
  expect(onFailureSpy).not.toHaveBeenCalled();
  expect(toRejectionSpy).not.toHaveBeenCalled();
  expect.assert(rejection instanceof Error);
  expect(rejection.message).toBe(SAFE_ERROR_MESSAGE);
});
