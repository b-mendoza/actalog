import {
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { getGlobalStartContext } from "@tanstack/react-start";
import * as Result from "effect/Result";
import { createElement } from "react";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";

import { getLandingPageData } from "#/domains/landing/landing-page-data.mod.server";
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
  REQUEST_ID_HEX_PATTERN,
  SAFE_ERROR_MESSAGE,
} from "#/shared/libs/effect/request-runtime-test-helpers.mod.server";

const hoistedState = vi.hoisted(() => ({
  contactUrlDefectMessage: undefined as string | undefined,
}));

vi.mock(
  import("#/shared/config/env/environment.mod.server"),
  async (importOriginal) => {
    const original = await importOriginal();
    return {
      ...original,
      decodeEnvironment(raw: unknown) {
        const decoded = original.decodeEnvironment(raw);
        if (
          hoistedState.contactUrlDefectMessage == null ||
          Result.isFailure(decoded)
        ) {
          return decoded;
        }
        const message = hoistedState.contactUrlDefectMessage;
        const poisoned = { ...decoded.success };
        Object.defineProperty(poisoned, "CONTACT_URL", {
          configurable: true,
          enumerable: true,
          get() {
            throw new RangeError(message);
          },
        });
        return Result.succeed(poisoned);
      },
    };
  },
);

const LOADER_ERROR_SENTINEL = "SENTINEL_RAW_LOADER_FAILURE_MESSAGE";
const ROOT_LOADER_ERROR_SENTINEL = "SENTINEL_ROOT_LOADER_FAILURE_MESSAGE";
const CHILD_LOADER_ERROR_SENTINEL = "SENTINEL_CHILD_LOADER_FAILURE_MESSAGE";
const LANDING_DEFECT_SENTINEL = "SENTINEL_LANDING_DATA_DEFECT_MESSAGE";
const TWO_DEFECT_RECORDS = 2;
const FIRST_RECORD_INDEX = 0;
const LOADER_ERROR_FRAME_PATTERN =
  /^throwSyntheticLoaderError src\/server-loader-errors\.mod\.server\.test\.ts:\d+:\d+$/v;
const ROOT_LOADER_ERROR_FRAME_PATTERN =
  /^throwRootLoaderError src\/server-loader-errors\.mod\.server\.test\.ts:\d+:\d+$/v;
const CHILD_LOADER_ERROR_FRAME_PATTERN =
  /^throwChildLoaderError src\/server-loader-errors\.mod\.server\.test\.ts:\d+:\d+$/v;
const LANDING_DATA_FILE_FRAME_PATTERN =
  /src\/domains\/landing\/landing-page-data\.mod\.server\.ts:\d+:\d+$/v;

const harness = createServerEntryHarness();

beforeAll(async () => {
  await harness.install();
});

afterEach(() => {
  hoistedState.contactUrlDefectMessage = undefined;
  harness.clearRouter();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

afterAll(() => {
  harness.uninstall();
});

function throwSyntheticLoaderError(): never {
  throw new TypeError(LOADER_ERROR_SENTINEL);
}

function throwRootLoaderError(): never {
  throw new TypeError(ROOT_LOADER_ERROR_SENTINEL);
}

function throwChildLoaderError(): never {
  throw new RangeError(CHILD_LOADER_ERROR_SENTINEL);
}

test("server entry returns generic 500 and one ssr.loader defect with original source line when a child loader throws", async () => {
  stubTestEnvironment();
  const stdoutLines = captureStdout();
  const response = await harness.fetchWithRouter(
    new Request(`${BASE_ORIGIN}/`),
    () => {
      const rootRoute = createRootRoute({ component: DocumentShell });
      const failingRoute = createRoute({
        component: () => createElement("div", null, "never"),
        getParentRoute: () => rootRoute,
        loader: () => throwSyntheticLoaderError(),
        path: "/",
      });
      return createRouter({ routeTree: rootRoute.addChildren([failingRoute]) });
    },
  );

  await flushMicrotasks();
  expect(response.status).toBe(INTERNAL_SERVER_ERROR_STATUS_CODE);
  const bodyText = await response.text();
  expect(bodyText).toBe(SAFE_ERROR_MESSAGE);
  expect(bodyText).not.toContain(LOADER_ERROR_SENTINEL);
  const requestId = response.headers.get(REQUEST_ID_HEADER);
  expect.assert(requestId != null);
  expect(requestId).toMatch(REQUEST_ID_HEX_PATTERN);
  expect(stdoutLines.join("\n")).not.toContain(LOADER_ERROR_SENTINEL);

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
    operation: "ssr.loader",
    request_id: requestId,
    source: "loader",
  });
  expect(String(defectRecords[FIRST_RECORD_INDEX]?.["frame_0"])).toMatch(
    LOADER_ERROR_FRAME_PATTERN,
  );

  const completedRequests = records.filter(
    (record) => record["event"] === "request.completed",
  );
  expect(completedRequests).toHaveLength(1);
  expect(completedRequests[FIRST_RECORD_INDEX]).toMatchObject({
    outcome: "defect",
    request_id: requestId,
    status: INTERNAL_SERVER_ERROR_STATUS_CODE,
  });
});

test("server entry reports the root loader failure when only the root loader throws", async () => {
  stubTestEnvironment();
  const stdoutLines = captureStdout();
  const response = await harness.fetchWithRouter(
    new Request(`${BASE_ORIGIN}/`),
    () => {
      const rootRoute = createRootRoute({
        component: DocumentShell,
        loader: () => throwRootLoaderError(),
      });
      const childRoute = createRoute({
        component: () => createElement("div", null, "child"),
        getParentRoute: () => rootRoute,
        loader: () => ({ ok: true }),
        path: "/",
      });
      return createRouter({ routeTree: rootRoute.addChildren([childRoute]) });
    },
  );

  await flushMicrotasks();
  expect(response.status).toBe(INTERNAL_SERVER_ERROR_STATUS_CODE);
  expect(await response.text()).toBe(SAFE_ERROR_MESSAGE);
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
    error_class: "TypeError",
    operation: "ssr.loader",
    request_id: requestId,
    source: "loader",
  });
  expect(String(defectRecords[FIRST_RECORD_INDEX]?.["frame_0"])).toMatch(
    ROOT_LOADER_ERROR_FRAME_PATTERN,
  );
});

test("server entry reports both root and child loader server function defects when both fail concurrently", async () => {
  stubTestEnvironment();
  const stdoutLines = captureStdout();
  const rootAction = harness.registerServerFunction({
    handler: () => throwRootLoaderError(),
    id: "root-loader-action",
    method: "GET",
  });
  const childAction = harness.registerServerFunction({
    handler: () => throwChildLoaderError(),
    id: "child-loader-action",
    method: "GET",
  });

  const response = await harness.fetchWithRouter(
    new Request(`${BASE_ORIGIN}/`),
    () => {
      const rootRoute = createRootRoute({
        component: DocumentShell,
        loader: async () => rootAction.call(),
      });
      const childRoute = createRoute({
        component: () => createElement("div", null, "never"),
        getParentRoute: () => rootRoute,
        loader: async () => childAction.call(),
        path: "/",
      });
      return createRouter({ routeTree: rootRoute.addChildren([childRoute]) });
    },
  );

  await flushMicrotasks();
  expect(response.status).toBe(INTERNAL_SERVER_ERROR_STATUS_CODE);
  const bodyText = await response.text();
  expect(bodyText).toBe(SAFE_ERROR_MESSAGE);
  expect(bodyText).not.toContain(ROOT_LOADER_ERROR_SENTINEL);
  expect(bodyText).not.toContain(CHILD_LOADER_ERROR_SENTINEL);
  const requestId = response.headers.get(REQUEST_ID_HEADER);
  expect.assert(requestId != null);

  const records = parseDiagnosticLines(stdoutLines);
  const defectRecords = records.filter(
    (record) =>
      record["event"] === "operation.completed" &&
      record["outcome"] === "defect",
  );
  expect(defectRecords).toHaveLength(TWO_DEFECT_RECORDS);
  const frames = defectRecords.map((record) =>
    typeof record["frame_0"] === "string" ? record["frame_0"] : "",
  );
  expect(
    frames.some((frame) => ROOT_LOADER_ERROR_FRAME_PATTERN.test(frame)),
  ).toBe(true);
  expect(
    frames.some((frame) => CHILD_LOADER_ERROR_FRAME_PATTERN.test(frame)),
  ).toBe(true);
  expect(
    defectRecords.every(
      (record) =>
        record["operation"] === "server.function" &&
        record["request_id"] === requestId,
    ),
  ).toBe(true);
});

test("server entry reports the router-selected root match when root and child throw raw loader errors", async () => {
  stubTestEnvironment();
  const stdoutLines = captureStdout();
  const response = await harness.fetchWithRouter(
    new Request(`${BASE_ORIGIN}/`),
    () => {
      const rootRoute = createRootRoute({
        component: DocumentShell,
        async loader() {
          await Promise.resolve();
          throwRootLoaderError();
        },
      });
      const childRoute = createRoute({
        component: () => createElement("div", null, "never"),
        getParentRoute: () => rootRoute,
        async loader() {
          await Promise.resolve();
          throwChildLoaderError();
        },
        path: "/",
      });
      return createRouter({ routeTree: rootRoute.addChildren([childRoute]) });
    },
  );

  await flushMicrotasks();
  expect(response.status).toBe(INTERNAL_SERVER_ERROR_STATUS_CODE);
  expect(await response.text()).toBe(SAFE_ERROR_MESSAGE);
  const requestId = response.headers.get(REQUEST_ID_HEADER);
  expect.assert(requestId != null);

  const defectRecords = parseDiagnosticLines(stdoutLines).filter(
    (record) =>
      record["event"] === "operation.completed" &&
      record["outcome"] === "defect",
  );
  // TanStack Router's executeServerLane reduces parallel raw loader errors to the shallowest error match.
  expect(defectRecords).toHaveLength(1);
  expect(defectRecords[FIRST_RECORD_INDEX]).toMatchObject({
    error_class: "TypeError",
    operation: "ssr.loader",
    request_id: requestId,
  });
  expect(String(defectRecords[FIRST_RECORD_INDEX]?.["frame_0"])).toMatch(
    ROOT_LOADER_ERROR_FRAME_PATTERN,
  );
});

test("server entry returns generic 500 and only the original landing.data defect when getLandingPageData fails", async () => {
  stubTestEnvironment();
  hoistedState.contactUrlDefectMessage = LANDING_DEFECT_SENTINEL;
  const stdoutLines = captureStdout();
  const response = await harness.fetchWithRouter(
    new Request(`${BASE_ORIGIN}/`),
    () => {
      const rootRoute = createRootRoute({ component: DocumentShell });
      const failingRoute = createRoute({
        component: () => createElement("div", null, "never"),
        getParentRoute: () => rootRoute,
        async loader() {
          const startContext = getGlobalStartContext();
          expect.assert(startContext != null);
          return getLandingPageData(startContext.runtime);
        },
        path: "/",
      });
      return createRouter({ routeTree: rootRoute.addChildren([failingRoute]) });
    },
  );

  await flushMicrotasks();
  expect(response.status).toBe(INTERNAL_SERVER_ERROR_STATUS_CODE);
  const bodyText = await response.text();
  expect(bodyText).toBe(SAFE_ERROR_MESSAGE);
  expect(bodyText).not.toContain(LANDING_DEFECT_SENTINEL);
  const requestId = response.headers.get(REQUEST_ID_HEADER);
  expect.assert(requestId != null);
  expect(stdoutLines.join("\n")).not.toContain(LANDING_DEFECT_SENTINEL);

  const records = parseDiagnosticLines(stdoutLines);
  const defectRecords = records.filter(
    (record) =>
      record["event"] === "operation.completed" &&
      record["outcome"] === "defect",
  );
  expect(defectRecords).toHaveLength(1);
  expect(defectRecords[FIRST_RECORD_INDEX]).toMatchObject({
    code: "UNEXPECTED_DEFECT",
    error_class: "RangeError",
    operation: "landing.data",
    request_id: requestId,
    source: "getLandingPageData",
  });
  const firstDefect = defectRecords[FIRST_RECORD_INDEX];
  const frames = [firstDefect?.["frame_0"], firstDefect?.["frame_1"]].filter(
    (frame): frame is string => typeof frame === "string",
  );
  expect(
    frames.some((frame) => LANDING_DATA_FILE_FRAME_PATTERN.test(frame)),
  ).toBe(true);

  const completedRequests = records.filter(
    (record) => record["event"] === "request.completed",
  );
  expect(completedRequests).toHaveLength(1);
  expect(completedRequests[FIRST_RECORD_INDEX]).toMatchObject({
    outcome: "defect",
    request_id: requestId,
    status: INTERNAL_SERVER_ERROR_STATUS_CODE,
  });
});
