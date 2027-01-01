import {
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { getGlobalStartContext } from "@tanstack/react-start";
import { parse } from "devalue";
import { expect, vi } from "vitest";

import type { MessageResponse } from "#/domains/products/products-router.mod.server";
import { Route as TrpcRoute } from "#/routes/api/trpc.$";
import { BASE_ORIGIN, DocumentShell } from "#/server-test-helpers.mod.server";
import {
  INTERNAL_SERVER_ERROR_STATUS_CODE,
  OK_STATUS_CODE,
} from "#/shared/constants/http/status-codes/status-codes.mod";
import type { RequestRuntime } from "#/shared/libs/effect/request-runtime.mod.server";
import { openRequest } from "#/shared/libs/effect/request-runtime.mod.server";
import {
  flushMicrotasks,
  OK_RESPONSE_INIT,
  runInStartEntry,
  SERVICE_UNAVAILABLE_STATUS_CODE,
  SESSION_A,
  TEST_RAW_ENV,
} from "#/shared/libs/effect/request-runtime-test-helpers.mod.server";

export const HEALTH_ENDPOINT_URL = "https://backend.invalid/api/health";
export const TRPC_HEALTH_URL = `${BASE_ORIGIN}/api/trpc/products.getMessage`;
export const TRPC_UNKNOWN_PROCEDURE_URL = `${BASE_ORIGIN}/api/trpc/products.unknown`;
export const BACKEND_HOST_DETAIL = "backend.invalid";
export const BACKEND_PATH_DETAIL = "/api/health";

export const DISTINCT_ID_SENTINEL = "visitor_distinct_synthetic_id";
export const COOKIE_SENTINEL = "session_secret=synthetic_cookie_value";
export const TRACEPARENT_SENTINEL =
  "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01";
export const B3_SENTINEL =
  "4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-1";

const FORBIDDEN_BACKEND_HEADER_NAMES = [
  "b3",
  "cookie",
  "traceparent",
  "x-posthog-distinct-id",
  "x-posthog-session-id",
] as const;

export const EXPECTED_ABSENT_HEADERS = FORBIDDEN_BACKEND_HEADER_NAMES.map(
  () => null,
);

export const INCOMING_SENSITIVE_HEADERS = {
  b3: B3_SENTINEL,
  cookie: COOKIE_SENTINEL,
  traceparent: TRACEPARENT_SENTINEL,
  "X-POSTHOG-DISTINCT-ID": DISTINCT_ID_SENTINEL,
  "X-POSTHOG-SESSION-ID": SESSION_A,
} as const;

export const REACHABLE_HEALTH_BODY: MessageResponse = { status: "reachable" };
export const UNEXPECTED_STATUS_SENTINEL = "SENTINEL_UNREACHABLE_STATUS";
export const INVALID_JSON_SENTINEL = "{SENTINEL_RAW_INVALID_JSON";
export const SERVICE_UNAVAILABLE_RESPONSE_INIT = {
  status: SERVICE_UNAVAILABLE_STATUS_CODE,
} as const;
export const HTTP_NOT_FOUND_STATUS_CODE = 404;
export const FIRST_RECORD_INDEX = 0;
export const SINGLE_CALL_COUNT = 1;
export const RETRIED_CALL_COUNT = 2;

const ROOT_ROUTE_OPTIONS = { component: DocumentShell };
const EMPTY_SPLAT_PARAMS = { _splat: "" };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value != null && !Array.isArray(value);
}

export function readForbiddenHeaders(request: Request): Array<string | null> {
  return FORBIDDEN_BACKEND_HEADER_NAMES.map((headerName) =>
    request.headers.get(headerName),
  );
}

export function filterOperationCompleted(
  records: ReadonlyArray<Record<string, unknown>>,
  outcome?: string,
): Array<Record<string, unknown>> {
  return records.filter(
    (record) =>
      record["event"] === "operation.completed" &&
      (outcome == null || record["outcome"] === outcome),
  );
}

export function filterRequestCompleted(
  records: ReadonlyArray<Record<string, unknown>>,
): Array<Record<string, unknown>> {
  return records.filter((record) => record["event"] === "request.completed");
}

export function decodeTrpcSuccessPayload(bodyText: string): unknown {
  const parsed: unknown = JSON.parse(bodyText);
  expect.assert(isRecord(parsed));
  const { result } = parsed;
  expect.assert(isRecord(result) && typeof result["data"] === "string");
  return parse(result["data"]);
}

export function decodeTrpcErrorPayload(bodyText: string): {
  readonly data: Record<string, unknown>;
  readonly message: string;
} {
  const parsed: unknown = JSON.parse(bodyText);
  expect.assert(isRecord(parsed) && typeof parsed["error"] === "string");
  const decoded: unknown = parse(parsed["error"]);
  expect.assert(
    isRecord(decoded) &&
      typeof decoded["message"] === "string" &&
      isRecord(decoded["data"]),
  );
  return {
    data: Object.fromEntries(Object.entries(decoded["data"])),
    message: decoded["message"],
  };
}

export async function runWithRequestRuntime<Result>(
  request: Request,
  operation: (
    runtime: RequestRuntime,
    incomingRequest: Request,
  ) => Promise<Result>,
  rawEnvironment: NodeJS.ProcessEnv = TEST_RAW_ENV,
) {
  const outcomes: Array<PromiseSettledResult<Result>> = [];
  const { requestIdHeader } = await runInStartEntry(
    request,
    async (incomingRequest) => {
      const opened = openRequest(incomingRequest, rawEnvironment);
      if (opened instanceof Response) {
        return opened;
      }
      const [settled] = await Promise.allSettled([
        operation(opened.runtime, incomingRequest),
      ]);
      outcomes.push(settled);
      opened.finish(
        settled.status === "fulfilled"
          ? OK_STATUS_CODE
          : INTERNAL_SERVER_ERROR_STATUS_CODE,
      );
      return new Response(null, OK_RESPONSE_INIT);
    },
  );
  await flushMicrotasks();
  const [outcome] = outcomes;
  expect.assert(outcome != null);
  expect.assert(requestIdHeader != null);
  return { outcome, requestIdHeader };
}

async function invokeTrpcRouteMethod(
  method: "GET" | "POST",
  request: Request,
): Promise<Response> {
  const startContext = getGlobalStartContext();
  expect.assert(startContext != null);
  const trpcHandlers = TrpcRoute.options.server?.handlers;
  expect.assert(typeof trpcHandlers === "object");
  const context = {
    context: { runtime: startContext.runtime },
    next: vi.fn(),
    params: EMPTY_SPLAT_PARAMS,
    pathname: "/api/trpc/$" as const,
    request,
  };
  if (method === "GET") {
    expect.assert(typeof trpcHandlers.GET === "function");
    const result = await trpcHandlers.GET(context);
    expect.assert(result instanceof Response);
    return result;
  }
  expect.assert(typeof trpcHandlers.POST === "function");
  const result = await trpcHandlers.POST(context);
  expect.assert(result instanceof Response);
  return result;
}

const TRPC_API_ROUTE_SERVER_OPTIONS = {
  handlers: {
    async GET({ request }: { readonly request: Request }) {
      return invokeTrpcRouteMethod("GET", request);
    },
    async POST({ request }: { readonly request: Request }) {
      return invokeTrpcRouteMethod("POST", request);
    },
  },
};

export function createTrpcApiTestRouter() {
  const rootRoute = createRootRoute(ROOT_ROUTE_OPTIONS);
  const trpcRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/api/trpc/$",
    server: TRPC_API_ROUTE_SERVER_OPTIONS,
  });
  return createRouter({ routeTree: rootRoute.addChildren([trpcRoute]) });
}
