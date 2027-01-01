import { TRPCError } from "@trpc/server";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as HttpClient from "effect/http/HttpClient";
import { afterEach, expect, test, vi } from "vitest";

import { EnvironmentService } from "#/shared/config/env/environment.mod.server";
import {
  INTERNAL_SERVER_ERROR_STATUS_CODE,
  OK_STATUS_CODE,
} from "#/shared/constants/http/status-codes/status-codes.mod";
import { DiagnosticsService } from "#/shared/libs/effect/diagnostics.mod.server";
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
  TEST_RAW_ENV,
} from "#/shared/libs/effect/request-runtime-test-helpers.mod.server";

const HEALTH_PROBE_URL = "https://backend.invalid/api/health";
const RAW_DEFECT_SENTINEL = "SENTINEL_RAW_DEFECT_MESSAGE_901";
const ABORT_REASON_TEXT = "caller cancelled procedure";
const PUBLIC_CANCELLED_MESSAGE = "The request was cancelled.";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function createAbortableTransportProgram() {
  return Effect.gen(function* () {
    const client = HttpClient.withScope(yield* HttpClient.HttpClient);
    return yield* client
      .get(HEALTH_PROBE_URL)
      .pipe(
        Effect.catchTag("HttpClientError", (error) =>
          Effect.fail(failure("BACKEND_TRANSPORT", error)),
        ),
      );
  }).pipe(Effect.scoped);
}

function createAbortableFetchStub(
  onStarted: () => void,
  observedSignals: Array<AbortSignal | undefined>,
) {
  return vi.fn<typeof fetch>(async (_input, init) => {
    observedSignals.push(init?.signal ?? undefined);
    const pending = Promise.withResolvers<Response>();
    init?.signal?.addEventListener(
      "abort",
      () => {
        pending.reject(new DOMException("Aborted", "AbortError"));
      },
      { once: true },
    );
    onStarted();
    return pending.promise;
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

const BACKEND_STATUS_CAUSE = Cause.fail(
  failure("BACKEND_STATUS", new Error("status")),
);
const DEFECT_RANGE_CAUSE = Cause.die(new RangeError(RAW_DEFECT_SENTINEL));
const DEFECT_TYPE_CAUSE = Cause.die(new TypeError(RAW_DEFECT_SENTINEL));
const INTERRUPT_CAUSE = Cause.interrupt(1);

const MIXED_CAUSE_CASES = [
  [
    "defect over typed failure",
    Cause.combine(BACKEND_STATUS_CAUSE, DEFECT_RANGE_CAUSE),
    ["defect", "UNEXPECTED_DEFECT"],
  ],
  [
    "defect over interrupt",
    Cause.combine(INTERRUPT_CAUSE, DEFECT_TYPE_CAUSE),
    ["defect", "UNEXPECTED_DEFECT"],
  ],
  [
    "interrupt over typed failure",
    Cause.combine(BACKEND_STATUS_CAUSE, INTERRUPT_CAUSE),
    ["cancelled", "REQUEST_CANCELLED"],
  ],
  ["empty unrecognized cause", Cause.empty, ["defect", "UNEXPECTED_DEFECT"]],
] as const;

test("provides request-local environment, HTTP client, and operation diagnostics for a synchronous projection", async () => {
  const stdoutLines = captureStdout();
  let observedSiteUrl = "";
  let hasHttpClient = false;

  const { response } = await runInStartEntry(
    new Request(REQUEST_URL),
    async (incomingRequest) => {
      const opened = openRequest(incomingRequest, TEST_RAW_ENV);
      expect.assert(!(opened instanceof Response));
      const value = await opened.runtime.run(
        "landing.data",
        Effect.gen(function* () {
          const environment = yield* EnvironmentService;
          const client = yield* HttpClient.HttpClient;
          const diagnostics = yield* DiagnosticsService;
          observedSiteUrl = environment.SITE_URL;
          hasHttpClient = typeof client.get === "function";
          diagnostics.startAttempt(1);
          diagnostics.attempt(1, OK_STATUS_CODE);
          return environment.PRIVACY_CONTACT_EMAIL;
        }),
      );
      opened.finish(OK_STATUS_CODE);
      return new Response(value, OK_RESPONSE_INIT);
    },
  );

  await flushMicrotasks();
  expect(await response.text()).toBe("privacy@actalog.invalid");
  expect(observedSiteUrl).toBe("https://actalog.invalid");
  expect(hasHttpClient).toBe(true);
  expect(parseDiagnosticLines(stdoutLines)).toMatchObject([
    { event: "request.started", operation: "request", outcome: "pending" },
    {
      event: "operation.started",
      operation: "landing.data",
      outcome: "pending",
    },
    {
      attempt: 1,
      dependency_status: OK_STATUS_CODE,
      event: "attempt.completed",
      operation: "landing.data",
      outcome: "ok",
    },
    {
      event: "operation.completed",
      level: "INFO",
      operation: "landing.data",
      outcome: "ok",
    },
    {
      event: "request.completed",
      level: "INFO",
      operation: "request",
      outcome: "ok",
      status: OK_STATUS_CODE,
    },
  ]);
});

test.each([
  ["request signal", "request"],
  ["procedure signal", "procedure"],
] as const)(
  "already-aborted %s skips program dispatch completely and records cancellation",
  async (_label, source) => {
    const stdoutLines = captureStdout();
    const dispatched = vi.fn();
    const requestController = new AbortController();
    const procedureController = new AbortController();
    const abortReason = new Error(ABORT_REASON_TEXT);
    if (source === "request") {
      requestController.abort(abortReason);
    } else {
      procedureController.abort(abortReason);
    }
    let receivedReason: unknown = undefined;
    let caughtError: unknown = undefined;

    await runInStartEntry(
      new Request(REQUEST_URL, { signal: requestController.signal }),
      async (incomingRequest) => {
        const opened = openRequest(incomingRequest, TEST_RAW_ENV);
        expect.assert(!(opened instanceof Response));
        const program = Effect.suspend(() => {
          dispatched();
          return Effect.succeed("should-not-run");
        });
        caughtError = await captureRejection(
          opened.runtime.run("products.getMessage", program, {
            signal:
              source === "procedure" ? procedureController.signal : undefined,
            toRejection(reason) {
              receivedReason = reason;
              return new TRPCError({
                code: "CLIENT_CLOSED_REQUEST",
                message: PUBLIC_CANCELLED_MESSAGE,
              });
            },
          }),
        );
        opened.finish(OK_STATUS_CODE);
        return new Response(null, OK_RESPONSE_INIT);
      },
    );

    await flushMicrotasks();
    expect(dispatched).not.toHaveBeenCalled();
    expect(receivedReason).toBe(abortReason);
    expect.assert(caughtError instanceof TRPCError);
    expect(caughtError.message).toBe(PUBLIC_CANCELLED_MESSAGE);
    const completed = parseDiagnosticLines(stdoutLines).find(
      (record) => record["event"] === "operation.completed",
    );
    expect(completed).toMatchObject({
      code: "REQUEST_CANCELLED",
      level: "WARN",
      operation: "products.getMessage",
      outcome: "cancelled",
    });
  },
);

test.each([
  ["request signal", "request"],
  ["procedure signal", "procedure"],
] as const)(
  "cancelling %s mid-flight aborts native transport and records cancellation",
  async (_label, source) => {
    const stdoutLines = captureStdout();
    const requestController = new AbortController();
    const procedureController = new AbortController();
    const transportStarted = Promise.withResolvers<null>();
    const observedSignals: Array<AbortSignal | undefined> = [];
    const fetchMock = createAbortableFetchStub(() => {
      transportStarted.resolve(null);
    }, observedSignals);
    vi.stubGlobal("fetch", fetchMock);

    let rejection: unknown = undefined;
    await runInStartEntry(
      new Request(REQUEST_URL, { signal: requestController.signal }),
      async (incomingRequest) => {
        const opened = openRequest(incomingRequest, TEST_RAW_ENV);
        expect.assert(!(opened instanceof Response));
        const running = captureRejection(
          opened.runtime.run(
            "products.getMessage",
            createAbortableTransportProgram(),
            { signal: procedureController.signal },
          ),
        );
        await transportStarted.promise;
        if (source === "request") {
          requestController.abort();
        } else {
          procedureController.abort();
        }
        rejection = await running;
        opened.finish(OK_STATUS_CODE);
        return new Response(null, OK_RESPONSE_INIT);
      },
    );

    await flushMicrotasks();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(observedSignals[0]?.aborted).toBe(true);
    expect.assert(rejection instanceof Error);
    expect(rejection.message).toBe(SAFE_ERROR_MESSAGE);
    expect(rejection.cause).toBeUndefined();
    const completed = parseDiagnosticLines(stdoutLines).find(
      (record) => record["event"] === "operation.completed",
    );
    expect(completed).toMatchObject({
      code: "REQUEST_CANCELLED",
      operation: "products.getMessage",
      outcome: "cancelled",
    });
  },
);

test.each(MIXED_CAUSE_CASES)(
  "classifies mixed or unrecognized cause (%s) with deterministic priority",
  async (_label, cause, expected) => {
    const [expectedOutcome, expectedCode] = expected;
    const stdoutLines = captureStdout();
    let rejection: unknown = undefined;

    await runInStartEntry(new Request(REQUEST_URL), async (incomingRequest) => {
      const opened = openRequest(incomingRequest, TEST_RAW_ENV);
      expect.assert(!(opened instanceof Response));
      rejection = await captureRejection(
        opened.runtime.run("products.getMessage", Effect.failCause(cause)),
      );
      opened.finish(INTERNAL_SERVER_ERROR_STATUS_CODE);
      return new Response(null, INTERNAL_ERROR_RESPONSE_INIT);
    });

    await flushMicrotasks();
    expect.assert(rejection instanceof Error);
    expect(rejection.message).toBe(SAFE_ERROR_MESSAGE);
    expect(rejection.cause).toBeUndefined();
    expect(stdoutLines.join("\n")).not.toContain(RAW_DEFECT_SENTINEL);
    const completed = parseDiagnosticLines(stdoutLines).find(
      (record) => record["event"] === "operation.completed",
    );
    expect(completed).toMatchObject({
      code: expectedCode,
      outcome: expectedOutcome,
    });
  },
);
