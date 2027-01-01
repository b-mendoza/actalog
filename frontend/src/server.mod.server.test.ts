import {
  createRootRoute,
  createRoute,
  createRouter,
  redirect,
} from "@tanstack/react-router";
import { createElement, Suspense } from "react";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";

import {
  BASE_ORIGIN,
  clearAppEnvironment,
  CLIENT_CLOSED_REQUEST_STATUS_CODE,
  createServerEntryHarness,
  DocumentShell,
  FALLBACK_TEXT,
  SERVER_FN_BASE_PATH,
  SHELL_HEADING_TEXT,
  stubTestEnvironment,
} from "#/server-test-helpers.mod.server";
import {
  FORBIDDEN_STATUS_CODE,
  FOUND_STATUS_CODE,
  OK_STATUS_CODE,
} from "#/shared/constants/http/status-codes/status-codes.mod";
import {
  captureStdout,
  flushMicrotasks,
  FORBIDDEN_BODY,
  parseDiagnosticLines,
  REQUEST_ID_HEADER,
  REQUEST_ID_HEX_PATTERN,
  SAFE_ERROR_MESSAGE,
} from "#/shared/libs/effect/request-runtime-test-helpers.mod.server";

const hoistedServerFunctionBase = vi.hoisted(() => {
  const previous = process.env["TSS_SERVER_FN_BASE"];
  process.env["TSS_SERVER_FN_BASE"] = "/_serverFn/";
  return previous;
});

const ATTACKER_ORIGIN = "https://attacker.invalid";
const SYNTHETIC_RENDER_ERROR_MESSAGE = "Synthetic server render check error";
const REDIRECT_LOCATION = "/moved-target";
const NOT_FOUND_STATUS_CODE = 404;
const FIRST_RECORD_INDEX = 0;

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
  if (hoistedServerFunctionBase == null) {
    delete process.env["TSS_SERVER_FN_BASE"];
  } else {
    process.env["TSS_SERVER_FN_BASE"] = hoistedServerFunctionBase;
  }
});

function ThrowingRenderComponent(): never {
  throw new TypeError(SYNTHETIC_RENDER_ERROR_MESSAGE);
}

test("server entry lets a loader redirect pass through unchanged without defect logs and finishes once", async () => {
  stubTestEnvironment();
  const stdoutLines = captureStdout();
  const redirectLoader = vi.fn<() => Promise<never>>().mockRejectedValue(
    redirect({
      href: REDIRECT_LOCATION,
      statusCode: FOUND_STATUS_CODE,
    }),
  );
  const response = await harness.fetchWithRouter(
    new Request(`${BASE_ORIGIN}/`),
    () => {
      const rootRoute = createRootRoute({ component: DocumentShell });
      const redirectRoute = createRoute({
        component: () => createElement("div", null, "never"),
        getParentRoute: () => rootRoute,
        loader: redirectLoader,
        path: "/",
      });
      return createRouter({
        routeTree: rootRoute.addChildren([redirectRoute]),
      });
    },
  );

  await flushMicrotasks();
  expect(response.status).toBe(FOUND_STATUS_CODE);
  expect(response.headers.get("location")).toContain(REDIRECT_LOCATION);
  const requestId = response.headers.get(REQUEST_ID_HEADER);
  expect.assert(requestId != null);
  expect(requestId).toMatch(REQUEST_ID_HEX_PATTERN);

  const records = parseDiagnosticLines(stdoutLines);
  expect(
    records.filter((record) => record["outcome"] === "defect"),
  ).toStrictEqual([]);
  const completedRequests = records.filter(
    (record) => record["event"] === "request.completed",
  );
  expect(completedRequests).toHaveLength(1);
  expect(completedRequests[FIRST_RECORD_INDEX]).toMatchObject({
    outcome: "ok",
    request_id: requestId,
    status: FOUND_STATUS_CODE,
  });
});

test("server entry lets a server handler thrown not-found Response pass through unchanged without defect logs", async () => {
  stubTestEnvironment();
  const stdoutLines = captureStdout();
  const notFoundHandler = vi
    .fn<() => Promise<never>>()
    .mockRejectedValue(
      new Response("Missing resource", { status: NOT_FOUND_STATUS_CODE }),
    );
  const response = await harness.fetchWithRouter(
    new Request(`${BASE_ORIGIN}/missing`),
    () => {
      const rootRoute = createRootRoute({ component: DocumentShell });
      const missingRoute = createRoute({
        getParentRoute: () => rootRoute,
        path: "/missing",
        server: {
          handlers: {
            GET: notFoundHandler,
          },
        },
      });
      return createRouter({
        routeTree: rootRoute.addChildren([missingRoute]),
      });
    },
  );

  await flushMicrotasks();
  expect(response.status).toBe(NOT_FOUND_STATUS_CODE);
  expect(await response.text()).toBe("Missing resource");
  const requestId = response.headers.get(REQUEST_ID_HEADER);
  expect.assert(requestId != null);
  expect(requestId).toMatch(REQUEST_ID_HEX_PATTERN);

  const records = parseDiagnosticLines(stdoutLines);
  expect(
    records.filter((record) => record["outcome"] === "defect"),
  ).toStrictEqual([]);
  const completedRequests = records.filter(
    (record) => record["event"] === "request.completed",
  );
  expect(completedRequests).toHaveLength(1);
  expect(completedRequests[FIRST_RECORD_INDEX]).toMatchObject({
    outcome: "ok",
    request_id: requestId,
    status: NOT_FOUND_STATUS_CODE,
  });
});

test("server entry finishes mid-loader cancellation once with 499 and logs no defect", async () => {
  stubTestEnvironment();
  const stdoutLines = captureStdout();
  const controller = new AbortController();
  const loaderEntered = Promise.withResolvers<null>();

  const responsePromise = harness.fetchWithRouter(
    new Request(`${BASE_ORIGIN}/`, { signal: controller.signal }),
    () => {
      const rootRoute = createRootRoute({ component: DocumentShell });
      const pendingRoute = createRoute({
        component: () => createElement("div", null, "never"),
        getParentRoute: () => rootRoute,
        async loader() {
          loaderEntered.resolve(null);
          const pending = Promise.withResolvers<never>();
          controller.signal.addEventListener(
            "abort",
            () => {
              pending.reject(new DOMException("Aborted", "AbortError"));
            },
            { once: true },
          );
          return pending.promise;
        },
        path: "/",
      });
      return createRouter({ routeTree: rootRoute.addChildren([pendingRoute]) });
    },
  );

  await loaderEntered.promise;
  controller.abort(new DOMException("Cancelled by client", "AbortError"));
  const response = await responsePromise;
  await flushMicrotasks();

  expect(await response.text()).not.toBe(SAFE_ERROR_MESSAGE);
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

test("server entry keeps React render TypeErrors on platform console without logging an application defect", async () => {
  stubTestEnvironment();
  const stdoutLines = captureStdout();
  const consoleErrorSpy = vi
    .spyOn(console, "error")
    .mockImplementation(() => undefined);

  const response = await harness.fetchWithRouter(
    new Request(`${BASE_ORIGIN}/`),
    () => {
      const rootRoute = createRootRoute({ component: DocumentShell });
      const brokenRenderRoute = createRoute({
        component: () =>
          createElement(
            "main",
            null,
            createElement("h1", null, SHELL_HEADING_TEXT),
            createElement(
              Suspense,
              { fallback: createElement("div", null, FALLBACK_TEXT) },
              createElement(ThrowingRenderComponent),
            ),
          ),
        getParentRoute: () => rootRoute,
        path: "/",
      });
      return createRouter({
        routeTree: rootRoute.addChildren([brokenRenderRoute]),
      });
    },
  );
  await response.text();
  await flushMicrotasks();

  expect(consoleErrorSpy).toHaveBeenCalled();
  const hasLoggedRenderError = consoleErrorSpy.mock.calls.some((call) =>
    call.some(
      (argument) =>
        argument instanceof TypeError &&
        argument.message === SYNTHETIC_RENDER_ERROR_MESSAGE &&
        typeof argument.stack === "string" &&
        argument.stack.includes("ThrowingRenderComponent"),
    ),
  );
  expect(hasLoggedRenderError).toBe(true);

  const records = parseDiagnosticLines(stdoutLines);
  expect(
    records.filter((record) => record["outcome"] === "defect"),
  ).toStrictEqual([]);
});

test.each([
  ["GET server function", "GET", `${BASE_ORIGIN}${SERVER_FN_BASE_PATH}demo`],
  ["unsafe API POST", "POST", `${BASE_ORIGIN}/api/trpc/update`],
  ["unsafe API PUT", "PUT", `${BASE_ORIGIN}/api/trpc/update`],
  ["unsafe API PATCH", "PATCH", `${BASE_ORIGIN}/api/trpc/update`],
  ["unsafe API DELETE", "DELETE", `${BASE_ORIGIN}/api/trpc/update`],
] as const)(
  "server entry rejects cross-origin %s with 403 CSRF_REJECTED before reading app configuration",
  async (_label, method, url) => {
    clearAppEnvironment();
    const stdoutLines = captureStdout();
    const routeExecuted = vi.fn();

    const response = await harness.fetchWithRouter(
      new Request(url, {
        headers: { origin: ATTACKER_ORIGIN },
        method,
      }),
      () => {
        const rootRoute = createRootRoute({ component: DocumentShell });
        const apiRoute = createRoute({
          getParentRoute: () => rootRoute,
          path: "/api/trpc/update",
          server: {
            handlers: {
              DELETE: () => {
                routeExecuted();
                return new Response("must-not-run", { status: OK_STATUS_CODE });
              },
              PATCH: () => {
                routeExecuted();
                return new Response("must-not-run", { status: OK_STATUS_CODE });
              },
              POST: () => {
                routeExecuted();
                return new Response("must-not-run", { status: OK_STATUS_CODE });
              },
              PUT: () => {
                routeExecuted();
                return new Response("must-not-run", { status: OK_STATUS_CODE });
              },
            },
          },
        });
        return createRouter({ routeTree: rootRoute.addChildren([apiRoute]) });
      },
    );

    expect(response.status).toBe(FORBIDDEN_STATUS_CODE);
    expect(await response.text()).toBe(FORBIDDEN_BODY);
    const requestId = response.headers.get(REQUEST_ID_HEADER);
    expect.assert(requestId != null);
    expect(requestId).toMatch(REQUEST_ID_HEX_PATTERN);
    expect(routeExecuted).not.toHaveBeenCalled();

    const records = parseDiagnosticLines(stdoutLines);
    expect(records).toHaveLength(1);
    expect(records[FIRST_RECORD_INDEX]).toMatchObject({
      code: "CSRF_REJECTED",
      request_id: requestId,
      status: FORBIDDEN_STATUS_CODE,
    });
  },
);
