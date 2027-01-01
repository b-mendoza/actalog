import { randomBytes } from "node:crypto";

import * as Context from "effect/Context";

import type { Environment } from "#/shared/config/env/environment.mod.server";
import { describeDefect } from "#/shared/libs/effect/defect.mod.server";
import type { RequestFailure } from "#/shared/libs/effect/failure.mod.server";
import { describeFailure } from "#/shared/libs/effect/failure.mod.server";

type Timing = "retry_after" | "backoff";

export interface Diagnostics {
  startAttempt: (attempt: number) => void;
  attempt: (attempt: number, status: number) => void;
  retry: (delay: number, reason: "network" | "status", timing: Timing) => void;
}

export const DiagnosticsService = Context.Service<Diagnostics>(
  "frontend/Diagnostics",
);

const SERVICE_NAME = "actalog-frontend";
const REQUEST_ID_BYTES = 16;
const REFERENCE_HEX_LENGTH = 16;
const SPAN_ID_BYTES = 8;
const UNIX_NANO_MILLISECOND_SUFFIX = "000000";
const HTTP_FORBIDDEN = 403;
const HTTP_CLIENT_CLOSED_REQUEST = 499;
const HTTP_INTERNAL_SERVER_ERROR = 500;
const SESSION_ID_HEADER = "X-POSTHOG-SESSION-ID";
const SESSION_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iv;

const SOURCE = {
  "early_access.store": "saveEarlyAccess",
  "products.getMessage": "getHealth",
  "landing.data": "getLandingPageData",
  "site.origin": "getSiteOrigin",
  "analytics.config": "getPostHogBrowserConfig",
  "ssr.loader": "loader",
  "server.function": "serverFunctionErrorsMiddleware",
  request: "appBindingsMiddleware",
  trpc: "trpcRequestHandler",
} as const;

export type ReportOperation =
  | "ssr.loader"
  | "server.function"
  | "request"
  | "trpc";
export type Operation = Exclude<keyof typeof SOURCE, ReportOperation>;

type Fields = ReturnType<typeof requestFields>;
type Outcome = "ok" | "failure" | "cancelled" | "defect";
type Level = "INFO" | "WARN" | "ERROR";
type Extra = Readonly<Record<string, string | number>>;
type OperationEndArguments =
  | ["failure", RequestFailure]
  | ["defect", unknown?]
  | ["ok" | "cancelled", undefined?];

interface ActiveAttempt {
  span: Span;
  attemptNumber: number;
  status?: number;
}

const EMPTY_EXTRA: Extra = {};

const REQUEST_STARTED_DETAIL = {
  event: "request.started",
  extra: EMPTY_EXTRA,
  level: "INFO",
  operation: "request",
  outcome: "pending",
} as const;

const EARLY_FAILURE_METADATA = {
  CSRF_REJECTED: {
    cause_kind: "origin_policy",
    level: "WARN",
    message: "The request failed CSRF validation.",
    operation: "csrf.check",
    status: HTTP_FORBIDDEN,
  },
  ENV_INVALID: {
    cause_kind: "invalid_configuration",
    level: "ERROR",
    message: "The frontend environment is invalid.",
    operation: "environment.decode",
    status: HTTP_INTERNAL_SERVER_ERROR,
  },
} as const;

const DEFECT_EVENT_BASE = {
  cause_kind: "defect",
  code: "UNEXPECTED_DEFECT",
  message: "The server operation failed unexpectedly.",
  next: "Open the first application frame at the logged release and reproduce with synthetic input. Reconcile writes before replay.",
} as const;

const CANCELLED_EVENT_EXTRA: Extra = {
  cause_kind: "cancelled",
  code: "REQUEST_CANCELLED",
  message: "The caller cancelled the operation.",
  next: "Check the caller disconnect or cancellation.",
};

const UNKNOWN_REQUEST_FAILURE_BASE = {
  cause_kind: "http_status",
  code: "REQUEST_FAILED",
  message: "The server returned an error without an observed cause.",
  next: "Inspect the request ID in the platform logs at this release.",
} as const;

const EXPORT_FAILURE_BASE = {
  code: "TELEMETRY_EXPORT_FAILED",
  duration_ms: 0,
  event: "export.failed",
  level: "WARN",
  message: "The diagnostic export failed.",
  next: "Check collector availability, region and project token. Use local logs for this request.",
  operation: "telemetry.export",
  outcome: "failure",
} as const;

export function requestFields(
  request: Request,
  metadata: Partial<
    Pick<
      Environment,
      "NODE_ENV" | "VERCEL_ENV" | "VERCEL_GIT_COMMIT_SHA" | "RELEASE_SHA"
    >
  >,
  buildId: string,
) {
  const requestId = randomBytes(REQUEST_ID_BYTES).toString("hex");
  const sessionHeader = request.headers.get(SESSION_ID_HEADER);
  return {
    request_id: requestId,
    reference: requestId.slice(0, REFERENCE_HEX_LENGTH),
    deployment_environment:
      metadata.VERCEL_ENV ?? metadata.NODE_ENV ?? "unknown",
    release: metadata.VERCEL_GIT_COMMIT_SHA ?? metadata.RELEASE_SHA ?? buildId,
    ...(sessionHeader != null &&
      SESSION_ID_PATTERN.test(sessionHeader) && {
        sessionId: sessionHeader.toLowerCase(),
      }),
  };
}

const start = () => {
  const id = randomBytes(SPAN_ID_BYTES).toString("hex");
  const at = Date.now();
  const tick = performance.now();
  return { at, id, tick };
};

type Span = ReturnType<typeof start>;

function formatDevelopmentLine(
  fields: Fields,
  event: Extra,
  line: string,
): string {
  const {
    duration_ms: durationMs,
    level,
    message,
    next,
    operation,
    outcome,
  } = event;
  const nextSuffix =
    typeof next === "string" && next !== "" ? ` Next: ${next}` : "";
  return `${String(level)} ${fields.reference} ${String(operation)} ${String(outcome)} ${String(durationMs)}ms ${String(message)}${nextSuffix} ${line}`;
}

function write(fields: Fields, event: Extra, isDevelopment: boolean): void {
  const record = { "service.name": SERVICE_NAME, ...fields, ...event };
  const line = JSON.stringify(record);
  const formatted = isDevelopment
    ? formatDevelopmentLine(fields, event, line)
    : line;
  process.stdout.write(`${formatted}\n`);
}

export function writeEarlyFailure(
  fields: Fields,
  code: "CSRF_REJECTED" | "ENV_INVALID",
  detail: { readonly next: string; readonly field?: string | undefined },
): void {
  const metadata = EARLY_FAILURE_METADATA[code];
  const { field, next } = detail;
  write(
    fields,
    {
      ...metadata,
      code,
      duration_ms: 0,
      event: "request.completed",
      next,
      outcome: "failure",
      time: new Date().toISOString(),
      ...(field != null && field !== "" && { field }),
    },
    fields.deployment_environment === "development",
  );
}

function defectFields(value: unknown): Extra {
  const { error_class: errorClass, frames } = describeDefect(value);
  const frameEntries = frames.map((frame, index): [string, string] => [
    `frame_${index}`,
    `${frame.function} ${frame.file}:${frame.line}:${frame.column}`,
  ]);
  return {
    ...DEFECT_EVENT_BASE,
    error_class: errorClass,
    frame_count: frames.length,
    ...Object.fromEntries(frameEntries),
  };
}

function project(
  fields: Fields,
  span: Span,
  detail: {
    parent?: string;
    operation: keyof typeof SOURCE;
    event: string;
    level: Level;
    outcome: Outcome | "pending";
    extra: Extra;
  },
) {
  const { event, extra, level, operation, outcome, parent } = detail;
  const now = Date.now();
  const attributes = {
    ...fields,
    "service.name": SERVICE_NAME,
    time: new Date(now).toISOString(),
    span_id: span.id,
    ...(parent != null && parent !== "" && { parent_span_id: parent }),
    operation,
    event,
    level,
    outcome,
    message: event,
    source: SOURCE[operation],
    duration_ms: Math.max(0, Math.round(performance.now() - span.tick)),
    ...extra,
  };
  return {
    attributes,
    startTimeUnixNano: `${span.at}${UNIX_NANO_MILLISECOND_SUFFIX}`,
    endTimeUnixNano: `${now}${UNIX_NANO_MILLISECOND_SUFFIX}`,
  };
}

export type SafeEvent = ReturnType<typeof project>;

function resolveEndExtra(argumentsTuple: OperationEndArguments): Extra {
  const [result, cause] = argumentsTuple;
  if (result === "failure") {
    return describeFailure(cause);
  }
  if (result === "defect") {
    return defectFields(cause);
  }
  if (result === "cancelled") {
    return CANCELLED_EVENT_EXTRA;
  }
  return EMPTY_EXTRA;
}

function resolveRequestOutcome(current: Outcome, result: Outcome): Outcome {
  return result === "defect" ||
    current === "ok" ||
    (result === "failure" && current === "cancelled")
    ? result
    : current;
}

function resolveOperationLevel(result: Outcome, extra: Extra): Level {
  if (result === "ok") {
    return "INFO";
  }
  if (result === "cancelled" || extra["code"] === "EARLY_ACCESS_INVALID") {
    return "WARN";
  }
  return "ERROR";
}

export function createDiagnostics(
  fields: Fields,
  mode: Environment["NODE_ENV"] | "unknown",
) {
  type ExportCause =
    | "host"
    | "timeout"
    | "network"
    | "status"
    | "partial"
    | "ack"
    | "defect";
  const events: SafeEvent[] = [];
  const root = start();
  const isDevelopment = mode === "development";
  let outcome: Outcome = "ok";

  function record(span: Span, detail: Parameters<typeof project>[2]): void {
    const item = project(fields, span, detail);
    events.push(item);
    write(fields, item.attributes, isDevelopment);
  }

  record(root, REQUEST_STARTED_DETAIL);

  function begin(operation: keyof typeof SOURCE) {
    const operationSpan = start();
    record(operationSpan, {
      event: "operation.started",
      extra: EMPTY_EXTRA,
      level: "INFO",
      operation,
      outcome: "pending",
      parent: root.id,
    });
    let activeAttempt: ActiveAttempt | undefined = undefined;

    function closeAttempt(result: Outcome, extra: Extra): void {
      if (activeAttempt == null) {
        return;
      }
      const { attemptNumber, span, status } = activeAttempt;
      record(span, {
        event: "attempt.completed",
        extra: {
          attempt: attemptNumber,
          ...(status != null && status !== 0 && { dependency_status: status }),
          ...extra,
        },
        level: result === "ok" ? "INFO" : "WARN",
        operation,
        outcome: result,
        parent: operationSpan.id,
      });
      activeAttempt = undefined;
    }

    const observer: Diagnostics = {
      startAttempt(attemptNumber) {
        activeAttempt = { attemptNumber, span: start() };
      },
      attempt(attemptNumber, status) {
        if (activeAttempt?.attemptNumber === attemptNumber) {
          activeAttempt.status = status;
        }
      },
      retry(delay, reason, timing) {
        const retryExtra: Extra = {
          retry_delay_ms: delay,
          retry_reason: reason,
          retry_timing: timing,
        };
        closeAttempt("failure", retryExtra);
        record(operationSpan, {
          event: "retry.scheduled",
          extra: retryExtra,
          level: "WARN",
          operation,
          outcome: "pending",
          parent: root.id,
        });
      },
    };

    function end(...argumentsTuple: OperationEndArguments): void {
      const [result] = argumentsTuple;
      const extra = resolveEndExtra(argumentsTuple);
      outcome = resolveRequestOutcome(outcome, result);
      closeAttempt(result, EMPTY_EXTRA);
      record(operationSpan, {
        event: "operation.completed",
        extra,
        level: resolveOperationLevel(result, extra),
        operation,
        outcome: result,
        parent: root.id,
      });
    }

    return { ...observer, end };
  }

  function report(operation: ReportOperation, error: unknown): void {
    begin(operation).end("defect", error);
  }

  function complete(status: number): void {
    const isUnexplainedServerError =
      outcome === "ok" && status >= HTTP_INTERNAL_SERVER_ERROR;
    if (isUnexplainedServerError) {
      outcome = "failure";
    } else if (outcome === "ok" && status === HTTP_CLIENT_CLOSED_REQUEST) {
      outcome = "cancelled";
    }
    const extra: Extra = isUnexplainedServerError
      ? { ...UNKNOWN_REQUEST_FAILURE_BASE, status }
      : { status };
    record(root, {
      event: "request.completed",
      extra,
      level: outcome === "ok" ? "INFO" : "WARN",
      operation: "request",
      outcome,
    });
  }

  function localExportFailure(
    kind: "logs" | "traces",
    cause: ExportCause,
    status?: number,
  ): void {
    write(
      fields,
      {
        ...EXPORT_FAILURE_BASE,
        cause_kind: cause,
        target: kind,
        time: new Date().toISOString(),
        ...(status != null && status !== 0 && { dependency_status: status }),
      },
      isDevelopment,
    );
  }

  return {
    begin,
    report,
    complete,
    drain: () => events.splice(0),
    localExportFailure,
  };
}
