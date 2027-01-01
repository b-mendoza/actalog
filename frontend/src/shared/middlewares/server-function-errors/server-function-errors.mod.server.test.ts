import {
  createRootRoute,
  createRouter,
  notFound,
  redirect,
} from "@tanstack/react-router";
import { getGlobalStartContext } from "@tanstack/react-start";
import * as Effect from "effect/Effect";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";

import {
  BASE_ORIGIN,
  CLIENT_CLOSED_REQUEST_STATUS_CODE,
  createServerEntryHarness,
  DocumentShell,
  stubTestEnvironment,
} from "#/server-test-helpers.mod.server";
import {
  FOUND_STATUS_CODE,
  GONE_STATUS_CODE,
  OK_STATUS_CODE,
} from "#/shared/constants/http/status-codes/status-codes.mod";
import { failure } from "#/shared/libs/effect/failure.mod.server";
import {
  captureStdout,
  flushMicrotasks,
  parseDiagnosticLines,
  REQUEST_ID_HEADER,
  REQUEST_ID_HEX_PATTERN,
  SAFE_ERROR_MESSAGE,
} from "#/shared/libs/effect/request-runtime-test-helpers.mod.server";

const hoistedResolver = await vi.hoisted(async () => {
  const { registerHooks } = await import("node:module");
  const previousBase = process.env["TSS_SERVER_FN_BASE"];
  process.env["TSS_SERVER_FN_BASE"] = "/_serverFn/";
  const bridgeKey = "actalog.test.tanstackStartBridge";
  const resolverUrl = "virtual-tanstack-test:///server-fn-resolver";
  const hooks = registerHooks({
    load(url, context, nextLoad) {
      return url === resolverUrl
        ? {
            format: "module",
            shortCircuit: true,
            source: `export async function getServerFnById(id) { return globalThis[Symbol.for(${JSON.stringify(bridgeKey)})].getServerFnById(id); }`,
          }
        : nextLoad(url, context);
    },
    resolve(specifier, context, nextResolve) {
      return specifier === "#tanstack-start-server-fn-resolver"
        ? { shortCircuit: true, url: resolverUrl }
        : nextResolve(specifier, context);
    },
  });
  return { hooks, previousBase };
});

const PLAIN_ERROR_SENTINEL = "SENTINEL_PLAIN_SERVER_FN_ERROR";
const EXECUTOR_DEFECT_SENTINEL = "SENTINEL_SERVER_FN_EXECUTOR_DEFECT";
const VALIDATOR_ERROR_SENTINEL = "SENTINEL_SERVER_FN_VALIDATOR_ERROR";
const TRANSLATED_PUBLIC_MESSAGE = "Public runtime translated error";
const GONE_BODY = "Resource permanently removed";
const REDIRECT_PATH = "/redirected-after-action";
const CANCELLED_REASON = "browser cancelled server function";
const FIRST_RECORD_INDEX = 0;

const PLAIN_ERROR_FRAME_PATTERN =
  /^throwPlainServerFunctionError src\/shared\/middlewares\/server-function-errors\/server-function-errors\.mod\.server\.test\.ts:\d+:\d+$/v;
const VALIDATOR_ERROR_FRAME_PATTERN =
  /^rejectInvalidServerFunctionInput src\/shared\/middlewares\/server-function-errors\/server-function-errors\.mod\.server\.test\.ts:\d+:\d+$/v;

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
  hoistedResolver.hooks.deregister();
  if (hoistedResolver.previousBase == null) {
    delete process.env["TSS_SERVER_FN_BASE"];
  } else {
    process.env["TSS_SERVER_FN_BASE"] = hoistedResolver.previousBase;
  }
});

function throwPlainServerFunctionError(): never {
  throw new TypeError(PLAIN_ERROR_SENTINEL);
}

function throwExecutorDefect(): never {
  throw new RangeError(EXECUTOR_DEFECT_SENTINEL);
}

function rejectInvalidServerFunctionInput(): never {
  throw new Error(VALIDATOR_ERROR_SENTINEL);
}

function createBrowserServerFunctionRequest(
  url: string,
  signal?: AbortSignal,
): Request {
  return new Request(url, {
    headers: {
      origin: BASE_ORIGIN,
      "x-tsr-serverfn": "true",
    },
    method: "POST",
    ...(signal != null && { signal }),
  });
}

test("browser server function call with plain Error hides original message and cause, and logs one server.function defect", async () => {
  stubTestEnvironment();
  const stdoutLines = captureStdout();
  const { url } = harness.registerServerFunction({
    handler: () => throwPlainServerFunctionError(),
    id: "plain-error-browser",
    method: "POST",
  });

  const response = await harness.fetchServerFunction(
    createBrowserServerFunctionRequest(url),
  );
  await flushMicrotasks();

  expect(response.status).toBe(OK_STATUS_CODE);
  expect(response.headers.get("x-tss-serialized")).toBe("true");
  const requestId = response.headers.get(REQUEST_ID_HEADER);
  expect.assert(requestId != null);
  expect(requestId).toMatch(REQUEST_ID_HEX_PATTERN);

  const bodyText = await response.text();
  expect(bodyText).toContain(SAFE_ERROR_MESSAGE);
  expect(bodyText).not.toContain(PLAIN_ERROR_SENTINEL);
  expect(bodyText).not.toContain("cause");
  expect(stdoutLines.join("\n")).not.toContain(PLAIN_ERROR_SENTINEL);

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
    operation: "server.function",
    request_id: requestId,
    source: "serverFunctionErrorsMiddleware",
  });
  expect(String(defectRecords[FIRST_RECORD_INDEX]?.["frame_0"])).toMatch(
    PLAIN_ERROR_FRAME_PATTERN,
  );

  const completedRequests = records.filter(
    (record) => record["event"] === "request.completed",
  );
  expect(completedRequests).toHaveLength(1);
  expect(completedRequests[FIRST_RECORD_INDEX]).toMatchObject({
    outcome: "defect",
    request_id: requestId,
    status: OK_STATUS_CODE,
  });
});

test("browser server function call with executor defect logs only the original runtime defect", async () => {
  stubTestEnvironment();
  const stdoutLines = captureStdout();
  const { url } = harness.registerServerFunction({
    async handler() {
      const startContext = getGlobalStartContext();
      expect.assert(startContext != null);
      return startContext.runtime.run(
        "landing.data",
        Effect.sync(throwExecutorDefect),
      );
    },
    id: "executor-defect-browser",
    method: "POST",
  });

  const response = await harness.fetchServerFunction(
    createBrowserServerFunctionRequest(url),
  );
  await flushMicrotasks();

  const bodyText = await response.text();
  expect(bodyText).toContain(SAFE_ERROR_MESSAGE);
  expect(bodyText).not.toContain(EXECUTOR_DEFECT_SENTINEL);
  const requestId = response.headers.get(REQUEST_ID_HEADER);
  expect.assert(requestId != null);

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
});

test("browser server function call passes a runtime-reported translated rejection through unchanged", async () => {
  stubTestEnvironment();
  const stdoutLines = captureStdout();
  const upstreamFailure = failure(
    "EARLY_ACCESS_STATUS",
    new Error("upstream 503"),
  );
  const { url } = harness.registerServerFunction({
    async handler() {
      const startContext = getGlobalStartContext();
      expect.assert(startContext != null);
      return startContext.runtime.run(
        "early_access.store",
        Effect.fail(upstreamFailure),
        {
          toRejection: () => new Error(TRANSLATED_PUBLIC_MESSAGE),
        },
      );
    },
    id: "translated-rejection-browser",
    method: "POST",
  });

  const response = await harness.fetchServerFunction(
    createBrowserServerFunctionRequest(url),
  );
  await flushMicrotasks();

  const bodyText = await response.text();
  expect(bodyText).toContain(TRANSLATED_PUBLIC_MESSAGE);
  expect(bodyText).not.toContain(SAFE_ERROR_MESSAGE);
  const defectRecords = parseDiagnosticLines(stdoutLines).filter(
    (record) => record["outcome"] === "defect",
  );
  expect(defectRecords).toStrictEqual([]);
});

test("browser server function call with validator error hides raw message and logs one server.function defect", async () => {
  stubTestEnvironment();
  const stdoutLines = captureStdout();
  const { url } = harness.registerServerFunction({
    handler: () => "never-reached",
    id: "validator-error-browser",
    method: "POST",
    validator: () => rejectInvalidServerFunctionInput(),
  });

  const response = await harness.fetchServerFunction(
    createBrowserServerFunctionRequest(url),
  );
  await flushMicrotasks();

  expect(response.status).toBe(OK_STATUS_CODE);
  const bodyText = await response.text();
  expect(bodyText).toContain(SAFE_ERROR_MESSAGE);
  expect(bodyText).not.toContain(VALIDATOR_ERROR_SENTINEL);
  const requestId = response.headers.get(REQUEST_ID_HEADER);
  expect.assert(requestId != null);
  expect(stdoutLines.join("\n")).not.toContain(VALIDATOR_ERROR_SENTINEL);

  const records = parseDiagnosticLines(stdoutLines);
  const defectRecords = records.filter(
    (record) =>
      record["event"] === "operation.completed" &&
      record["outcome"] === "defect",
  );
  expect(defectRecords).toHaveLength(1);
  expect(defectRecords[FIRST_RECORD_INDEX]).toMatchObject({
    code: "UNEXPECTED_DEFECT",
    error_class: "Error",
    operation: "server.function",
    request_id: requestId,
    source: "serverFunctionErrorsMiddleware",
  });
  expect(String(defectRecords[FIRST_RECORD_INDEX]?.["frame_0"])).toMatch(
    VALIDATOR_ERROR_FRAME_PATTERN,
  );
});

test("browser server function call passes a thrown Response through unchanged without logging a defect", async () => {
  stubTestEnvironment();
  const stdoutLines = captureStdout();
  const thrownGone = vi
    .fn<() => Promise<never>>()
    .mockRejectedValue(new Response(GONE_BODY, { status: GONE_STATUS_CODE }));
  const { url } = harness.registerServerFunction({
    handler: thrownGone,
    id: "thrown-response-browser",
    method: "POST",
  });

  const response = await harness.fetchServerFunction(
    createBrowserServerFunctionRequest(url),
  );
  await flushMicrotasks();

  expect(response.status).toBe(GONE_STATUS_CODE);
  expect(response.headers.get("x-tss-raw")).toBe("thrown");
  expect(await response.text()).toBe(GONE_BODY);

  const records = parseDiagnosticLines(stdoutLines);
  expect(
    records.filter((record) => record["outcome"] === "defect"),
  ).toStrictEqual([]);
});

test("browser server function call passes a redirect through unchanged without logging a defect", async () => {
  stubTestEnvironment();
  const stdoutLines = captureStdout();
  const thrownRedirect = vi.fn<() => Promise<never>>().mockRejectedValue(
    redirect({
      href: REDIRECT_PATH,
      statusCode: FOUND_STATUS_CODE,
    }),
  );
  const { url } = harness.registerServerFunction({
    handler: thrownRedirect,
    id: "redirect-browser",
    method: "POST",
  });

  const response = await harness.fetchWithRouter(
    createBrowserServerFunctionRequest(url),
    () => {
      const rootRoute = createRootRoute({ component: DocumentShell });
      return createRouter({ routeTree: rootRoute });
    },
  );
  await flushMicrotasks();

  const bodyText = await response.text();
  expect(bodyText).toContain(REDIRECT_PATH);
  expect(bodyText).not.toContain(SAFE_ERROR_MESSAGE);

  const records = parseDiagnosticLines(stdoutLines);
  expect(
    records.filter((record) => record["outcome"] === "defect"),
  ).toStrictEqual([]);
});

test("browser server function call passes a not-found object through unchanged without logging a defect", async () => {
  stubTestEnvironment();
  const stdoutLines = captureStdout();
  const { url } = harness.registerServerFunction({
    handler() {
      throw notFound({ data: { missingItem: true } });
    },
    id: "not-found-browser",
    method: "POST",
  });

  const response = await harness.fetchServerFunction(
    createBrowserServerFunctionRequest(url),
  );
  await flushMicrotasks();

  const bodyText = await response.text();
  expect(bodyText).toContain("isNotFound");
  expect(bodyText).toContain("missingItem");
  expect(bodyText).not.toContain(SAFE_ERROR_MESSAGE);

  const records = parseDiagnosticLines(stdoutLines);
  expect(
    records.filter((record) => record["outcome"] === "defect"),
  ).toStrictEqual([]);
});

test("browser server function call passes aborted rejection through without logging a defect and finishes with 499", async () => {
  stubTestEnvironment();
  const stdoutLines = captureStdout();
  const controller = new AbortController();
  const enteredHandler = Promise.withResolvers<null>();
  const abortError = new DOMException(CANCELLED_REASON, "AbortError");
  const { url } = harness.registerServerFunction({
    async handler() {
      enteredHandler.resolve(null);
      const pending = Promise.withResolvers<never>();
      controller.signal.addEventListener(
        "abort",
        () => {
          pending.reject(abortError);
        },
        { once: true },
      );
      return pending.promise;
    },
    id: "aborted-browser",
    method: "POST",
  });

  const responsePromise = harness.fetchServerFunction(
    createBrowserServerFunctionRequest(url, controller.signal),
  );
  await enteredHandler.promise;
  controller.abort(abortError);
  await responsePromise;
  await flushMicrotasks();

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
