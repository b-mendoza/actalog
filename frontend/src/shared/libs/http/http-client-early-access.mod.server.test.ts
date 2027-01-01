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
  MULTIPLE_CHOICES_STATUS_CODE,
  NO_CONTENT_STATUS_CODE,
  OK_STATUS_CODE,
} from "#/shared/constants/http/status-codes/status-codes.mod";
import type { Diagnostics } from "#/shared/libs/effect/diagnostics.mod.server";
import { DiagnosticsService } from "#/shared/libs/effect/diagnostics.mod.server";
import type { RequestFailure } from "#/shared/libs/effect/failure.mod.server";
import { postEarlyAccess } from "#/shared/libs/http/http-client.mod.server";
import {
  advanceTimersByMs,
  createAbortableFetch,
  createDelayedResponse,
  createDiagnosticsObserver,
  EARLY_ACCESS_ENDPOINT_BASE_URL,
  EARLY_ACCESS_ENDPOINT_URL,
  EXPECTED_OMITTED_HEADERS,
  extractFailure,
  FIRST_ATTEMPT,
  getForbiddenHeaders,
  LOOPBACK_TEST_TIMEOUT_MS,
  ONE_MILLISECOND_MS,
  openUnfinishedBodyServer,
  SERVICE_UNAVAILABLE_STATUS_CODE,
  stubFetchSequence,
  SUCCESS_UPPER_BOUND_STATUS_CODE,
  summarizeExit,
  TEST_ENVIRONMENT,
} from "#/shared/libs/http/http-client-test-helpers.mod.server";

type Services = Environment | Diagnostics | HttpClient.HttpClient;
type EarlyAccessProgram = Effect.Effect<void, RequestFailure, Services>;
type BuildReason = (
  request: HttpClientError.HttpClientError["request"],
) => HttpClientError.HttpClientErrorReason;

const EARLY_ACCESS_TIMEOUT_MS = 5000;
const WAITLIST_ROW = {
  email: "waitlist@example.invalid",
  form: "waitlist",
  framework: "",
  incident: "",
} as const;
const DESIGN_PARTNER_ROW = {
  email: "partner@example.invalid",
  form: "design_partner",
  framework: "Claude Code",
  incident: "Dropped staging database",
} as const;

const waitlistPostProgram = postEarlyAccess(WAITLIST_ROW);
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

const withEarlyAccessEndpoint = (endpointUrl: string) =>
  Effect.provideService(waitlistPostProgram, EnvironmentService, {
    ...TEST_ENVIRONMENT,
    EARLY_ACCESS_ENDPOINT: endpointUrl,
  });

const provideEarlyAccessServices = (
  program: EarlyAccessProgram,
  observer: Diagnostics = createDiagnosticsObserver(),
) =>
  program.pipe(
    Effect.provideService(EnvironmentService, TEST_ENVIRONMENT),
    Effect.provideService(DiagnosticsService, observer),
    Effect.provide(FetchHttpClient.layer),
  );

const runEarlyAccess = async (
  program: EarlyAccessProgram,
  observer?: Diagnostics,
) => Effect.runPromiseExit(provideEarlyAccessServices(program, observer));

const createMockHttpClient = (buildReason: BuildReason) => {
  const runner = vi.fn<Parameters<typeof HttpClient.make>[0]>((request) =>
    Effect.fail(
      new HttpClientError.HttpClientError({ reason: buildReason(request) }),
    ),
  );
  return { client: HttpClient.make(runner), runner };
};

test("postEarlyAccess sends four waitlist fields, omits honeypot and forbidden headers, preserves query, and does not send accept: application/json", async () => {
  const captured: unknown[] = [];
  server.use(
    mswHttp.post(EARLY_ACCESS_ENDPOINT_BASE_URL, async ({ request }) => {
      const body: unknown = await request.json();
      captured.push([
        request.url,
        request.headers.get("content-type"),
        request.headers.get("accept"),
        body,
        getForbiddenHeaders(request),
      ]);
      return new HttpResponse(null, { status: NO_CONTENT_STATUS_CODE });
    }),
  );
  const rowWithHoneypot = {
    ...WAITLIST_ROW,
    companyWebsite: "https://spam.invalid",
  };
  const observer = createDiagnosticsObserver();
  const exit = await runEarlyAccess(postEarlyAccess(rowWithHoneypot), observer);
  expect.assert(Exit.isSuccess(exit));
  expect(captured).toStrictEqual([
    [
      EARLY_ACCESS_ENDPOINT_URL,
      "application/json",
      "*/*",
      WAITLIST_ROW,
      EXPECTED_OMITTED_HEADERS,
    ],
  ]);
  expect(observer.startAttempt).toHaveBeenCalledExactlyOnceWith(FIRST_ATTEMPT);
  expect(observer.attempt).toHaveBeenCalledExactlyOnceWith(
    FIRST_ATTEMPT,
    NO_CONTENT_STATUS_CODE,
  );
  expect(observer.retry).not.toHaveBeenCalled();
});

test("postEarlyAccess sends four design-partner fields and records 200 attempt status", async () => {
  const bodies: unknown[] = [];
  server.use(
    mswHttp.post(EARLY_ACCESS_ENDPOINT_BASE_URL, async ({ request }) => {
      bodies.push(await request.json());
      return HttpResponse.json({ ok: true });
    }),
  );
  const observer = createDiagnosticsObserver();
  const exit = await runEarlyAccess(
    postEarlyAccess(DESIGN_PARTNER_ROW),
    observer,
  );
  expect.assert(Exit.isSuccess(exit));
  expect(bodies).toStrictEqual([DESIGN_PARTNER_ROW]);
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
  "postEarlyAccess treats HTTP %i at the 2xx/3xx boundary (success=%s)",
  async (statusCode, isExpectedSuccess) => {
    const onPost = vi.fn(() => new HttpResponse(null, { status: statusCode }));
    server.use(mswHttp.post(EARLY_ACCESS_ENDPOINT_BASE_URL, onPost));
    const observer = createDiagnosticsObserver();
    const exit = await runEarlyAccess(waitlistPostProgram, observer);
    expect(summarizeExit(exit)).toStrictEqual({
      code: isExpectedSuccess ? null : "EARLY_ACCESS_STATUS",
      delay: undefined,
      isSuccess: isExpectedSuccess,
      status: isExpectedSuccess ? undefined : statusCode,
    });
    expect(onPost).toHaveBeenCalledOnce();
    expect(observer.attempt).toHaveBeenCalledExactlyOnceWith(
      FIRST_ATTEMPT,
      statusCode,
    );
    expect(observer.retry).not.toHaveBeenCalled();
  },
);

test("postEarlyAccess fails with EARLY_ACCESS_STATUS on 503 without retrying and records attempt status", async () => {
  const onPost = vi.fn(
    () =>
      new HttpResponse("unavailable", {
        status: SERVICE_UNAVAILABLE_STATUS_CODE,
      }),
  );
  server.use(mswHttp.post(EARLY_ACCESS_ENDPOINT_BASE_URL, onPost));
  const observer = createDiagnosticsObserver();
  const failed = extractFailure(
    await runEarlyAccess(waitlistPostProgram, observer),
  );
  expect(failed).toMatchObject({
    code: "EARLY_ACCESS_STATUS",
    status: SERVICE_UNAVAILABLE_STATUS_CODE,
  });
  expect(onPost).toHaveBeenCalledOnce();
  expect(observer.startAttempt).toHaveBeenCalledExactlyOnceWith(FIRST_ATTEMPT);
  expect(observer.attempt).toHaveBeenCalledExactlyOnceWith(
    FIRST_ATTEMPT,
    SERVICE_UNAVAILABLE_STATUS_CODE,
  );
  expect(observer.retry).not.toHaveBeenCalled();
});

test("postEarlyAccess fails with EARLY_ACCESS_TRANSPORT on network error without retrying", async () => {
  const onPost = vi.fn(() => HttpResponse.error());
  server.use(mswHttp.post(EARLY_ACCESS_ENDPOINT_BASE_URL, onPost));
  const observer = createDiagnosticsObserver();
  const failed = extractFailure(
    await runEarlyAccess(waitlistPostProgram, observer),
  );
  expect(failed.code).toBe("EARLY_ACCESS_TRANSPORT");
  expect(onPost).toHaveBeenCalledOnce();
  expect(observer.startAttempt).toHaveBeenCalledExactlyOnceWith(FIRST_ATTEMPT);
  expect(observer.attempt).not.toHaveBeenCalled();
  expect(observer.retry).not.toHaveBeenCalled();
});

test.each(["InvalidUrlError", "EncodeError"] as const)(
  "postEarlyAccess dies on %s without retry",
  async (errorTag) => {
    const { client } = createMockHttpClient((request) => {
      const options = { cause: new TypeError(errorTag), request };
      return errorTag === "InvalidUrlError"
        ? new HttpClientError.InvalidUrlError(options)
        : new HttpClientError.EncodeError(options);
    });
    const observer = createDiagnosticsObserver();
    const programWithClient = Effect.provideService(
      waitlistPostProgram,
      HttpClient.HttpClient,
      client,
    );
    const exit = await runEarlyAccess(programWithClient, observer);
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

test("postEarlyAccess interrupts pre-aborted caller signal before dispatch", async () => {
  vi.useFakeTimers();
  const abortable = createAbortableFetch("headers");
  const fetchMock = stubFetchSequence(abortable.fetchMock);
  const controller = new AbortController();
  controller.abort();
  const observer = createDiagnosticsObserver();
  const exit = await Effect.runPromiseExit(
    provideEarlyAccessServices(waitlistPostProgram, observer),
    controller,
  );
  expect.assert(Exit.isFailure(exit));
  expect(Cause.hasInterrupts(exit.cause)).toBe(true);
  expect(fetchMock).not.toHaveBeenCalled();
  expect(observer.startAttempt).not.toHaveBeenCalled();
});

test("postEarlyAccess succeeds at 4999 ms before the timeout", async () => {
  vi.useFakeTimers();
  stubFetchSequence(
    createDelayedResponse(
      EARLY_ACCESS_TIMEOUT_MS - ONE_MILLISECOND_MS,
      () => new Response(null, { status: NO_CONTENT_STATUS_CODE }),
    ),
  );
  const exitPromise = runEarlyAccess(waitlistPostProgram);
  await advanceTimersByMs(EARLY_ACCESS_TIMEOUT_MS - ONE_MILLISECOND_MS);
  expect.assert(Exit.isSuccess(await exitPromise));
});

test("postEarlyAccess times out at 5000 ms without retry on stalled headers", async () => {
  vi.useFakeTimers();
  const { fetchMock, signals } = createAbortableFetch("headers");
  vi.stubGlobal("fetch", fetchMock);
  const observer = createDiagnosticsObserver();
  const settled = vi.fn();
  const exitPromise = runEarlyAccess(waitlistPostProgram, observer);
  void exitPromise.then(settled);
  await advanceTimersByMs(EARLY_ACCESS_TIMEOUT_MS - ONE_MILLISECOND_MS);
  expect(settled).not.toHaveBeenCalled();
  await advanceTimersByMs(ONE_MILLISECOND_MS);
  expect(settled).toHaveBeenCalledOnce();
  expect(extractFailure(await exitPromise).code).toBe("EARLY_ACCESS_TIMEOUT");
  expect(fetchMock).toHaveBeenCalledOnce();
  expect(signals[0]?.aborted).toBe(true);
  expect(observer.retry).not.toHaveBeenCalled();
});

test.each([
  [OK_STATUS_CODE, true],
  [SERVICE_UNAVAILABLE_STATUS_CODE, false],
] as const)(
  "postEarlyAccess closes loopback socket when an unfinished HTTP %i response ends (success=%s)",
  async (statusCode, isExpectedSuccess) => {
    const unfinishedServer = await openUnfinishedBodyServer(statusCode);
    const endpointUrl = `${unfinishedServer.baseUrl}/early-access`;
    try {
      server.use(mswHttp.post(endpointUrl, passthrough));
      const observer = createDiagnosticsObserver();
      const exit = await runEarlyAccess(
        withEarlyAccessEndpoint(endpointUrl),
        observer,
      );
      expect(summarizeExit(exit)).toStrictEqual({
        code: isExpectedSuccess ? null : "EARLY_ACCESS_STATUS",
        delay: undefined,
        isSuccess: isExpectedSuccess,
        status: isExpectedSuccess ? undefined : statusCode,
      });
      await unfinishedServer.waitForSocketClose(FIRST_ATTEMPT);
      expect(unfinishedServer.getRequestCount()).toBe(FIRST_ATTEMPT);
      expect(observer.attempt).toHaveBeenCalledExactlyOnceWith(
        FIRST_ATTEMPT,
        statusCode,
      );
    } finally {
      await unfinishedServer.close();
    }
  },
  LOOPBACK_TEST_TIMEOUT_MS,
);
