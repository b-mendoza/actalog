import { setResponseHeader } from "@tanstack/react-start/server";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import type * as HttpClient from "effect/http/HttpClient";
import type * as HttpClientError from "effect/http/HttpClientError";
import * as Layer from "effect/Layer";
import * as Logger from "effect/Logger";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";

import type { Environment } from "#/shared/config/env/environment.mod.server";
import {
  decodeEnvironment,
  environmentRepair,
  environmentSchema,
  EnvironmentService,
  metadataSchema,
} from "#/shared/config/env/environment.mod.server";
import {
  FORBIDDEN_STATUS_CODE,
  INTERNAL_SERVER_ERROR_STATUS_CODE,
} from "#/shared/constants/http/status-codes/status-codes.mod";
import type {
  Diagnostics,
  Operation,
  ReportOperation,
} from "#/shared/libs/effect/diagnostics.mod.server";
import {
  createDiagnostics,
  DiagnosticsService,
  requestFields,
  writeEarlyFailure,
} from "#/shared/libs/effect/diagnostics.mod.server";
import type { RequestFailure } from "#/shared/libs/effect/failure.mod.server";
import {
  destination,
  serializeBatch,
} from "#/shared/libs/effect/telemetry.mod.server";

declare const SERVER_BUILD_ID: string | undefined;

const LOCAL_BUILD_ID = "local";
const BUILD_ID =
  typeof SERVER_BUILD_ID === "string" ? SERVER_BUILD_ID : LOCAL_BUILD_ID;

const MAX_CAUSE_DEPTH = 5;
const REQUEST_ID_HEADER = "X-Request-ID";
const SAFE_ERROR_MESSAGE = "The request could not be completed.";
const FORBIDDEN_BODY = "Forbidden";
const CSRF_REPAIR =
  "Check the same-origin request headers and proxy origin configuration. Do not disable CSRF.";
const EMPTY_METADATA = {} as const;
const CSRF_FAILURE_DETAIL = { code: "CSRF_REJECTED" } as const;
const RUNTIME_SHARED_LAYERS = Layer.mergeAll(
  FetchHttpClient.layer,
  Logger.layer([]),
);

interface RunOptions<A> {
  signal?: AbortSignal | undefined;
  onFailure?: (failure: RequestFailure) => A;
  toRejection?: (cause: unknown) => Error;
}

type Observer = ReturnType<typeof createDiagnostics>;
type OperationSpan = ReturnType<Observer["begin"]>;
type ExportTarget = NonNullable<ReturnType<typeof destination>>;
type ExportError =
  | "partial"
  | HttpClientError.HttpClientError
  | Cause.TimeoutError
  | Cause.UnknownError;

interface RuntimeContext {
  readonly environment: Environment;
  readonly observer: Observer;
  readonly track: (operation?: Promise<unknown>) => void;
}

interface FailureContext<A> {
  readonly options: RunOptions<A> | undefined;
  readonly seen: WeakSet<Error>;
  readonly signal: AbortSignal;
  readonly span: OperationSpan;
}

function createSafeRejection(seen: WeakSet<Error>): never {
  const safe = new Error(SAFE_ERROR_MESSAGE);
  seen.add(safe);
  throw safe;
}

function isSeenInCauseChain(value: unknown, seen: WeakSet<Error>): boolean {
  let current = value;
  for (
    let depth = 0;
    depth < MAX_CAUSE_DEPTH && current instanceof Error;
    depth += 1
  ) {
    if (seen.has(current)) {
      return true;
    }
    current = current.cause;
  }
  return false;
}

function hasSeenInCauseChain(value: unknown, seen: WeakSet<Error>): boolean {
  return Result.getOrElse(
    Result.try(() => isSeenInCauseChain(value, seen)),
    () => false,
  );
}

function rejectWithTranslation(
  seen: WeakSet<Error>,
  cause: unknown,
  toRejection: ((cause: unknown) => Error) | undefined,
): never {
  if (toRejection == null) {
    return createSafeRejection(seen);
  }
  const translated = toRejection(cause);
  seen.add(translated);
  throw translated;
}

function handleDefectCause(
  cause: Cause.Cause<RequestFailure>,
  seen: WeakSet<Error>,
  span: OperationSpan,
): never {
  const defect = Cause.findDefect(cause);
  const value = Result.isSuccess(defect) ? defect.success : undefined;
  if (value instanceof Error) {
    seen.add(value);
  }
  span.end("defect", value);
  return createSafeRejection(seen);
}

function handleTypedOrUnknownCause<A>(
  cause: Cause.Cause<RequestFailure>,
  context: FailureContext<A>,
): A {
  const { options, seen, span } = context;
  const failed = Cause.findError(cause);
  if (Result.isFailure(failed)) {
    span.end("defect");
    return createSafeRejection(seen);
  }
  span.end("failure", failed.success);
  const onFailure = options?.onFailure;
  return onFailure == null
    ? rejectWithTranslation(seen, failed.success.cause, options?.toRejection)
    : onFailure(failed.success);
}

function handleFailureCause<A>(
  cause: Cause.Cause<RequestFailure>,
  context: FailureContext<A>,
): A {
  const { options, seen, signal, span } = context;
  if (Cause.hasDies(cause)) {
    return handleDefectCause(cause, seen, span);
  }
  if (Cause.hasInterrupts(cause)) {
    span.end("cancelled");
    return rejectWithTranslation(seen, signal.reason, options?.toRejection);
  }
  return handleTypedOrUnknownCause(cause, context);
}

function makeRuntime(request: Request, context: RuntimeContext) {
  const { environment, observer, track } = context;
  const seen = new WeakSet<Error>();
  const baseLayer = Layer.merge(
    Layer.succeed(EnvironmentService, environment),
    RUNTIME_SHARED_LAYERS,
  );

  function hasReported(value: unknown): boolean {
    return value instanceof Error && seen.has(value);
  }

  function report(operation: ReportOperation, value: unknown): void {
    if (hasSeenInCauseChain(value, seen)) {
      return;
    }
    if (value instanceof Error) {
      seen.add(value);
    }
    observer.report(operation, value);
    track();
  }

  async function execute<A>(
    operation: Operation,
    program: Effect.Effect<
      A,
      RequestFailure,
      Environment | HttpClient.HttpClient | Diagnostics
    >,
    options?: RunOptions<A>,
  ): Promise<A> {
    const span = observer.begin(operation);
    const signal =
      options?.signal == null
        ? request.signal
        : AbortSignal.any([request.signal, options.signal]);
    const layer = Layer.merge(
      baseLayer,
      Layer.succeed(DiagnosticsService, span),
    );
    const task = signal.aborted ? Effect.interrupt : program;
    const exit = await Effect.runPromiseExit(Effect.provide(task, layer), {
      signal,
    });
    if (Exit.isSuccess(exit)) {
      span.end("ok");
      return exit.value;
    }
    return handleFailureCause(exit.cause, { options, seen, signal, span });
  }

  async function run<A>(
    operation: Operation,
    program: Effect.Effect<
      A,
      RequestFailure,
      Environment | HttpClient.HttpClient | Diagnostics
    >,
    options?: RunOptions<A>,
  ): Promise<A> {
    const pending = execute(operation, program, options);
    track(pending);
    return pending;
  }

  return { run, report, hasReported };
}

export type RequestRuntime = ReturnType<typeof makeRuntime>;

function isKnownEnvironmentField(field: unknown): field is string {
  return (
    typeof field === "string" &&
    environmentSchema.members.some((member) =>
      Object.hasOwn(member.fields, field),
    )
  );
}

function createEarlyFailureResponse(
  request: Request,
  raw: NodeJS.ProcessEnv,
  detail: {
    readonly code: "CSRF_REJECTED" | "ENV_INVALID";
    readonly field?: unknown;
  },
): Response {
  const { code, field } = detail;
  const metadata = Schema.decodeUnknownResult(metadataSchema)(raw);
  const fields = requestFields(
    request,
    Result.isSuccess(metadata) ? metadata.success : EMPTY_METADATA,
    BUILD_ID,
  );
  const isCsrf = code === "CSRF_REJECTED";
  const next = isCsrf ? CSRF_REPAIR : environmentRepair(field);
  const knownField = isKnownEnvironmentField(field) ? field : undefined;
  writeEarlyFailure(fields, code, { field: knownField, next });
  return new Response(isCsrf ? FORBIDDEN_BODY : SAFE_ERROR_MESSAGE, {
    headers: { [REQUEST_ID_HEADER]: fields.request_id },
    status: isCsrf ? FORBIDDEN_STATUS_CODE : INTERNAL_SERVER_ERROR_STATUS_CODE,
  });
}

export function csrfFailure(request: Request): Response {
  return createEarlyFailureResponse(request, process.env, CSRF_FAILURE_DETAIL);
}

function hasWaitUntil(request: Request): request is Request & {
  readonly waitUntil: (promise: Promise<unknown>) => unknown;
} {
  return "waitUntil" in request && typeof request.waitUntil === "function";
}

async function settleTrackedOperation(
  operation: Promise<unknown>,
  pending: Set<Promise<unknown>>,
): Promise<void> {
  await Promise.allSettled([operation]);
  pending.delete(operation);
}

function reportExportFailure(
  observer: Observer,
  target: ExportTarget,
  cause: Cause.Cause<ExportError>,
): void {
  const failed = Cause.findError(cause);
  if (Result.isFailure(failed)) {
    observer.localExportFailure(target, "defect");
    return;
  }
  const error = failed.success;
  if (error === "partial") {
    observer.localExportFailure(target, "partial");
    return;
  }
  if (error._tag === "HttpClientError") {
    const statusCode = error.response?.status;
    observer.localExportFailure(
      target,
      statusCode == null ? "network" : "status",
      statusCode,
    );
    return;
  }
  observer.localExportFailure(
    target,
    error._tag === "TimeoutError" ? "timeout" : "ack",
  );
}

function createDelivery(
  request: Request,
  environment: Environment,
  observer: Observer,
) {
  const pending = new Set<Promise<unknown>>();
  const target = destination(environment);
  let hasFinished = false;
  let isDraining = false;

  async function flush(status?: number): Promise<void> {
    if (pending.size > 0) {
      await Promise.allSettled(pending);
      await flush(status);
      return;
    }
    if (status != null) {
      observer.complete(status);
    }
    const events = observer.drain();
    isDraining = false;
    if (target == null || events.length === 0) {
      return;
    }
    const exit = await Effect.runPromiseExit(
      serializeBatch(environment, events),
    );
    if (Exit.isFailure(exit)) {
      reportExportFailure(observer, target, exit.cause);
    }
  }

  async function runScheduledFlush(status?: number): Promise<void> {
    await Promise.resolve();
    const outcome = await Effect.runPromiseExit(
      Effect.tryPromise(async () => flush(status)),
    );
    if (target != null && Exit.isFailure(outcome)) {
      observer.localExportFailure(target, "defect");
    }
  }

  function registerBackgroundTask(
    task: Promise<unknown>,
    exportTarget: ExportTarget,
  ): void {
    const registration = Result.try(() => {
      if (!hasWaitUntil(request)) {
        return false;
      }
      request.waitUntil(task);
      return true;
    });
    if (Result.isFailure(registration) || !registration.success) {
      observer.localExportFailure(exportTarget, "host");
    }
  }

  function schedule(status?: number): void {
    isDraining = true;
    const task = runScheduledFlush(status);
    if (target != null) {
      registerBackgroundTask(task, target);
    }
  }

  function track(operation?: Promise<unknown>): void {
    if (operation != null) {
      pending.add(operation);
      void settleTrackedOperation(operation, pending);
    }
    if (hasFinished && !isDraining) {
      schedule();
    }
  }

  function finish(status: number): void {
    if (hasFinished) {
      return;
    }
    hasFinished = true;
    schedule(status);
  }

  return { finish, track };
}

export function openRequest(request: Request, raw: NodeJS.ProcessEnv) {
  const decoded = decodeEnvironment(raw);
  if (Result.isFailure(decoded)) {
    return createEarlyFailureResponse(request, raw, {
      code: "ENV_INVALID",
      field: decoded.failure,
    });
  }
  const environment = decoded.success;
  const fields = requestFields(request, environment, BUILD_ID);
  setResponseHeader(REQUEST_ID_HEADER, fields.request_id);
  const observer = createDiagnostics(fields, environment.NODE_ENV);
  const { finish, track } = createDelivery(request, environment, observer);
  return {
    finish,
    runtime: makeRuntime(request, { environment, observer, track }),
  };
}
