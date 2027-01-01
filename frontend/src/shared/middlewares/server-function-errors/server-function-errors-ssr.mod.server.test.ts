import {
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { createElement } from "react";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";

import {
  BASE_ORIGIN,
  createServerEntryHarness,
  DocumentShell,
  stubTestEnvironment,
} from "#/server-test-helpers.mod.server";
import { INTERNAL_SERVER_ERROR_STATUS_CODE } from "#/shared/constants/http/status-codes/status-codes.mod";
import {
  captureStdout,
  flushMicrotasks,
  parseDiagnosticLines,
  REQUEST_ID_HEADER,
  SAFE_ERROR_MESSAGE,
} from "#/shared/libs/effect/request-runtime-test-helpers.mod.server";

const PLAIN_ERROR_SENTINEL = "SENTINEL_SSR_LOADER_SERVER_FN_ERROR";
const FIRST_RECORD_INDEX = 0;

const PLAIN_ERROR_FRAME_PATTERN =
  /^throwServerFunctionLoaderError src\/shared\/middlewares\/server-function-errors\/server-function-errors-ssr\.mod\.server\.test\.ts:\d+:\d+$/v;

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
});

function throwServerFunctionLoaderError(): never {
  throw new TypeError(PLAIN_ERROR_SENTINEL);
}

test("SSR loader calling a failing server function returns generic 500 and logs exactly one defect in total", async () => {
  stubTestEnvironment();
  const stdoutLines = captureStdout();
  const { call } = harness.registerServerFunction({
    handler: () => throwServerFunctionLoaderError(),
    id: "plain-error-ssr-loader",
    method: "GET",
  });

  const response = await harness.fetchWithRouter(
    new Request(`${BASE_ORIGIN}/`),
    () => {
      const rootRoute = createRootRoute({ component: DocumentShell });
      const indexRoute = createRoute({
        component: () => createElement("div", null, "never"),
        getParentRoute: () => rootRoute,
        loader: async () => call(),
        path: "/",
      });
      return createRouter({ routeTree: rootRoute.addChildren([indexRoute]) });
    },
  );
  await flushMicrotasks();

  expect(response.status).toBe(INTERNAL_SERVER_ERROR_STATUS_CODE);
  const bodyText = await response.text();
  expect(bodyText).toBe(SAFE_ERROR_MESSAGE);
  expect(bodyText).not.toContain(PLAIN_ERROR_SENTINEL);
  const requestId = response.headers.get(REQUEST_ID_HEADER);
  expect.assert(requestId != null);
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
});
