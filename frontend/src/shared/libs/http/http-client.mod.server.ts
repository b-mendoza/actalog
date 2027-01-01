import * as Clock from "effect/Clock";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Headers from "effect/http/Headers";
import * as HttpClient from "effect/http/HttpClient";
import type * as HttpClientError from "effect/http/HttpClientError";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import type * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";

import type { Environment } from "#/shared/config/env/environment.mod.server";
import { EnvironmentService } from "#/shared/config/env/environment.mod.server";
import {
  BAD_GATEWAY_STATUS_CODE,
  GATEWAY_TIMEOUT_STATUS_CODE,
  INTERNAL_SERVER_ERROR_STATUS_CODE,
  MULTIPLE_CHOICES_STATUS_CODE,
  OK_STATUS_CODE,
} from "#/shared/constants/http/status-codes/status-codes.mod";
import type { Diagnostics } from "#/shared/libs/effect/diagnostics.mod.server";
import { DiagnosticsService } from "#/shared/libs/effect/diagnostics.mod.server";
import type { RequestFailure } from "#/shared/libs/effect/failure.mod.server";
import { failure, systemCode } from "#/shared/libs/effect/failure.mod.server";

const HEALTH_PATH = "/api/health";
const FIRST_ATTEMPT = 1;
const SECOND_ATTEMPT = 2;
const HEALTH_ATTEMPT_TIMEOUT_MS = 3000;
const HEALTH_TOTAL_TIMEOUT_MS = 5000;
const EARLY_ACCESS_TIMEOUT_MS = 5000;
const RETRY_DELAY_CAP_MS = 250;
const MILLISECONDS_PER_SECOND = 1000;
const UNIX_TIMESTAMP_SECONDS_THRESHOLD = 1_000_000_000;
const REQUEST_TIMEOUT_STATUS_CODE = 408;
const CONTENT_TOO_LARGE_STATUS_CODE = 413;
const TOO_MANY_REQUESTS_STATUS_CODE = 429;
const SERVICE_UNAVAILABLE_STATUS_CODE = 503;
const UNIX_RESET_HEADER_SUFFIX = "reset";
const WHOLE_SECONDS_PATTERN = /^\d+$/v;

const RETRYABLE_HEALTH_STATUS_CODES: ReadonlySet<number> = new Set([
  REQUEST_TIMEOUT_STATUS_CODE,
  CONTENT_TOO_LARGE_STATUS_CODE,
  TOO_MANY_REQUESTS_STATUS_CODE,
  INTERNAL_SERVER_ERROR_STATUS_CODE,
  BAD_GATEWAY_STATUS_CODE,
  SERVICE_UNAVAILABLE_STATUS_CODE,
  GATEWAY_TIMEOUT_STATUS_CODE,
]);

const TIMED_RETRY_STATUS_CODES: ReadonlySet<number> = new Set([
  CONTENT_TOO_LARGE_STATUS_CODE,
  TOO_MANY_REQUESTS_STATUS_CODE,
  SERVICE_UNAVAILABLE_STATUS_CODE,
]);

const RETRY_TIMING_HEADER_NAMES = [
  "retry-after",
  "ratelimit-reset",
  "x-ratelimit-retry-after",
  "x-ratelimit-reset",
  "x-rate-limit-reset",
] as const;

const RECOGNIZED_NETWORK_ERROR_MESSAGES: ReadonlySet<string> = new Set([
  "fetch failed",
  "terminated",
  "Failed to fetch",
]);

const BACKOFF_RETRY_TIMING = {
  delay: RETRY_DELAY_CAP_MS,
  timing: "backoff",
} as const;

const EMPTY_FAILURE_DETAILS = {} as const;
const HEALTH_REQUEST_OPTIONS = { acceptJson: true } as const;

const HEALTH_ATTEMPT_TIMEOUT_OPTIONS = {
  duration: HEALTH_ATTEMPT_TIMEOUT_MS,
  orElse: () => Effect.fail(failure("BACKEND_ATTEMPT_TIMEOUT", null)),
} as const;

const HEALTH_TOTAL_TIMEOUT_OPTIONS = {
  duration: HEALTH_TOTAL_TIMEOUT_MS,
  orElse: () => Effect.fail(failure("BACKEND_TOTAL_TIMEOUT", null)),
} as const;

const EARLY_ACCESS_TIMEOUT_OPTIONS = {
  duration: EARLY_ACCESS_TIMEOUT_MS,
  orElse: () => Effect.fail(failure("EARLY_ACCESS_TIMEOUT", null)),
} as const;

interface RetryTiming {
  readonly delay: number;
  readonly timing: "retry_after" | "backoff";
}

type TransportFailureCode = "EARLY_ACCESS_TRANSPORT" | "BACKEND_TRANSPORT";
type HttpClientServices = Environment | Diagnostics | HttpClient.HttpClient;

const shouldDisableAutomaticTracing = () => true;

// Pause one microtask so Effect.runPromiseExit observes an already-aborted signal before dispatch.
const yieldBeforeDispatch = Effect.promise(async () => {
  await Promise.resolve();
});

// FetchHttpClient emits b3 and traceparent headers unless client tracing is disabled.
function withoutAutomaticTracing<A, E, R>(
  effect: Effect.Effect<A, E, R>,
): Effect.Effect<A, E, R> {
  return effect.pipe(
    Effect.provideService(
      HttpClient.TracerDisabledWhen,
      shouldDisableAutomaticTracing,
    ),
    Effect.provideService(HttpClient.TracerPropagationEnabled, false),
  );
}

function isSuccessStatus(status: number): boolean {
  return status >= OK_STATUS_CODE && status < MULTIPLE_CHOICES_STATUS_CODE;
}

function isUnixTimestampReset(
  headerName: string,
  headerValue: string,
): boolean {
  return (
    headerName.endsWith(UNIX_RESET_HEADER_SUFFIX) &&
    WHOLE_SECONDS_PATTERN.test(headerValue) &&
    Number(headerValue) >= UNIX_TIMESTAMP_SECONDS_THRESHOLD
  );
}

function parseRetryHeaderTiming(
  headerName: string,
  rawValue: string,
  nowMillis: number,
): RetryTiming {
  const trimmedValue = rawValue.trim();
  const parsed = Headers.parseRetryAfter(trimmedValue);
  if (Result.isFailure(parsed)) {
    return BACKOFF_RETRY_TIMING;
  }
  const rawDelayMillis = isUnixTimestampReset(headerName, trimmedValue)
    ? Math.max(0, Number(trimmedValue) * MILLISECONDS_PER_SECOND - nowMillis)
    : Duration.toMillis(Headers.retryAfterDelay(parsed.success, nowMillis));
  return {
    delay: Math.min(RETRY_DELAY_CAP_MS, rawDelayMillis),
    timing: "retry_after",
  };
}

function computeRetryTiming(
  status: number,
  headers: Headers.Headers,
  nowMillis: number,
): RetryTiming | undefined {
  if (!RETRYABLE_HEALTH_STATUS_CODES.has(status)) {
    return undefined;
  }
  const headerName = TIMED_RETRY_STATUS_CODES.has(status)
    ? RETRY_TIMING_HEADER_NAMES.find((name) => headers[name] != null)
    : undefined;
  if (headerName == null) {
    return status === CONTENT_TOO_LARGE_STATUS_CODE
      ? undefined
      : BACKOFF_RETRY_TIMING;
  }
  return parseRetryHeaderTiming(
    headerName,
    headers[headerName] ?? "",
    nowMillis,
  );
}

function isRecognizedNetworkCause(cause: unknown): boolean {
  return (
    systemCode(cause) != null ||
    (cause instanceof TypeError &&
      RECOGNIZED_NETWORK_ERROR_MESSAGES.has(cause.message))
  );
}

function classifyTransportError(
  error: HttpClientError.HttpClientError,
  code: TransportFailureCode,
): Effect.Effect<never, RequestFailure> {
  const { reason } = error;
  if (reason._tag !== "TransportError") {
    return Effect.die(error);
  }
  const { cause } = reason;
  const retryDetails =
    code === "BACKEND_TRANSPORT" && isRecognizedNetworkCause(cause)
      ? BACKOFF_RETRY_TIMING
      : EMPTY_FAILURE_DETAILS;
  return Effect.fail(failure(code, cause, retryDetails));
}

function failHealthStatus(
  response: HttpClientResponse.HttpClientResponse,
): Effect.Effect<never, RequestFailure> {
  const { headers, status } = response;
  return Clock.currentTimeMillis.pipe(
    Effect.flatMap((nowMillis) => {
      const timing = computeRetryTiming(status, headers, nowMillis);
      return Effect.fail(
        failure("BACKEND_STATUS", status, { status, ...timing }),
      );
    }),
  );
}

function handleHealthResponse<S extends Schema.ConstraintDecoder<unknown>>(
  schema: S,
  response: HttpClientResponse.HttpClientResponse,
): Effect.Effect<S["Type"], RequestFailure> {
  return isSuccessStatus(response.status)
    ? response.json.pipe(
        Effect.mapError((error) => failure("BACKEND_BODY", error.reason.cause)),
        Effect.flatMap((body) =>
          Schema.decodeUnknownEffect(schema)(body).pipe(
            Effect.mapError((error) => failure("BACKEND_SCHEMA", error)),
          ),
        ),
      )
    : failHealthStatus(response);
}

function requestHealthAttempt<S extends Schema.ConstraintDecoder<unknown>>(
  schema: S,
  attemptNumber: number,
): Effect.Effect<S["Type"], RequestFailure, HttpClientServices> {
  return Effect.gen(function* () {
    const environment = yield* EnvironmentService;
    const observer = yield* DiagnosticsService;
    const client = HttpClient.withScope(yield* HttpClient.HttpClient);
    observer.startAttempt(attemptNumber);
    const response = yield* client
      .get(
        new URL(HEALTH_PATH, environment.BACKEND_URL),
        HEALTH_REQUEST_OPTIONS,
      )
      .pipe(
        Effect.catchTag("HttpClientError", (error) =>
          classifyTransportError(error, "BACKEND_TRANSPORT"),
        ),
      );
    observer.attempt(attemptNumber, response.status);
    return yield* handleHealthResponse(schema, response);
  }).pipe(
    withoutAutomaticTracing,
    Effect.scoped,
    Effect.timeoutOrElse(HEALTH_ATTEMPT_TIMEOUT_OPTIONS),
  );
}

function retryHealthAttempt<S extends Schema.ConstraintDecoder<unknown>>(
  schema: S,
  error: RequestFailure,
): Effect.Effect<S["Type"], RequestFailure, HttpClientServices> {
  const { code, delay, timing = "backoff" } = error;
  if (delay == null) {
    return Effect.fail(error);
  }
  return Effect.gen(function* () {
    const observer = yield* DiagnosticsService;
    observer.retry(
      delay,
      code === "BACKEND_STATUS" ? "status" : "network",
      timing,
    );
    yield* Effect.sleep(delay);
    return yield* requestHealthAttempt(schema, SECOND_ATTEMPT);
  });
}

function checkEarlyAccessStatus(
  status: number,
): Effect.Effect<void, RequestFailure> {
  return isSuccessStatus(status)
    ? Effect.void
    : Effect.fail(failure("EARLY_ACCESS_STATUS", status, { status }));
}

export function getHealth<S extends Schema.ConstraintDecoder<unknown>>(
  schema: S,
): Effect.Effect<S["Type"], RequestFailure, HttpClientServices> {
  return yieldBeforeDispatch.pipe(
    Effect.andThen(requestHealthAttempt(schema, FIRST_ATTEMPT)),
    Effect.catchTag("RequestFailure", (error) =>
      retryHealthAttempt(schema, error),
    ),
    Effect.timeoutOrElse(HEALTH_TOTAL_TIMEOUT_OPTIONS),
  );
}

export function postEarlyAccess(
  row: Readonly<Record<"email" | "form" | "framework" | "incident", string>>,
): Effect.Effect<void, RequestFailure, HttpClientServices> {
  return Effect.gen(function* () {
    yield* yieldBeforeDispatch;
    const environment = yield* EnvironmentService;
    const client = HttpClient.withScope(yield* HttpClient.HttpClient);
    const observer = yield* DiagnosticsService;
    const payload = {
      email: row.email,
      form: row.form,
      framework: row.framework,
      incident: row.incident,
    };
    const request = HttpClientRequest.post(
      environment.EARLY_ACCESS_ENDPOINT,
    ).pipe(HttpClientRequest.bodyJsonUnsafe(payload));
    observer.startAttempt(FIRST_ATTEMPT);
    const response = yield* client
      .execute(request)
      .pipe(
        Effect.catchTag("HttpClientError", (error) =>
          classifyTransportError(error, "EARLY_ACCESS_TRANSPORT"),
        ),
      );
    const { status } = response;
    observer.attempt(FIRST_ATTEMPT, status);
    yield* checkEarlyAccessStatus(status);
  }).pipe(
    withoutAutomaticTracing,
    Effect.scoped,
    Effect.timeoutOrElse(EARLY_ACCESS_TIMEOUT_OPTIONS),
  );
}
