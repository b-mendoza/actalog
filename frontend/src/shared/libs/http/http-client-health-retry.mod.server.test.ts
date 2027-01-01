import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientError from "effect/http/HttpClientError";
import { http as mswHttp, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";

import type { Environment } from "#/shared/config/env/environment.mod.server";
import { EnvironmentService } from "#/shared/config/env/environment.mod.server";
import {
  BAD_GATEWAY_STATUS_CODE,
  GATEWAY_TIMEOUT_STATUS_CODE,
  INTERNAL_SERVER_ERROR_STATUS_CODE,
  NOT_IMPLEMENTED_STATUS_CODE,
} from "#/shared/constants/http/status-codes/status-codes.mod";
import type { Diagnostics } from "#/shared/libs/effect/diagnostics.mod.server";
import { DiagnosticsService } from "#/shared/libs/effect/diagnostics.mod.server";
import * as failureModule from "#/shared/libs/effect/failure.mod.server";
import { getHealth } from "#/shared/libs/http/http-client.mod.server";
import {
  advanceTimersByMs,
  createDiagnosticsObserver,
  extractFailure,
  FIRST_ATTEMPT,
  HEALTH_ENDPOINT_URL,
  HEALTH_SCHEMA,
  ONE_MILLISECOND_MS,
  PARTIAL_WAIT_MS,
  REACHABLE_BODY,
  RETRIED_ATTEMPT_COUNT,
  RETRY_DELAY_CAP_MS,
  SECOND_ATTEMPT,
  SERVICE_UNAVAILABLE_STATUS_CODE,
  TEST_ENVIRONMENT,
} from "#/shared/libs/http/http-client-test-helpers.mod.server";

type Services = Environment | Diagnostics | HttpClient.HttpClient;
type HealthProgram = Effect.Effect<
  unknown,
  failureModule.RequestFailure,
  Services
>;

const TEN_SECONDS_MS = 10_000;
const FIXED_NOW_MS = 1_700_000_000_900;
const BAD_REQUEST_STATUS_CODE = 400;
const REQUEST_TIMEOUT_STATUS_CODE = 408;
const CONTENT_TOO_LARGE_STATUS_CODE = 413;
const TOO_MANY_REQUESTS_STATUS_CODE = 429;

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

const retryAfterHeader = (value: string) => ({ "retry-after": value });
const httpDateOffsetMs = (offsetMs: number) =>
  new Date(FIXED_NOW_MS + offsetMs).toUTCString();

const runHealth = async (
  program: HealthProgram,
  observer: Diagnostics = createDiagnosticsObserver(),
) =>
  Effect.runPromiseExit(
    program.pipe(
      Effect.provideService(EnvironmentService, TEST_ENVIRONMENT),
      Effect.provideService(DiagnosticsService, observer),
      Effect.provide(FetchHttpClient.layer),
    ),
  );

const createTransportFailureClient = (cause: unknown) => {
  const runner = vi.fn<Parameters<typeof HttpClient.make>[0]>((request) =>
    Effect.fail(
      new HttpClientError.HttpClientError({
        reason: new HttpClientError.TransportError({ cause, request }),
      }),
    ),
  );
  return { client: HttpClient.make(runner), runner };
};

test.each([
  [REQUEST_TIMEOUT_STATUS_CODE, true],
  [TOO_MANY_REQUESTS_STATUS_CODE, true],
  [INTERNAL_SERVER_ERROR_STATUS_CODE, true],
  [BAD_GATEWAY_STATUS_CODE, true],
  [SERVICE_UNAVAILABLE_STATUS_CODE, true],
  [GATEWAY_TIMEOUT_STATUS_CODE, true],
  [BAD_REQUEST_STATUS_CODE, false],
  [CONTENT_TOO_LARGE_STATUS_CODE, false],
  [NOT_IMPLEMENTED_STATUS_CODE, false],
] as const)(
  "getHealth applies retry policy and records attempts for HTTP %i (retries=%s)",
  async (statusCode, shouldRetry) => {
    vi.useFakeTimers();
    const onGet = vi.fn(
      () => new HttpResponse("error", { status: statusCode }),
    );
    server.use(mswHttp.get(HEALTH_ENDPOINT_URL, onGet));
    const observer = createDiagnosticsObserver();
    const exitPromise = runHealth(healthProgram, observer);
    await advanceTimersByMs(RETRY_DELAY_CAP_MS - ONE_MILLISECOND_MS);
    expect(onGet).toHaveBeenCalledOnce();
    await advanceTimersByMs(ONE_MILLISECOND_MS);
    const failed = extractFailure(await exitPromise);
    expect(failed.code).toBe("BACKEND_STATUS");
    expect(failed.status).toBe(statusCode);
    expect(failed.delay).toBe(shouldRetry ? RETRY_DELAY_CAP_MS : undefined);
    expect(onGet).toHaveBeenCalledTimes(
      shouldRetry ? RETRIED_ATTEMPT_COUNT : FIRST_ATTEMPT,
    );
    expect(observer.attempt.mock.calls).toStrictEqual(
      shouldRetry
        ? [
            [FIRST_ATTEMPT, statusCode],
            [SECOND_ATTEMPT, statusCode],
          ]
        : [[FIRST_ATTEMPT, statusCode]],
    );
    expect(observer.retry).toHaveBeenCalledTimes(shouldRetry ? 1 : 0);
  },
);

test.each([
  [CONTENT_TOO_LARGE_STATUS_CODE, 0, "retry_after", retryAfterHeader("0")],
  [
    CONTENT_TOO_LARGE_STATUS_CODE,
    RETRY_DELAY_CAP_MS,
    "backoff",
    retryAfterHeader("bad"),
  ],
  [
    INTERNAL_SERVER_ERROR_STATUS_CODE,
    RETRY_DELAY_CAP_MS,
    "backoff",
    retryAfterHeader("0"),
  ],
  [
    BAD_GATEWAY_STATUS_CODE,
    RETRY_DELAY_CAP_MS,
    "backoff",
    retryAfterHeader("0"),
  ],
  [
    TOO_MANY_REQUESTS_STATUS_CODE,
    RETRY_DELAY_CAP_MS,
    "retry_after",
    retryAfterHeader("1"),
  ],
  [SERVICE_UNAVAILABLE_STATUS_CODE, 0, "retry_after", retryAfterHeader("0")],
  [
    SERVICE_UNAVAILABLE_STATUS_CODE,
    0,
    "retry_after",
    retryAfterHeader(httpDateOffsetMs(-TEN_SECONDS_MS)),
  ],
  [
    SERVICE_UNAVAILABLE_STATUS_CODE,
    PARTIAL_WAIT_MS,
    "retry_after",
    retryAfterHeader(httpDateOffsetMs(PARTIAL_WAIT_MS)),
  ],
  [
    SERVICE_UNAVAILABLE_STATUS_CODE,
    RETRY_DELAY_CAP_MS,
    "retry_after",
    retryAfterHeader(httpDateOffsetMs(TEN_SECONDS_MS)),
  ],
  [
    SERVICE_UNAVAILABLE_STATUS_CODE,
    RETRY_DELAY_CAP_MS,
    "backoff",
    { "ratelimit-reset": "0", "retry-after": "bad" },
  ],
  [
    SERVICE_UNAVAILABLE_STATUS_CODE,
    0,
    "retry_after",
    { "ratelimit-reset": "60", "retry-after": "0" },
  ],
  [
    TOO_MANY_REQUESTS_STATUS_CODE,
    0,
    "retry_after",
    { "x-ratelimit-retry-after": "0" },
  ],
  [
    TOO_MANY_REQUESTS_STATUS_CODE,
    PARTIAL_WAIT_MS,
    "retry_after",
    { "x-ratelimit-reset": "1700000001" },
  ],
  [
    SERVICE_UNAVAILABLE_STATUS_CODE,
    0,
    "retry_after",
    { "x-rate-limit-reset": "1699999999" },
  ],
  [
    SERVICE_UNAVAILABLE_STATUS_CODE,
    RETRY_DELAY_CAP_MS,
    "retry_after",
    { "ratelimit-reset": "999999999" },
  ],
  [
    SERVICE_UNAVAILABLE_STATUS_CODE,
    RETRY_DELAY_CAP_MS,
    "retry_after",
    retryAfterHeader("1699999999"),
  ],
] as const)(
  "getHealth honors retry timing headers (%i -> %i ms %s)",
  async (...[statusCode, expectedDelayMs, expectedTiming, headers]) => {
    vi.useFakeTimers();
    vi.setSystemTime(FIXED_NOW_MS);
    const onGet = vi.fn(() => HttpResponse.json(REACHABLE_BODY));
    onGet.mockReturnValueOnce(
      new HttpResponse("retry", { headers, status: statusCode }),
    );
    server.use(mswHttp.get(HEALTH_ENDPOINT_URL, onGet));
    const observer = createDiagnosticsObserver();
    const exitPromise = runHealth(healthProgram, observer);
    await advanceTimersByMs(Math.max(0, expectedDelayMs - ONE_MILLISECOND_MS));
    expect(onGet).toHaveBeenCalledTimes(
      expectedDelayMs > 0 ? FIRST_ATTEMPT : RETRIED_ATTEMPT_COUNT,
    );
    await advanceTimersByMs(expectedDelayMs > 0 ? ONE_MILLISECOND_MS : 0);
    expect(onGet).toHaveBeenCalledTimes(RETRIED_ATTEMPT_COUNT);
    expect.assert(Exit.isSuccess(await exitPromise));
    expect(observer.retry).toHaveBeenCalledExactlyOnceWith(
      expectedDelayMs,
      "status",
      expectedTiming,
    );
  },
);

test("getHealth retries once on a network error with a recognized system code", async () => {
  vi.useFakeTimers();
  const leafError = Object.assign(new Error("refused"), {
    code: "ECONNREFUSED",
  });
  const networkCause = new TypeError("fetch failed", { cause: leafError });
  const { client, runner } = createTransportFailureClient(networkCause);
  const observer = createDiagnosticsObserver();
  const exitPromise = runHealth(
    Effect.provideService(healthProgram, HttpClient.HttpClient, client),
    observer,
  );
  await advanceTimersByMs(RETRY_DELAY_CAP_MS - ONE_MILLISECOND_MS);
  expect(runner).toHaveBeenCalledOnce();
  await advanceTimersByMs(ONE_MILLISECOND_MS);
  const failed = extractFailure(await exitPromise);
  expect(failed.cause).toBe(networkCause);
  expect(failureModule.describeFailure(failed)).toMatchObject({
    cause_kind: "connection_refused",
    code: "BACKEND_TRANSPORT",
    system_code: "ECONNREFUSED",
  });
  expect(observer.startAttempt.mock.calls).toStrictEqual([
    [FIRST_ATTEMPT],
    [SECOND_ATTEMPT],
  ]);
  expect(observer.retry).toHaveBeenCalledExactlyOnceWith(
    RETRY_DELAY_CAP_MS,
    "network",
    "backoff",
  );
});

test('getHealth retries once on a TypeError("terminated") without a system code', async () => {
  vi.useFakeTimers();
  const terminatedCause = new TypeError("terminated");
  const { client, runner } = createTransportFailureClient(terminatedCause);
  const observer = createDiagnosticsObserver();
  const exitPromise = runHealth(
    Effect.provideService(healthProgram, HttpClient.HttpClient, client),
    observer,
  );
  await advanceTimersByMs(RETRY_DELAY_CAP_MS - ONE_MILLISECOND_MS);
  expect(runner).toHaveBeenCalledOnce();
  await advanceTimersByMs(ONE_MILLISECOND_MS);
  const failed = extractFailure(await exitPromise);
  expect(failed.code).toBe("BACKEND_TRANSPORT");
  expect(failed.cause).toBe(terminatedCause);
  expect(observer.startAttempt.mock.calls).toStrictEqual([
    [FIRST_ATTEMPT],
    [SECOND_ATTEMPT],
  ]);
  expect(observer.retry).toHaveBeenCalledExactlyOnceWith(
    RETRY_DELAY_CAP_MS,
    "network",
    "backoff",
  );
});

test("getHealth retries once on an MSW network error", async () => {
  vi.useFakeTimers();
  const onGet = vi.fn(() => HttpResponse.error());
  server.use(mswHttp.get(HEALTH_ENDPOINT_URL, onGet));
  const exitPromise = runHealth(healthProgram);
  await advanceTimersByMs(RETRY_DELAY_CAP_MS);
  expect(extractFailure(await exitPromise).code).toBe("BACKEND_TRANSPORT");
  expect(onGet).toHaveBeenCalledTimes(RETRIED_ATTEMPT_COUNT);
});

test("getHealth does not retry an unrecognized transport cause", async () => {
  const unknownCause = new Error("unexpected transport error");
  const { client, runner } = createTransportFailureClient(unknownCause);
  const observer = createDiagnosticsObserver();
  const exit = await runHealth(
    Effect.provideService(healthProgram, HttpClient.HttpClient, client),
    observer,
  );
  const failed = extractFailure(exit);
  expect(failed.code).toBe("BACKEND_TRANSPORT");
  expect(failed.cause).toBe(unknownCause);
  expect(runner).toHaveBeenCalledOnce();
  expect(observer.retry).not.toHaveBeenCalled();
});
