import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import type { HttpResponseResolver } from "msw";
import { http as mswHttp, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";

import {
  decodeTrpcErrorPayload,
  filterOperationCompleted,
  FIRST_RECORD_INDEX,
  SINGLE_CALL_COUNT,
  TRPC_HEALTH_URL,
} from "#/domains/products/products-router-test-helpers.mod.server";
import { Route as TrpcRoute } from "#/routes/api/trpc.$";
import { BASE_ORIGIN } from "#/server-test-helpers.mod.server";
import {
  INTERNAL_SERVER_ERROR_STATUS_CODE,
  NO_CONTENT_STATUS_CODE,
} from "#/shared/constants/http/status-codes/status-codes.mod";
import { openRequest } from "#/shared/libs/effect/request-runtime.mod.server";
import {
  attachWaitUntil,
  captureStdout,
  createWaitUntilRecorder,
  decodeExportedLogRecords,
  DEVELOPMENT_RAW_ENV,
  flushMicrotasks,
  parseDiagnosticLines,
  POSTHOG_LOGS_URL,
  PRODUCTION_RAW_ENV,
  runInStartEntry,
  SAFE_ERROR_MESSAGE,
} from "#/shared/libs/effect/request-runtime-test-helpers.mod.server";
import {
  createTRPCRequestContext,
  createTRPCRouter,
  publicProcedure,
} from "#/shared/libs/trpc/utils/initializer/initializer.mod.server";

const TRPC_ENDPOINT = "/api/trpc";
const CONTEXT_DEFECT_SENTINEL = "SENTINEL_TRPC_CONTEXT_BUG";
const SERIALIZER_DEFECT_SENTINEL = "SENTINEL_TRPC_SERIALIZER_BUG";
const FIRST_SIGNAL_READ_INDEX = 1;
const SIGNAL_THROW_READ_INDEX = 2;
const JSONL_ACCEPT_HEADER = "application/jsonl";
const JSON_POST_HEADERS = {
  "content-type": "application/json",
  origin: BASE_ORIGIN,
} as const;
const EMPTY_JSON_BODY = "{}";
const CONTEXT_FRAME_PATTERN =
  /^throwContextDefect src\/domains\/products\/products-router-defects\.mod\.server\.test\.ts:\d+:\d+$/v;
const SERIALIZER_FRAME_PATTERN =
  /^throwSerializerDefect src\/domains\/products\/products-router-defects\.mod\.server\.test\.ts:\d+:\d+$/v;

const server = setupServer();

beforeAll(() => {
  server.listen({ onUnhandledFrame: "error" });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  server.resetHandlers();
});

afterAll(() => {
  server.close();
});

function throwContextDefect(): never {
  throw new TypeError(CONTEXT_DEFECT_SENTINEL);
}

function throwSerializerDefect(): never {
  throw new TypeError(SERIALIZER_DEFECT_SENTINEL);
}

function createDefectHttpRouter() {
  return createTRPCRouter({
    serializerBug: publicProcedure.query(() => ({
      get status(): string {
        return throwSerializerDefect();
      },
    })),
  });
}

test.each(["GET", "POST"] as const)(
  "HTTP %s failure through trpc.$.ts returns INTERNAL_SERVER_ERROR with generic message, strips stack in development, and logs one trpc UNEXPECTED_DEFECT with original source line",
  async (method) => {
    const stdoutLines = captureStdout();
    const trpcHandlers = TrpcRoute.options.server?.handlers;
    const controller = new AbortController();
    let signalReadCount = 0;
    const requestWithDefect = new Request(
      TRPC_HEALTH_URL,
      method === "POST"
        ? {
            body: EMPTY_JSON_BODY,
            headers: JSON_POST_HEADERS,
            method,
            signal: controller.signal,
          }
        : { method, signal: controller.signal },
    );
    const throwOnRead =
      method === "GET" ? SIGNAL_THROW_READ_INDEX : FIRST_SIGNAL_READ_INDEX;
    Object.defineProperty(requestWithDefect, "signal", {
      configurable: true,
      get() {
        signalReadCount += 1;
        return signalReadCount === throwOnRead
          ? throwContextDefect()
          : controller.signal;
      },
    });

    const { requestIdHeader, response } = await runInStartEntry(
      requestWithDefect,
      async (incomingRequest) => {
        const opened = openRequest(incomingRequest, DEVELOPMENT_RAW_ENV);
        expect.assert(!(opened instanceof Response));
        expect.assert(
          typeof trpcHandlers === "object" &&
            typeof trpcHandlers.GET === "function" &&
            typeof trpcHandlers.POST === "function",
        );
        const handlerContext = {
          context: { runtime: opened.runtime },
          next: vi.fn(),
          params: { _splat: "products.getMessage" },
          pathname: "/api/trpc/$" as const,
          request: incomingRequest,
        };
        const result = await (method === "GET"
          ? trpcHandlers.GET(handlerContext)
          : trpcHandlers.POST(handlerContext));
        expect.assert(result instanceof Response);
        opened.finish(result.status);
        return result;
      },
    );
    await flushMicrotasks();

    expect(response.status).toBe(INTERNAL_SERVER_ERROR_STATUS_CODE);
    const bodyText = await response.text();
    expect(bodyText).not.toContain(CONTEXT_DEFECT_SENTINEL);
    expect(bodyText).not.toContain("stack");
    expect(bodyText).not.toContain(
      "products-router-defects.mod.server.test.ts",
    );
    const errorPayload = decodeTrpcErrorPayload(bodyText);
    expect(errorPayload.message).toBe(SAFE_ERROR_MESSAGE);
    expect(errorPayload.data["code"]).toBe("INTERNAL_SERVER_ERROR");
    expect(errorPayload.data["httpStatus"]).toBe(
      INTERNAL_SERVER_ERROR_STATUS_CODE,
    );
    expect("stack" in errorPayload.data).toBe(false);

    expect(stdoutLines.join("\n")).not.toContain(CONTEXT_DEFECT_SENTINEL);
    const records = parseDiagnosticLines(stdoutLines);
    const defectRecords = filterOperationCompleted(records, "defect");
    expect(defectRecords).toHaveLength(SINGLE_CALL_COUNT);
    expect(defectRecords[FIRST_RECORD_INDEX]).toMatchObject({
      code: "UNEXPECTED_DEFECT",
      error_class: "TypeError",
      operation: "trpc",
      outcome: "defect",
      request_id: requestIdHeader,
      source: "trpcRequestHandler",
    });
    expect(String(defectRecords[FIRST_RECORD_INDEX]?.["frame_0"])).toMatch(
      CONTEXT_FRAME_PATTERN,
    );
  },
);

test("HTTP JSONL streaming serializer defect after response headers is reported once and exported via waitUntil", async () => {
  captureStdout();
  const exportedRecords: Array<Record<string, string>> = [];
  const exportHandler = vi.fn<HttpResponseResolver>(async ({ request }) => {
    const bytes = new Uint8Array(await request.arrayBuffer());
    exportedRecords.push(...decodeExportedLogRecords(bytes));
    return new HttpResponse(null, { status: NO_CONTENT_STATUS_CODE });
  });
  server.use(mswHttp.post(POSTHOG_LOGS_URL, exportHandler));

  const defectRouter = createDefectHttpRouter();
  const recorder = createWaitUntilRecorder();
  const streamingRequest = attachWaitUntil(
    new Request(`${BASE_ORIGIN}/api/trpc/serializerBug?batch=1`, {
      headers: { accept: JSONL_ACCEPT_HEADER },
    }),
    recorder.waitUntil,
  );

  const { requestIdHeader, response } = await runInStartEntry(
    streamingRequest,
    async (incomingRequest) => {
      const opened = openRequest(incomingRequest, PRODUCTION_RAW_ENV);
      expect.assert(!(opened instanceof Response));
      const result = await fetchRequestHandler({
        createContext: () =>
          createTRPCRequestContext(incomingRequest, opened.runtime),
        endpoint: TRPC_ENDPOINT,
        onError({ error }) {
          if (
            error.code === "INTERNAL_SERVER_ERROR" &&
            !incomingRequest.signal.aborted
          ) {
            opened.runtime.report("trpc", error.cause ?? error);
          }
        },
        req: incomingRequest,
        router: defectRouter,
      });
      opened.finish(result.status);
      return result;
    },
  );

  const bodyText = await response.text();
  await recorder.settle();

  expect(bodyText).not.toContain(SERIALIZER_DEFECT_SENTINEL);
  expect(bodyText).not.toContain("stack");
  const exportedDefects = exportedRecords.filter(
    (record) =>
      record["event"] === "operation.completed" &&
      record["outcome"] === "defect",
  );
  expect(exportedDefects).toHaveLength(SINGLE_CALL_COUNT);
  expect(exportedDefects[FIRST_RECORD_INDEX]).toMatchObject({
    code: "UNEXPECTED_DEFECT",
    error_class: "TypeError",
    operation: "trpc",
    request_id: requestIdHeader,
  });
  expect(String(exportedDefects[FIRST_RECORD_INDEX]?.["frame_0"])).toMatch(
    SERIALIZER_FRAME_PATTERN,
  );
});
