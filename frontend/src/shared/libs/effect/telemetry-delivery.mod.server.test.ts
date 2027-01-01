import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as HttpClientError from "effect/http/HttpClientError";
import * as ProtobufWriter from "effect/protobuf/ProtobufWriter";
import { http as mswHttp, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";

import type { Environment } from "#/shared/config/env/environment.mod.server";
import {
  FOUND_STATUS_CODE,
  NO_CONTENT_STATUS_CODE,
  OK_STATUS_CODE,
  TEMPORARY_REDIRECT_STATUS_CODE,
  UNAUTHORIZED_STATUS_CODE,
} from "#/shared/constants/http/status-codes/status-codes.mod";
import {
  createDiagnostics,
  requestFields,
} from "#/shared/libs/effect/diagnostics.mod.server";
import { serializeBatch } from "#/shared/libs/effect/telemetry.mod.server";

const LOGS_URL = "https://us.i.posthog.com/i/v1/logs";
const TRACES_URL = "http://127.0.0.1:4318/v1/traces";
const TRAP_URL = "https://trap.invalid/steal";
const EXPORT_TIMEOUT_MS = 1000;
const MAX_ACKNOWLEDGEMENT_BYTES = 4096;
const PROTOBUF_PREFIX_BYTES = 3;
const PROTOBUF_SECOND_FIELD = 2;
const RATE_LIMITED_STATUS = 429;
const SERVICE_UNAVAILABLE_STATUS = 503;
const EXPECTED_PULL_COUNT = 2;
const PROJECT_TOKEN = "phc_sentinel_project_token_alpha";
const PARTIAL_ACK_SENTINEL = "SENTINEL_PARTIAL_ACK_MESSAGE_505";
const OK_INIT = { status: OK_STATUS_CODE };
const DEVELOPMENT_ENVIRONMENT = {
  BACKEND_URL: new URL("https://backend.sentinel.invalid/"),
  CONTACT_URL: "mailto:contact@actalog.invalid",
  EARLY_ACCESS_ENDPOINT: "https://sink.sentinel.invalid/hook",
  NODE_ENV: "development" as const,
  PRIVACY_CONTACT_EMAIL: "privacy@actalog.invalid",
  RELEASE_SHA: "0123456789abcdef0123456789abcdef01234567",
  SITE_URL: "https://actalog.invalid",
} satisfies Environment;
const DEVELOPMENT_TRACES_ON = {
  ...DEVELOPMENT_ENVIRONMENT,
  LOCAL_TRACES: "on" as const,
};
const PRODUCTION_ENVIRONMENT = {
  ...DEVELOPMENT_ENVIRONMENT,
  NODE_ENV: "production" as const,
  POSTHOG_PROJECT_TOKEN: PROJECT_TOKEN,
} satisfies Environment;
const server = setupServer();

beforeAll(() => {
  server.listen({ onUnhandledFrame: "error" });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  server.resetHandlers();
});
afterAll(() => {
  server.close();
});

type ExportMode = "development" | "production";
type ResponsePhase = "body" | "delayed" | "headers";
type ResponseBody = string | Uint8Array<ArrayBuffer> | null;

function createMinimalEvents(mode: ExportMode) {
  vi.spyOn(process.stdout, "write").mockImplementation(() => true);
  const { RELEASE_SHA, SITE_URL } = DEVELOPMENT_ENVIRONMENT;
  const request = new Request(SITE_URL);
  const fields = requestFields(request, { NODE_ENV: mode, RELEASE_SHA }, "b");
  const diagnostics = createDiagnostics(fields, mode);
  diagnostics.complete(OK_STATUS_CODE);
  return diagnostics.drain();
}

async function runExport(environment: Environment, mode: ExportMode) {
  return Effect.runPromiseExit(
    serializeBatch(environment, createMinimalEvents(mode)),
  );
}

const runLogsExport = async () =>
  runExport(PRODUCTION_ENVIRONMENT, "production");

function replyLogs(body: ResponseBody, init: ResponseInit = OK_INIT) {
  const handler = vi.fn(() => new HttpResponse(body, init));
  server.use(mswHttp.post(LOGS_URL, handler));
  return handler;
}

function extractTypedFailure<A, E>(exit: Exit.Exit<A, E>): E {
  expect.assert(Exit.isFailure(exit) && !Cause.hasDies(exit.cause));
  const found = Cause.findErrorOption(exit.cause);
  expect.assert(found._tag === "Some");
  return found.value;
}

function extractHttpReason<A, E>(exit: Exit.Exit<A, E>) {
  const error = extractTypedFailure(exit);
  expect.assert(HttpClientError.isHttpClientError(error));
  return error.reason;
}

function buildPartialAck(rejected: number, message: string) {
  const { Len, Varint } = ProtobufWriter.WireType;
  const sub = ProtobufWriter.make().tag(1, Len).fork();
  if (rejected > 0) sub.tag(1, Varint).int64(rejected);
  if (message !== "") sub.tag(PROTOBUF_SECOND_FIELD, Len).string(message);
  return new Uint8Array(sub.join().finish());
}

function buildSizedAck(size: number) {
  const raw = ProtobufWriter.make()
    .tag(PROTOBUF_SECOND_FIELD, ProtobufWriter.WireType.Len)
    .bytes(new Uint8Array(size - PROTOBUF_PREFIX_BYTES))
    .finish();
  expect(raw).toHaveLength(size);
  return new Uint8Array(raw);
}

function stubFetch(respond: (signal?: AbortSignal) => Promise<Response>) {
  const signals: Array<AbortSignal | undefined> = [];
  const fetchMock = vi.fn<typeof fetch>(async (_input, init) => {
    signals.push(init?.signal ?? undefined);
    return respond(init?.signal ?? undefined);
  });
  vi.stubGlobal("fetch", fetchMock);
  return { fetchMock, signals };
}

function stubChunkedAck(payload: Uint8Array, extraChunk?: Uint8Array) {
  const head = payload.subarray(0, MAX_ACKNOWLEDGEMENT_BYTES - 1);
  const tail = payload.subarray(MAX_ACKNOWLEDGEMENT_BYTES - 1);
  const chunks = extraChunk == null ? [head, tail] : [head, tail, extraChunk];
  let pullCount = 0;
  const pull = (controller: ReadableStreamDefaultController<Uint8Array>) => {
    const nextChunk = chunks[pullCount];
    pullCount += 1;
    if (nextChunk == null) controller.close();
    else controller.enqueue(nextChunk);
  };
  const stub = stubFetch(async () => {
    await Promise.resolve();
    const queue = new CountQueuingStrategy({ highWaterMark: 0 });
    return new Response(new ReadableStream({ pull }, queue), OK_INIT);
  });
  return { ...stub, getPullCount: () => pullCount };
}

async function createTimedResponse(phase: ResponsePhase, signal?: AbortSignal) {
  const deferred = Promise.withResolvers<Response>();
  if (phase === "delayed") {
    const okResponse = new Response(null, { status: NO_CONTENT_STATUS_CODE });
    setTimeout(deferred.resolve, EXPORT_TIMEOUT_MS - 1, okResponse);
    return deferred.promise;
  }
  signal?.addEventListener("abort", deferred.reject, { once: true });
  if (phase === "headers") return deferred.promise;
  const pull = async () => {
    await deferred.promise;
  };
  return new Response(new ReadableStream({ pull }), OK_INIT);
}

test.each([FOUND_STATUS_CODE, TEMPORARY_REDIRECT_STATUS_CODE] as const)(
  "refuses HTTP %i redirects without following or forwarding bearer auth",
  async (status) => {
    const trapHandler = vi.fn(() => HttpResponse.text("stolen"));
    const logsHandler = replyLogs(null, {
      headers: { location: TRAP_URL },
      status,
    });
    server.use(mswHttp.all(TRAP_URL, trapHandler));
    expect(extractHttpReason(await runLogsExport())._tag).toBe(
      "TransportError",
    );
    expect(logsHandler).toHaveBeenCalledTimes(1);
    expect(trapHandler).not.toHaveBeenCalled();
  },
);

test.each([
  ["204 No Content", NO_CONTENT_STATUS_CODE, null],
  ["200 empty body", OK_STATUS_CODE, new Uint8Array()],
  ["200 empty protobuf", OK_STATUS_CODE, buildPartialAck(0, "")],
] as const)(
  "accepts a %s acknowledgement in a single attempt",
  async (_caseLabel, status, body) => {
    const handler = replyLogs(body, { status });
    expect(await runLogsExport()).toStrictEqual(Exit.succeed(undefined));
    expect(handler).toHaveBeenCalledTimes(1);
  },
);

test.each([
  UNAUTHORIZED_STATUS_CODE,
  RATE_LIMITED_STATUS,
  SERVICE_UNAVAILABLE_STATUS,
] as const)(
  "fails once with StatusCodeError on logs HTTP %i",
  async (status) => {
    const handler = replyLogs("rejected", { status });
    const reason = extractHttpReason(await runLogsExport());
    expect.assert(reason._tag === "StatusCodeError");
    expect(reason.response.status).toBe(status);
    expect(handler).toHaveBeenCalledTimes(1);
  },
);

test("fails once with StatusCodeError on traces HTTP 503", async () => {
  const handler = vi.fn(
    () =>
      new HttpResponse("unavailable", { status: SERVICE_UNAVAILABLE_STATUS }),
  );
  server.use(mswHttp.post(TRACES_URL, handler));
  const reason = extractHttpReason(
    await runExport(DEVELOPMENT_TRACES_ON, "development"),
  );
  expect.assert(reason._tag === "StatusCodeError");
  expect(reason.response.status).toBe(SERVICE_UNAVAILABLE_STATUS);
  expect(handler).toHaveBeenCalledTimes(1);
});

test("fails once with TransportError when the collector refuses connections", async () => {
  const handler = vi.fn(() => HttpResponse.error());
  server.use(mswHttp.post(TRACES_URL, handler));
  const exit = await runExport(DEVELOPMENT_TRACES_ON, "development");
  expect(extractHttpReason(exit)._tag).toBe("TransportError");
  expect(handler).toHaveBeenCalledTimes(1);
});

test.each([
  ["rejected count > 0", 1, ""],
  ["non-empty error message", 0, PARTIAL_ACK_SENTINEL],
] as const)(
  "fails once with partial on %s without logging the collector message",
  async (_caseLabel, rejected, message) => {
    const events = createMinimalEvents("production");
    const stdioSpies = [process.stdout, process.stderr].map((stream) =>
      vi.spyOn(stream, "write").mockImplementation(() => true),
    );
    const consoleSpies = [
      vi.spyOn(console, "error").mockImplementation(() => undefined),
      vi.spyOn(console, "warn").mockImplementation(() => undefined),
      vi.spyOn(console, "log").mockImplementation(() => undefined),
      vi.spyOn(console, "info").mockImplementation(() => undefined),
      vi.spyOn(console, "debug").mockImplementation(() => undefined),
    ];
    const handler = replyLogs(buildPartialAck(rejected, message));
    const exit = await Effect.runPromiseExit(
      serializeBatch(PRODUCTION_ENVIRONMENT, events),
    );
    expect(extractTypedFailure(exit)).toBe("partial");
    expect(handler).toHaveBeenCalledTimes(1);
    const output = JSON.stringify([
      ...stdioSpies.flatMap((spy) => spy.mock.calls),
      ...consoleSpies.flatMap((spy) => spy.mock.calls),
    ]);
    expect(output).not.toContain(PARTIAL_ACK_SENTINEL);
  },
);

test.each([
  ["field-zero tag", new Uint8Array([1])],
  ["invalid wire type", new TextEncoder().encode("not-protobuf")],
] as const)(
  "fails once with UnknownError on malformed %s acknowledgement",
  async (_caseLabel, body) => {
    const handler = replyLogs(body);
    const error = extractTypedFailure(await runLogsExport());
    expect(Cause.isUnknownError(error)).toBe(true);
    expect(handler).toHaveBeenCalledTimes(1);
  },
);

test("fails once with UnknownError when the acknowledgement stream errors after the 200 header", async () => {
  const { fetchMock } = stubFetch(async () => {
    await Promise.resolve();
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        controller.error(new Error("stream reset after headers"));
      },
    });
    return new Response(stream, OK_INIT);
  });
  const error = extractTypedFailure(await runLogsExport());
  expect(Cause.isUnknownError(error)).toBe(true);
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

test.each(["single response", "two chunks"] as const)(
  "accepts an exact 4096-byte protobuf acknowledgement delivered as %s",
  async (deliveryMode) => {
    const payload = buildSizedAck(MAX_ACKNOWLEDGEMENT_BYTES);
    const spy =
      deliveryMode === "single response"
        ? replyLogs(payload)
        : stubChunkedAck(payload).fetchMock;
    expect.assert(Exit.isSuccess(await runLogsExport()));
    expect(spy).toHaveBeenCalledTimes(1);
  },
);

test("rejects a 4097-byte acknowledgement before copying, aborts the scope, and stops pulling chunks", async () => {
  const stub = stubChunkedAck(
    buildSizedAck(MAX_ACKNOWLEDGEMENT_BYTES + 1),
    new Uint8Array([1]),
  );
  const error = extractTypedFailure(await runLogsExport());
  expect(Cause.isUnknownError(error)).toBe(true);
  expect(stub.fetchMock).toHaveBeenCalledTimes(1);
  expect(stub.signals[0]?.aborted).toBe(true);
  expect(stub.getPullCount()).toBe(EXPECTED_PULL_COUNT);
});

test("succeeds when the collector responds at 999 ms under the 1000 ms limit", async () => {
  vi.useFakeTimers();
  const { fetchMock } = stubFetch(async () => createTimedResponse("delayed"));
  const pending = runLogsExport();
  await vi.advanceTimersByTimeAsync(EXPORT_TIMEOUT_MS - 1);
  expect.assert(Exit.isSuccess(await pending));
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

test.each(["headers", "body"] as const)(
  "times out stalled %s at exactly 1000 ms, aborts the request, and never retries",
  async (stalledPhase) => {
    vi.useFakeTimers();
    const { fetchMock, signals } = stubFetch(async (signal) =>
      createTimedResponse(stalledPhase, signal),
    );
    const settled = vi.fn();
    const pending = runLogsExport();
    void pending.then(settled);
    await vi.advanceTimersByTimeAsync(EXPORT_TIMEOUT_MS - 1);
    expect(settled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(settled).toHaveBeenCalledTimes(1);
    const error = extractTypedFailure(await pending);
    expect(Cause.isTimeoutError(error)).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(signals[0]?.aborted).toBe(true);
  },
);
