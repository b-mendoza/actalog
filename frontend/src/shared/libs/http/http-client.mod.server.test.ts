import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientError from "effect/http/HttpClientError";
import { http as mswHttp, HttpResponse, passthrough } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";

import type { Environment } from "#/shared/config/env/environment.mod.server";
import { EnvironmentService } from "#/shared/config/env/environment.mod.server";
import {
  BAD_GATEWAY_STATUS_CODE,
  MULTIPLE_CHOICES_STATUS_CODE,
  OK_STATUS_CODE,
} from "#/shared/constants/http/status-codes/status-codes.mod";
import type { Diagnostics } from "#/shared/libs/effect/diagnostics.mod.server";
import { DiagnosticsService } from "#/shared/libs/effect/diagnostics.mod.server";
import * as failureModule from "#/shared/libs/effect/failure.mod.server";
import { getHealth } from "#/shared/libs/http/http-client.mod.server";
import {
  advanceTimersByMs,
  createAbortableFetch,
  createDelayedResponse,
  createDiagnosticsObserver,
  EXPECTED_OMITTED_HEADERS,
  extractFailure,
  FIRST_ATTEMPT,
  getForbiddenHeaders,
  HEALTH_ENDPOINT_URL,
  HEALTH_SCHEMA,
  LOOPBACK_TEST_TIMEOUT_MS,
  ONE_MILLISECOND_MS,
  openLoopbackServer,
  openUnfinishedBodyServer,
  PARTIAL_WAIT_MS,
  REACHABLE_BODY,
  RETRIED_ATTEMPT_COUNT,
  RETRY_DELAY_CAP_MS,
  SECOND_ATTEMPT,
  SERVICE_UNAVAILABLE_STATUS_CODE,
  stubFetchSequence,
  SUCCESS_UPPER_BOUND_STATUS_CODE,
  summarizeExit,
  TEST_ENVIRONMENT,
} from "#/shared/libs/http/http-client-test-helpers.mod.server";

type Services = Environment | Diagnostics | HttpClient.HttpClient;
type HealthProgram = Effect.Effect<
  unknown,
  failureModule.RequestFailure,
  Services
>;
type BuildReason = (
  request: HttpClientError.HttpClientError["request"],
) => HttpClientError.HttpClientErrorReason;

const HEALTH_ATTEMPT_TIMEOUT_MS = 3000;
const HEALTH_TOTAL_TIMEOUT_MS = 5000;
const FIRST_ATTEMPT_DURATION_MS = 2800;

const healthProgram = getHealth(HEALTH_SCHEMA);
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

const immediateBadGateway = createDelayedResponse(
  0,
  () => new Response("bad gateway", { status: BAD_GATEWAY_STATUS_CODE }),
);

const withBackendOrigin = (backendUrl: string) =>
  Effect.provideService(healthProgram, EnvironmentService, {
    ...TEST_ENVIRONMENT,
    BACKEND_URL: new URL(backendUrl),
  });

const provideHealthServices = (
  program: HealthProgram,
  observer: Diagnostics = createDiagnosticsObserver(),
) =>
  program.pipe(
    Effect.provideService(EnvironmentService, TEST_ENVIRONMENT),
    Effect.provideService(DiagnosticsService, observer),
    Effect.provide(FetchHttpClient.layer),
  );

const runHealth = async (program: HealthProgram, observer?: Diagnostics) =>
  Effect.runPromiseExit(provideHealthServices(program, observer));

const createMockHttpClient = (buildReason: BuildReason) => {
  const runner = vi.fn<Parameters<typeof HttpClient.make>[0]>((request) =>
    Effect.fail(
      new HttpClientError.HttpClientError({ reason: buildReason(request) }),
    ),
  );
  return { client: HttpClient.make(runner), runner };
};

const assertHealthTimeoutAtBoundary = async (
  limitMs: number,
  expectedCode: string,
) => {
  const observer = createDiagnosticsObserver();
  const settled = vi.fn();
  const exitPromise = runHealth(healthProgram, observer);
  void exitPromise.then(settled);
  await advanceTimersByMs(limitMs - ONE_MILLISECOND_MS);
  expect(settled).not.toHaveBeenCalled();
  await advanceTimersByMs(ONE_MILLISECOND_MS);
  expect(settled).toHaveBeenCalledOnce();
  expect(extractFailure(await exitPromise).code).toBe(expectedCode);
  return observer;
};

test("getHealth resolves /api/health without base subpath, sends accept: application/json, omits forbidden headers, and decodes schema", async () => {
  const captured: unknown[] = [];
  server.use(
    mswHttp.get(HEALTH_ENDPOINT_URL, ({ request }) => {
      captured.push([
        request.url,
        request.headers.get("accept"),
        getForbiddenHeaders(request),
      ]);
      return HttpResponse.json(REACHABLE_BODY);
    }),
  );
  const observer = createDiagnosticsObserver();
  const exit = await runHealth(
    withBackendOrigin("https://backend.invalid/subpath?ignored=1#frag"),
    observer,
  );
  expect.assert(Exit.isSuccess(exit));
  expect(exit.value).toStrictEqual(REACHABLE_BODY);
  expect(captured).toStrictEqual([
    [HEALTH_ENDPOINT_URL, "application/json", EXPECTED_OMITTED_HEADERS],
  ]);
  expect(observer.startAttempt).toHaveBeenCalledExactlyOnceWith(FIRST_ATTEMPT);
  expect(observer.attempt).toHaveBeenCalledExactlyOnceWith(
    FIRST_ATTEMPT,
    OK_STATUS_CODE,
  );
  expect(observer.retry).not.toHaveBeenCalled();
});

test("getHealth fails once with BACKEND_BODY on invalid JSON", async () => {
  server.use(
    mswHttp.get(HEALTH_ENDPOINT_URL, () => HttpResponse.text("<html>")),
  );
  const observer = createDiagnosticsObserver();
  const failed = extractFailure(await runHealth(healthProgram, observer));
  const summary = failureModule.describeFailure(failed);
  expect(summary.code).toBe("BACKEND_BODY");
  expect(summary.cause_kind).toBe("invalid_json");
  expect(observer.attempt).toHaveBeenCalledExactlyOnceWith(
    FIRST_ATTEMPT,
    OK_STATUS_CODE,
  );
  expect(observer.retry).not.toHaveBeenCalled();
});

test("getHealth fails once with BACKEND_SCHEMA on schema mismatch", async () => {
  server.use(
    mswHttp.get(HEALTH_ENDPOINT_URL, () =>
      HttpResponse.json({ status: "degraded" }),
    ),
  );
  const observer = createDiagnosticsObserver();
  const failed = extractFailure(await runHealth(healthProgram, observer));
  const summary = failureModule.describeFailure(failed);
  expect(summary.code).toBe("BACKEND_SCHEMA");
  expect(summary.cause_kind).toBe("schema");
  expect(observer.attempt).toHaveBeenCalledExactlyOnceWith(
    FIRST_ATTEMPT,
    OK_STATUS_CODE,
  );
  expect(observer.retry).not.toHaveBeenCalled();
});

test.each([
  [SUCCESS_UPPER_BOUND_STATUS_CODE, true],
  [MULTIPLE_CHOICES_STATUS_CODE, false],
] as const)(
  "getHealth treats HTTP %i at the 2xx/3xx boundary (success=%s)",
  async (statusCode, isExpectedSuccess) => {
    const onGet = vi.fn(() =>
      HttpResponse.json(REACHABLE_BODY, { status: statusCode }),
    );
    server.use(mswHttp.get(HEALTH_ENDPOINT_URL, onGet));
    const observer = createDiagnosticsObserver();
    const exit = await runHealth(healthProgram, observer);
    expect(summarizeExit(exit)).toStrictEqual({
      code: isExpectedSuccess ? null : "BACKEND_STATUS",
      delay: undefined,
      isSuccess: isExpectedSuccess,
      status: isExpectedSuccess ? undefined : statusCode,
    });
    expect(onGet).toHaveBeenCalledOnce();
    expect(observer.attempt).toHaveBeenCalledExactlyOnceWith(
      FIRST_ATTEMPT,
      statusCode,
    );
    expect(observer.retry).not.toHaveBeenCalled();
  },
);

test("getHealth succeeds at 2999 ms before the attempt limit", async () => {
  vi.useFakeTimers();
  stubFetchSequence(
    createDelayedResponse(HEALTH_ATTEMPT_TIMEOUT_MS - ONE_MILLISECOND_MS, () =>
      Response.json(REACHABLE_BODY),
    ),
  );
  const exitPromise = runHealth(healthProgram);
  await advanceTimersByMs(HEALTH_ATTEMPT_TIMEOUT_MS - ONE_MILLISECOND_MS);
  expect.assert(Exit.isSuccess(await exitPromise));
});

test.each(["headers", "body"] as const)(
  "getHealth times out at 3000 ms without retry on stalled %s",
  async (stallPhase) => {
    vi.useFakeTimers();
    const { fetchMock, signals } = createAbortableFetch(stallPhase);
    vi.stubGlobal("fetch", fetchMock);
    const observer = await assertHealthTimeoutAtBoundary(
      HEALTH_ATTEMPT_TIMEOUT_MS,
      "BACKEND_ATTEMPT_TIMEOUT",
    );
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(signals[0]?.aborted).toBe(true);
    expect(observer.retry).not.toHaveBeenCalled();
  },
);

test("getHealth succeeds at 4999 ms across both attempts and retry delay", async () => {
  vi.useFakeTimers();
  const secondAttemptDurationMs =
    HEALTH_TOTAL_TIMEOUT_MS -
    FIRST_ATTEMPT_DURATION_MS -
    RETRY_DELAY_CAP_MS -
    ONE_MILLISECOND_MS;
  stubFetchSequence(
    createDelayedResponse(
      FIRST_ATTEMPT_DURATION_MS,
      () => new Response("error", { status: BAD_GATEWAY_STATUS_CODE }),
    ),
    createDelayedResponse(secondAttemptDurationMs, () =>
      Response.json(REACHABLE_BODY),
    ),
  );
  const exitPromise = runHealth(healthProgram);
  await advanceTimersByMs(HEALTH_TOTAL_TIMEOUT_MS - ONE_MILLISECOND_MS);
  expect.assert(Exit.isSuccess(await exitPromise));
});

test("getHealth times out at 5000 ms total across retry", async () => {
  vi.useFakeTimers();
  const stalledSecondAttempt = createAbortableFetch("headers");
  const fetchMock = stubFetchSequence(
    createDelayedResponse(
      FIRST_ATTEMPT_DURATION_MS,
      () => new Response("error", { status: BAD_GATEWAY_STATUS_CODE }),
    ),
    stalledSecondAttempt.fetchMock,
  );
  const observer = await assertHealthTimeoutAtBoundary(
    HEALTH_TOTAL_TIMEOUT_MS,
    "BACKEND_TOTAL_TIMEOUT",
  );
  expect(fetchMock).toHaveBeenCalledTimes(RETRIED_ATTEMPT_COUNT);
  expect(stalledSecondAttempt.signals[0]?.aborted).toBe(true);
  expect(observer.attempt).toHaveBeenCalledExactlyOnceWith(
    FIRST_ATTEMPT,
    BAD_GATEWAY_STATUS_CODE,
  );
  expect(observer.retry).toHaveBeenCalledExactlyOnceWith(
    RETRY_DELAY_CAP_MS,
    "status",
    "backoff",
  );
});

test.each(["InvalidUrlError", "EncodeError"] as const)(
  "getHealth dies on %s without retry",
  async (errorTag) => {
    const { client } = createMockHttpClient((request) => {
      const options = { cause: new TypeError(errorTag), request };
      return errorTag === "InvalidUrlError"
        ? new HttpClientError.InvalidUrlError(options)
        : new HttpClientError.EncodeError(options);
    });
    const observer = createDiagnosticsObserver();
    const exit = await runHealth(
      Effect.provideService(healthProgram, HttpClient.HttpClient, client),
      observer,
    );
    expect.assert(Exit.isFailure(exit));
    const defect = Cause.squash(exit.cause);
    expect.assert(HttpClientError.isHttpClientError(defect));
    expect(Cause.hasDies(exit.cause)).toBe(true);
    expect(defect.reason._tag).toBe(errorTag);
    expect(observer.startAttempt).toHaveBeenCalledExactlyOnceWith(
      FIRST_ATTEMPT,
    );
    expect(observer.retry).not.toHaveBeenCalled();
  },
);

test.each([
  ["before", "headers", 0],
  ["headers", "headers", FIRST_ATTEMPT],
  ["sleep", "headers", FIRST_ATTEMPT],
  ["body", "body", FIRST_ATTEMPT],
] as const)(
  "getHealth interrupts caller cancellation during %s",
  async (phase, stallPhase, expectedCallCount) => {
    vi.useFakeTimers();
    const controller = new AbortController();
    const abortable = createAbortableFetch(stallPhase);
    const fetchMock = stubFetchSequence(
      phase === "sleep" ? immediateBadGateway : abortable.fetchMock,
    );
    if (phase === "before") {
      controller.abort();
    }
    const observer = createDiagnosticsObserver();
    const exitPromise = Effect.runPromiseExit(
      provideHealthServices(healthProgram, observer),
      controller,
    );
    if (phase !== "before") {
      await advanceTimersByMs(PARTIAL_WAIT_MS);
      controller.abort();
    }
    const exit = await exitPromise;
    expect.assert(Exit.isFailure(exit));
    expect(Cause.hasInterrupts(exit.cause)).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(expectedCallCount);
    expect(observer.startAttempt).toHaveBeenCalledTimes(expectedCallCount);
    expect(abortable.signals[0]?.aborted ?? true).toBe(true);
  },
);

test(
  "getHealth closes loopback socket when an endless 200 body exceeds 3000 ms",
  async () => {
    const unfinishedServer = await openUnfinishedBodyServer(OK_STATUS_CODE);
    try {
      server.use(
        mswHttp.get(`${unfinishedServer.baseUrl}/api/health`, passthrough),
      );
      const exit = await runHealth(withBackendOrigin(unfinishedServer.baseUrl));
      expect(extractFailure(exit).code).toBe("BACKEND_ATTEMPT_TIMEOUT");
      await unfinishedServer.waitForSocketClose(FIRST_ATTEMPT);
      expect(unfinishedServer.getRequestCount()).toBe(FIRST_ATTEMPT);
    } finally {
      await unfinishedServer.close();
    }
  },
  LOOPBACK_TEST_TIMEOUT_MS,
);

test(
  "getHealth closes loopback socket before retrying an unfinished 503 response",
  async () => {
    const unfinishedServer = await openUnfinishedBodyServer(
      SERVICE_UNAVAILABLE_STATUS_CODE,
    );
    try {
      server.use(
        mswHttp.get(`${unfinishedServer.baseUrl}/api/health`, passthrough),
      );
      const exit = await runHealth(withBackendOrigin(unfinishedServer.baseUrl));
      expect(extractFailure(exit)).toMatchObject({
        code: "BACKEND_STATUS",
        status: SERVICE_UNAVAILABLE_STATUS_CODE,
      });
      await unfinishedServer.waitForSocketClose(FIRST_ATTEMPT);
      await unfinishedServer.waitForSocketClose(SECOND_ATTEMPT);
      expect(unfinishedServer.getRequestCount()).toBe(RETRIED_ATTEMPT_COUNT);
      expect(unfinishedServer.events.indexOf("socket_close:1")).toBeLessThan(
        unfinishedServer.events.indexOf("request:2"),
      );
    } finally {
      await unfinishedServer.close();
    }
  },
  LOOPBACK_TEST_TIMEOUT_MS,
);

test(
  "getHealth classifies a refused loopback connection as BACKEND_TRANSPORT and retries once",
  async () => {
    const closedServer = await openLoopbackServer();
    await closedServer.close();
    server.use(mswHttp.get(`${closedServer.baseUrl}/api/health`, passthrough));
    const observer = createDiagnosticsObserver();
    const refused = extractFailure(
      await runHealth(withBackendOrigin(closedServer.baseUrl), observer),
    );
    expect.assert(refused.cause instanceof TypeError);
    expect(refused.code).toBe("BACKEND_TRANSPORT");
    expect(refused.cause.message).toBe("fetch failed");
    expect(failureModule.systemCode(refused.cause)).toBe("ECONNREFUSED");
    expect(observer.retry).toHaveBeenCalledExactlyOnceWith(
      RETRY_DELAY_CAP_MS,
      "network",
      "backoff",
    );
  },
  LOOPBACK_TEST_TIMEOUT_MS,
);
