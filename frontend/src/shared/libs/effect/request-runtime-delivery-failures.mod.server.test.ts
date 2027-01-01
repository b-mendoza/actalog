import * as ProtobufWriter from "effect/protobuf/ProtobufWriter";
import { http as mswHttp, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";

import {
  NO_CONTENT_STATUS_CODE,
  OK_STATUS_CODE,
} from "#/shared/constants/http/status-codes/status-codes.mod";
import { openRequest } from "#/shared/libs/effect/request-runtime.mod.server";
import {
  attachWaitUntil,
  captureStdout,
  createWaitUntilRecorder,
  DEVELOPMENT_RAW_ENV,
  DEVELOPMENT_TRACES_ON_RAW_ENV,
  EXPORT_TIMEOUT_MS,
  flushMicrotasks,
  LOCAL_TRACES_URL,
  OK_RESPONSE_INIT,
  parseDiagnosticLines,
  POSTHOG_LOGS_URL,
  PRODUCTION_LOGS_OFF_RAW_ENV,
  PRODUCTION_RAW_ENV,
  REMOTE_COLLECTOR_URLS,
  REQUEST_URL,
  runInStartEntry,
  SERVICE_UNAVAILABLE_STATUS_CODE,
  TEST_RAW_ENV,
} from "#/shared/libs/effect/request-runtime-test-helpers.mod.server";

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

function createPartialAckPayload(): Uint8Array<ArrayBuffer> {
  const { Len, Varint } = ProtobufWriter.WireType;
  const writer = ProtobufWriter.make().tag(1, Len).fork();
  writer.tag(1, Varint).int64(1);
  return new Uint8Array(writer.join().finish());
}

function createHungCollectorFetch() {
  return vi.fn<typeof fetch>(async (_input, init) => {
    const pending = Promise.withResolvers<Response>();
    init?.signal?.addEventListener(
      "abort",
      () => {
        pending.reject(new DOMException("Aborted", "AbortError"));
      },
      { once: true },
    );
    return pending.promise;
  });
}

test.each([
  ["missing waitUntil", false],
  ["throwing waitUntil", true],
] as const)(
  "%s logs one local host warning, keeps the single export running, and leaves response unchanged",
  async (_label, shouldThrow) => {
    const stdoutLines = captureStdout();
    const exported = Promise.withResolvers<null>();
    const postSpy = vi.fn(() => {
      exported.resolve(null);
      return new HttpResponse(null, { status: NO_CONTENT_STATUS_CODE });
    });
    server.use(mswHttp.post(POSTHOG_LOGS_URL, postSpy));

    const request = shouldThrow
      ? attachWaitUntil(new Request(REQUEST_URL), () => {
          throw new Error("host waitUntil failure");
        })
      : new Request(REQUEST_URL);

    const { response } = await runInStartEntry(request, (incomingRequest) => {
      const opened = openRequest(incomingRequest, PRODUCTION_RAW_ENV);
      expect.assert(!(opened instanceof Response));
      opened.finish(OK_STATUS_CODE);
      return new Response("still-ok", OK_RESPONSE_INIT);
    });

    expect(response.status).toBe(OK_STATUS_CODE);
    expect(await response.text()).toBe("still-ok");
    await exported.promise;
    await flushMicrotasks();
    expect(postSpy).toHaveBeenCalledTimes(1);
    const warnings = parseDiagnosticLines(stdoutLines).filter(
      (record) => record["code"] === "TELEMETRY_EXPORT_FAILED",
    );
    expect(warnings).toMatchObject([
      {
        cause_kind: "host",
        code: "TELEMETRY_EXPORT_FAILED",
        target: "logs",
      },
    ]);
  },
);

test.each([
  [
    "collector 503 status",
    () =>
      new HttpResponse("unavailable", {
        status: SERVICE_UNAVAILABLE_STATUS_CODE,
      }),
    {
      cause_kind: "status",
      dependency_status: SERVICE_UNAVAILABLE_STATUS_CODE,
      target: "logs",
    },
  ],
  [
    "collector network error",
    () => HttpResponse.error(),
    { cause_kind: "network", target: "logs" },
  ],
  [
    "collector partial rejection",
    () =>
      new HttpResponse(createPartialAckPayload(), { status: OK_STATUS_CODE }),
    { cause_kind: "partial", target: "logs" },
  ],
  [
    "collector malformed ack",
    () =>
      new HttpResponse(new TextEncoder().encode("not-protobuf"), {
        status: OK_STATUS_CODE,
      }),
    { cause_kind: "ack", target: "logs" },
  ],
] as const)(
  "maps %s to a local TELEMETRY_EXPORT_FAILED warning without changing response or retrying",
  async (_label, respond, expectedWarning) => {
    const stdoutLines = captureStdout();
    const postSpy = vi.fn(respond);
    server.use(mswHttp.post(POSTHOG_LOGS_URL, postSpy));

    const recorder = createWaitUntilRecorder();
    const request = attachWaitUntil(
      new Request(REQUEST_URL),
      recorder.waitUntil,
    );

    const { response } = await runInStartEntry(request, (incomingRequest) => {
      const opened = openRequest(incomingRequest, PRODUCTION_RAW_ENV);
      expect.assert(!(opened instanceof Response));
      opened.finish(OK_STATUS_CODE);
      return new Response("ok", OK_RESPONSE_INIT);
    });

    expect(response.status).toBe(OK_STATUS_CODE);
    expect(await response.text()).toBe("ok");
    await recorder.settle();

    expect(postSpy).toHaveBeenCalledTimes(1);
    const warnings = parseDiagnosticLines(stdoutLines).filter(
      (record) => record["code"] === "TELEMETRY_EXPORT_FAILED",
    );
    expect(warnings).toMatchObject([
      {
        code: "TELEMETRY_EXPORT_FAILED",
        ...expectedWarning,
      },
    ]);
  },
);

test("hung collector times out in background after response resolves and records local timeout warning", async () => {
  vi.useFakeTimers();
  const stdoutLines = captureStdout();
  const fetchMock = createHungCollectorFetch();
  vi.stubGlobal("fetch", fetchMock);

  const recorder = createWaitUntilRecorder();
  const request = attachWaitUntil(new Request(REQUEST_URL), recorder.waitUntil);

  const { response } = await runInStartEntry(request, (incomingRequest) => {
    const opened = openRequest(incomingRequest, PRODUCTION_RAW_ENV);
    expect.assert(!(opened instanceof Response));
    opened.finish(OK_STATUS_CODE);
    return new Response("fast-response", OK_RESPONSE_INIT);
  });

  expect(response.status).toBe(OK_STATUS_CODE);
  expect(await response.text()).toBe("fast-response");
  await vi.advanceTimersByTimeAsync(EXPORT_TIMEOUT_MS);
  await recorder.settle();

  expect(fetchMock).toHaveBeenCalledTimes(1);
  const warnings = parseDiagnosticLines(stdoutLines).filter(
    (record) => record["code"] === "TELEMETRY_EXPORT_FAILED",
  );
  expect(warnings).toMatchObject([
    {
      cause_kind: "timeout",
      code: "TELEMETRY_EXPORT_FAILED",
      target: "logs",
    },
  ]);
});

test("development with LOCAL_TRACES=on exports traces to Jaeger endpoint", async () => {
  captureStdout();
  const traceSpy = vi.fn(
    () => new HttpResponse(null, { status: NO_CONTENT_STATUS_CODE }),
  );
  server.use(mswHttp.post(LOCAL_TRACES_URL, traceSpy));

  const recorder = createWaitUntilRecorder();
  const request = attachWaitUntil(new Request(REQUEST_URL), recorder.waitUntil);

  await runInStartEntry(request, (incomingRequest) => {
    const opened = openRequest(incomingRequest, DEVELOPMENT_TRACES_ON_RAW_ENV);
    expect.assert(!(opened instanceof Response));
    opened.finish(OK_STATUS_CODE);
    return new Response("ok", OK_RESPONSE_INIT);
  });

  await recorder.settle();
  expect(traceSpy).toHaveBeenCalledTimes(1);
});

test.each([
  ["production logs off", PRODUCTION_LOGS_OFF_RAW_ENV],
  ["test environment", TEST_RAW_ENV],
  ["development traces off", DEVELOPMENT_RAW_ENV],
] as const)(
  "stdout-only mode (%s) completes locally without calling collectors or requiring waitUntil",
  async (_label, rawEnvironment) => {
    const stdoutLines = captureStdout();
    const collectorSpy = vi.fn(
      () => new HttpResponse(null, { status: NO_CONTENT_STATUS_CODE }),
    );
    server.use(
      ...REMOTE_COLLECTOR_URLS.map((url) => mswHttp.post(url, collectorSpy)),
    );

    const { response } = await runInStartEntry(
      new Request(REQUEST_URL),
      (incomingRequest) => {
        const opened = openRequest(incomingRequest, rawEnvironment);
        expect.assert(!(opened instanceof Response));
        opened.finish(OK_STATUS_CODE);
        return new Response("local-only", OK_RESPONSE_INIT);
      },
    );

    await flushMicrotasks();
    expect(await response.text()).toBe("local-only");
    expect(collectorSpy).not.toHaveBeenCalled();
    const records = parseDiagnosticLines(stdoutLines);
    expect(
      records.some((record) => record["event"] === "request.completed"),
    ).toBe(true);
    expect(
      records.some((record) => record["code"] === "TELEMETRY_EXPORT_FAILED"),
    ).toBe(false);
  },
);
