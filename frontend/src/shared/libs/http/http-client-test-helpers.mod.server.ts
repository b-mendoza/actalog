import { once } from "node:events";
import * as http from "node:http";

import * as Cause from "effect/Cause";
import * as Exit from "effect/Exit";
import * as Schema from "effect/Schema";
import { expect, vi } from "vitest";

import type { Environment } from "#/shared/config/env/environment.mod.server";
import { OK_STATUS_CODE } from "#/shared/constants/http/status-codes/status-codes.mod";
import type { Diagnostics } from "#/shared/libs/effect/diagnostics.mod.server";
import type { RequestFailure } from "#/shared/libs/effect/failure.mod.server";

const ABORT_ERROR_MESSAGE = "Aborted";
const ABORT_ERROR_NAME = "AbortError";
const ABORT_LISTENER_OPTIONS = { once: true } as const;
const STREAM_OK_RESPONSE_INIT = { status: OK_STATUS_CODE } as const;
const LOOPBACK_HOST = "127.0.0.1";
const FREE_PORT = 0;
const SOCKET_CLOSE_TIMEOUT_MS = 1000;
const PARTIAL_JSON_BODY = "{";
const UNFINISHED_RESPONSE_HEADERS = {
  "content-type": "application/json",
} as const;
const SUCCESS_EXIT_SUMMARY = {
  code: null,
  delay: undefined,
  isSuccess: true,
  status: undefined,
} as const;

export const FIRST_ATTEMPT = 1;
export const SECOND_ATTEMPT = 2;
export const RETRIED_ATTEMPT_COUNT = 2;
export const ONE_MILLISECOND_MS = 1;
export const PARTIAL_WAIT_MS = 100;
export const RETRY_DELAY_CAP_MS = 250;
export const LOOPBACK_TEST_TIMEOUT_MS = 10_000;
export const SUCCESS_UPPER_BOUND_STATUS_CODE = 299;
export const SERVICE_UNAVAILABLE_STATUS_CODE = 503;

export const HEALTH_ENDPOINT_URL = "https://backend.invalid/api/health";
export const REACHABLE_BODY = { status: "reachable" } as const;
export const HEALTH_SCHEMA = Schema.Struct({
  status: Schema.Literal("reachable"),
});

export const EARLY_ACCESS_ENDPOINT_BASE_URL =
  "https://sink.invalid/early-access";
export const EARLY_ACCESS_ENDPOINT_URL = `${EARLY_ACCESS_ENDPOINT_BASE_URL}?token=a%2Fb%20c&plus=%2B`;

const FORBIDDEN_HEADER_NAMES = [
  "b3",
  "cookie",
  "x-posthog-distinct-id",
  "x-posthog-session-id",
  "traceparent",
] as const;

export const EXPECTED_OMITTED_HEADERS = FORBIDDEN_HEADER_NAMES.map(() => null);

export const TEST_ENVIRONMENT: Environment = {
  BACKEND_URL: new URL("https://backend.invalid/"),
  CONTACT_URL: "mailto:contact@actalog.invalid",
  EARLY_ACCESS_ENDPOINT: EARLY_ACCESS_ENDPOINT_URL,
  NODE_ENV: "test",
  POSTHOG_PROJECT_TOKEN: "phc_test_token",
  PRIVACY_CONTACT_EMAIL: "privacy@actalog.invalid",
  SITE_URL: "https://actalog.invalid",
};

export function createDiagnosticsObserver() {
  const attempt = vi.fn<Diagnostics["attempt"]>();
  const retry = vi.fn<Diagnostics["retry"]>();
  const startAttempt = vi.fn<Diagnostics["startAttempt"]>();
  return { attempt, retry, startAttempt };
}

export function extractFailure(
  exit: Exit.Exit<unknown, RequestFailure>,
): RequestFailure {
  expect.assert(Exit.isFailure(exit));
  const error = Cause.findErrorOption(exit.cause);
  expect.assert(error._tag === "Some");
  return error.value;
}

export function summarizeExit(exit: Exit.Exit<unknown, RequestFailure>) {
  if (Exit.isSuccess(exit)) {
    return SUCCESS_EXIT_SUMMARY;
  }
  const failed = extractFailure(exit);
  return {
    code: failed.code,
    delay: failed.delay,
    isSuccess: false,
    status: failed.status,
  };
}

export async function advanceTimersByMs(delayMs: number): Promise<void> {
  await vi.advanceTimersByTimeAsync(delayMs);
}

export function getForbiddenHeaders(request: Request): Array<string | null> {
  return FORBIDDEN_HEADER_NAMES.map((headerName) =>
    request.headers.get(headerName),
  );
}

export function createDelayedResponse(
  delayMs: number,
  buildResponse: () => Response,
): () => Promise<Response> {
  return async () => {
    const pending = Promise.withResolvers<Response>();
    setTimeout(() => {
      pending.resolve(buildResponse());
    }, delayMs);
    return pending.promise;
  };
}

export function stubFetchSequence(...implementations: Array<typeof fetch>) {
  const fetchMock = vi.fn<typeof fetch>();
  for (const implementation of implementations) {
    fetchMock.mockImplementationOnce(implementation);
  }
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

export function createAbortableFetch(stallPhase: "headers" | "body") {
  const signals: Array<AbortSignal | undefined> = [];
  const fetchMock = vi.fn<typeof fetch>(async (_input, init) => {
    signals.push(init?.signal ?? undefined);
    const pending = Promise.withResolvers<Response>();
    const onAbort = () => {
      pending.reject(new DOMException(ABORT_ERROR_MESSAGE, ABORT_ERROR_NAME));
    };
    init?.signal?.addEventListener("abort", onAbort, ABORT_LISTENER_OPTIONS);
    if (stallPhase === "headers") {
      return pending.promise;
    }
    const body = new ReadableStream<Uint8Array>({
      pull: async () => {
        await pending.promise;
      },
    });
    return new Response(body, STREAM_OK_RESPONSE_INIT);
  });
  return { fetchMock, signals };
}

export async function openLoopbackServer(handler?: http.RequestListener) {
  const httpServer = http
    .createServer(handler)
    .listen(FREE_PORT, LOOPBACK_HOST);
  await once(httpServer, "listening");
  const address = httpServer.address();
  expect.assert(address != null && typeof address !== "string");
  const close = async () => {
    httpServer.close();
    await once(httpServer, "close");
  };
  return { baseUrl: `http://${LOOPBACK_HOST}:${address.port}`, close };
}

export async function openUnfinishedBodyServer(statusCode: number) {
  const sockets = new Set<http.IncomingMessage["socket"]>();
  const events: string[] = [];
  const closeWaiters = new Map<number, PromiseWithResolvers<null>>();
  let requestCount = 0;

  const getWaiter = (requestNumber: number) => {
    const existing = closeWaiters.get(requestNumber);
    if (existing != null) {
      return existing;
    }
    const created = Promise.withResolvers<null>();
    closeWaiters.set(requestNumber, created);
    return created;
  };

  const server = await openLoopbackServer((request, response) => {
    requestCount += 1;
    const currentRequest = requestCount;
    events.push(`request:${currentRequest}`);
    sockets.add(request.socket);
    request.socket.once("close", () => {
      events.push(`socket_close:${currentRequest}`);
      getWaiter(currentRequest).resolve(null);
    });
    response.writeHead(statusCode, UNFINISHED_RESPONSE_HEADERS);
    response.write(PARTIAL_JSON_BODY);
  });

  return {
    baseUrl: server.baseUrl,
    events,
    getRequestCount: () => requestCount,
    waitForSocketClose: async (requestNumber: number) => {
      const timeout = Promise.withResolvers<never>();
      const timer = setTimeout(() => {
        timeout.reject(
          new Error(
            `Loopback socket ${requestNumber} did not close within ${SOCKET_CLOSE_TIMEOUT_MS} ms`,
          ),
        );
      }, SOCKET_CLOSE_TIMEOUT_MS);
      try {
        await Promise.race([getWaiter(requestNumber).promise, timeout.promise]);
      } finally {
        clearTimeout(timer);
      }
    },
    close: async () => {
      for (const socket of sockets) {
        socket.destroy();
      }
      await server.close();
    },
  };
}
