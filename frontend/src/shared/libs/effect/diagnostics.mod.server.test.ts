import * as Context from "effect/Context";
import { expect, test, vi } from "vitest";

import type { SafeEvent } from "#/shared/libs/effect/diagnostics.mod.server";
import {
  createDiagnostics,
  DiagnosticsService,
  requestFields,
  writeEarlyFailure,
} from "#/shared/libs/effect/diagnostics.mod.server";
import { failure } from "#/shared/libs/effect/failure.mod.server";

const HEX_32 = /^[0-9a-f]{32}$/v;
const HEX_16 = /^[0-9a-f]{16}$/v;
const SESSION_A = "01955c6e-1234-7abc-8def-0123456789ab";
const SESSION_B = "01955c6e-5678-7def-9abc-fedcba987654";
const RELEASE_A = "0123456789abcdef0123456789abcdef01234567";
const RELEASE_B = "fedcba9876543210fedcba9876543210fedcba98";
const HTTP_OK = 200;
const HTTP_FORBIDDEN = 403;
const HTTP_INTERNAL = 500;
const HTTP_BAD_GATEWAY = 502;
const HTTP_UNAVAILABLE = 503;
const ATTEMPT_TWO = 2;
const RETRY_DELAY_MS = 125;
const NANOS_PER_MS = 1_000_000n;
const ROOT_URL = "https://actalog.test/";
const CSRF_NEXT =
  "Check the same-origin request headers and proxy origin configuration. Do not disable CSRF.";
const ENV_NEXT =
  "BACKEND_URL is missing or invalid. Set it to the HTTP or HTTPS URL of the backend service.";
const ALLOWED_KEYS = new Set(
  "attempt cause_kind code dependency_status deployment_environment duration_ms error_class event field frame_0 frame_1 frame_2 frame_3 frame_4 frame_count level message next operation outcome parent_span_id reference release request_id retry_delay_ms retry_reason retry_timing service.name sessionId source span_id status system_code target time".split(
    " ",
  ),
);

function captureStdout() {
  const lines: string[] = [];
  vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
    lines.push(
      typeof chunk === "string" ? chunk : new TextDecoder().decode(chunk),
    );
    return true;
  });
  return lines;
}

function expectAllowlisted(record: Record<string, unknown>): void {
  expect(
    Object.keys(record).filter((key) => !ALLOWED_KEYS.has(key)),
  ).toStrictEqual([]);
}

function parseJsonLine(line: string): Record<string, unknown> {
  expect(line.endsWith("\n")).toBe(true);
  const parsed: unknown = JSON.parse(line);
  expect.assert(
    typeof parsed === "object" && parsed != null && !Array.isArray(parsed),
  );
  const record = Object.fromEntries(Object.entries(parsed));
  expectAllowlisted(record);
  return record;
}

const parseAllJson = (lines: readonly string[]) =>
  lines.map((line) => parseJsonLine(line));
const parsePrefixed = (line: string) =>
  parseJsonLine(line.slice(line.indexOf("{")));
const sessionRequest = (session: string) =>
  new Request(ROOT_URL, { headers: { "X-POSTHOG-SESSION-ID": session } });
const rootFields = (mode: "development" | "production") =>
  requestFields(new Request(ROOT_URL), { NODE_ENV: mode }, "build-id");
const startProduction = () =>
  createDiagnostics(rootFields("production"), "production");

function drainAllowlisted(drain: () => SafeEvent[]): SafeEvent[] {
  const events = drain();
  for (const { attributes } of events) {
    expectAllowlisted(Object.fromEntries(Object.entries(attributes)));
  }
  return events;
}

const defineStack = (error: Error, lines: readonly string[]) =>
  Object.defineProperty(error, "stack", {
    configurable: true,
    value: lines.join("\n"),
  });

const textOf = (value: unknown) => (typeof value === "string" ? value : "-");
const summaryOf = (record: Record<string, unknown>) =>
  `${textOf(record["event"])}:${textOf(record["operation"])}:${textOf(record["level"])}:${textOf(record["outcome"])}:${textOf(record["parent_span_id"])}`;
const fieldsSummary = (fields: ReturnType<typeof requestFields>) =>
  `${fields.deployment_environment}|${fields.release}|${fields.sessionId ?? "-"}`;
const sessionFields = (session: string, stage: "production" | "preview") =>
  requestFields(
    sessionRequest(session),
    { NODE_ENV: "production", VERCEL_ENV: stage },
    "build",
  );
const contextOf = ({ attributes }: SafeEvent) =>
  `${attributes.request_id}|${attributes.sessionId ?? ""}|${attributes.deployment_environment}`;

test("DiagnosticsService exposes the frontend/Diagnostics context key", () => {
  const service = { attempt: vi.fn(), retry: vi.fn(), startAttempt: vi.fn() };
  const map = Context.make(DiagnosticsService, service);
  expect(DiagnosticsService.key).toBe("frontend/Diagnostics");
  expect(Context.get(map, DiagnosticsService)).toBe(service);
});

test("requestFields generates random IDs, normalizes UUIDv7 sessionId, omits invalid headers, and resolves deployment metadata", () => {
  const primary = requestFields(
    new Request(`${ROOT_URL}landing?secret=abc`, {
      headers: {
        "X-POSTHOG-DISTINCT-ID": "distinct-should-be-ignored",
        "X-POSTHOG-SESSION-ID": SESSION_A.toUpperCase(),
        "X-Request-Id": "caller-supplied-id",
      },
    }),
    {
      NODE_ENV: "production",
      RELEASE_SHA: RELEASE_B,
      VERCEL_ENV: "preview",
      VERCEL_GIT_COMMIT_SHA: RELEASE_A,
    },
    "build-fallback",
  );
  const fallback = requestFields(
    new Request(ROOT_URL),
    { NODE_ENV: "test", RELEASE_SHA: RELEASE_B },
    "build-fallback",
  );
  const unknown = requestFields(new Request(ROOT_URL), {}, "build-fallback");
  expect(primary.request_id).toMatch(HEX_32);
  expect(primary.reference).toMatch(HEX_16);
  expect(primary.request_id.startsWith(primary.reference)).toBe(true);
  expect(primary.request_id).not.toBe("caller-supplied-id");
  expect(primary).not.toHaveProperty("distinctId");
  expect(fallback).not.toHaveProperty("sessionId");
  expect(
    [primary, fallback, unknown].map((item) => fieldsSummary(item)),
  ).toStrictEqual([
    `preview|${RELEASE_A}|${SESSION_A}`,
    `test|${RELEASE_B}|-`,
    "unknown|build-fallback|-",
  ]);
});

test.each([
  "",
  "550e8400-e29b-41d4-a716-446655440000",
  "01955c6e-1234-7abc-1def-0123456789ab",
  `${SESSION_A}, ${SESSION_B}`,
  "visitor@example.com",
  `${SESSION_A}-extra`,
])(
  "requestFields omits invalid X-POSTHOG-SESSION-ID (%s) without failing",
  (headerValue) => {
    expect(
      requestFields(
        sessionRequest(headerValue),
        { NODE_ENV: "production" },
        "b",
      ),
    ).not.toHaveProperty("sessionId");
  },
);

test("privacy test emits no sentinels from any source, uses nanosecond bounds, and emits only allowlisted keys", () => {
  const sentinels = [
    "SENTINEL_AUTH_HEADER_111",
    "SENTINEL_DISTINCT_ID_222",
    "SENTINEL_ERROR_MESSAGE_333",
    "SENTINEL_MALFORMED_SESSION_444",
    "SENTINEL_NESTED_CAUSE_555",
    "SENTINEL_REQUEST_URL_666",
    "SENTINEL_UNKNOWN_CODE_777",
  ] as const;
  const [auth, distinct, message, session, nested, url, code] = sentinels;
  const stdoutLines = captureStdout();
  const beforeNs = BigInt(Date.now()) * NANOS_PER_MS;
  const fields = requestFields(
    new Request(`${ROOT_URL}${url}?q=${url}`, {
      headers: {
        Authorization: `Bearer ${auth}`,
        "X-POSTHOG-DISTINCT-ID": distinct,
        "X-POSTHOG-SESSION-ID": session,
      },
    }),
    { NODE_ENV: "production", RELEASE_SHA: RELEASE_A },
    "build-id",
  );
  const diagnostics = createDiagnostics(fields, "production");
  const inner = Object.assign(new Error(nested), { code });
  const earlyAccess = diagnostics.begin("early_access.store");
  earlyAccess.startAttempt(1);
  earlyAccess.end(
    "failure",
    failure("EARLY_ACCESS_TRANSPORT", new Error(message, { cause: inner })),
  );
  const defect = new TypeError(
    `${message}\n    at forged (/app/src/${nested}.ts:1:1)`,
  );
  defineStack(defect, [
    Error.prototype.toString.call(defect),
    "    at loader (/app/src/routes/index.tsx:14:5)",
  ]);
  diagnostics.report("ssr.loader", defect);
  diagnostics.complete(HTTP_OK);
  const afterNs = BigInt(Date.now()) * NANOS_PER_MS;
  diagnostics.localExportFailure("logs", "status", HTTP_UNAVAILABLE);
  writeEarlyFailure(fields, "CSRF_REJECTED", { next: CSRF_NEXT });

  const drained = drainAllowlisted(diagnostics.drain);
  expect(drained.length).toBeGreaterThan(0);
  expect(diagnostics.drain()).toStrictEqual([]);
  const text = [...stdoutLines, ...drained.map((item) => JSON.stringify(item))]
    .join("\n")
    .toLowerCase();
  for (const sentinel of sentinels) {
    expect(text).not.toContain(sentinel.toLowerCase());
  }
  parseAllJson(stdoutLines);
  for (const { attributes, endTimeUnixNano, startTimeUnixNano } of drained) {
    const startNs = BigInt(startTimeUnixNano);
    const endNs = BigInt(endTimeUnixNano);
    expect(startNs >= beforeNs && endNs >= startNs && endNs <= afterNs).toBe(
      true,
    );
    expect(attributes.duration_ms).toBeGreaterThanOrEqual(0);
    expect(attributes.span_id).toMatch(HEX_16);
  }
});

test("two concurrent requests never share an ID, session, event, or span", () => {
  const stdoutLines = captureStdout();
  const fieldsA = sessionFields(SESSION_A, "production");
  const fieldsB = sessionFields(SESSION_B, "preview");
  const diagnosticsA = createDiagnostics(fieldsA, "production");
  const diagnosticsB = createDiagnostics(fieldsB, "production");
  const first = diagnosticsA.begin("products.getMessage");
  const second = diagnosticsB.begin("early_access.store");
  first.startAttempt(1);
  second.startAttempt(1);
  first.attempt(1, HTTP_OK);
  second.attempt(1, HTTP_UNAVAILABLE);
  first.end("ok");
  const failed = failure("EARLY_ACCESS_STATUS", new Error("503"), {
    status: HTTP_UNAVAILABLE,
  });
  second.end("failure", failed);
  diagnosticsA.complete(HTTP_OK);
  diagnosticsB.complete(HTTP_OK);
  parseAllJson(stdoutLines);
  const eventsA = drainAllowlisted(diagnosticsA.drain);
  const eventsB = drainAllowlisted(diagnosticsB.drain);
  expect(fieldsA.request_id).not.toBe(fieldsB.request_id);
  expect(fieldsA.reference).not.toBe(fieldsB.reference);
  const spansB = new Set(eventsB.map((item) => item.attributes.span_id));
  expect(eventsA.some((item) => spansB.has(item.attributes.span_id))).toBe(
    false,
  );
  expect([
    [...new Set(eventsA.map((item) => contextOf(item)))],
    [...new Set(eventsB.map((item) => contextOf(item)))],
  ]).toStrictEqual([
    [`${fieldsA.request_id}|${SESSION_A}|production`],
    [`${fieldsB.request_id}|${SESSION_B}|preview`],
  ]);
});

test("successful retry links operation and attempt spans and keeps failed attempt visible", () => {
  const stdoutLines = captureStdout();
  const diagnostics = startProduction();
  const operation = diagnostics.begin("products.getMessage");
  operation.startAttempt(1);
  operation.attempt(1, HTTP_UNAVAILABLE);
  operation.retry(RETRY_DELAY_MS, "status", "retry_after");
  operation.startAttempt(ATTEMPT_TWO);
  operation.attempt(ATTEMPT_TWO, HTTP_OK);
  operation.end("ok");
  diagnostics.complete(HTTP_OK);
  drainAllowlisted(diagnostics.drain);

  const records = parseAllJson(stdoutLines);
  const requestSpanId = records[0]?.["span_id"];
  const operationSpanId = records[1]?.["span_id"];
  expect.assert(
    typeof requestSpanId === "string" && typeof operationSpanId === "string",
  );
  expect(operationSpanId).not.toBe(requestSpanId);
  expect(records.map((record) => summaryOf(record))).toStrictEqual([
    "request.started:request:INFO:pending:-",
    `operation.started:products.getMessage:INFO:pending:${requestSpanId}`,
    `attempt.completed:products.getMessage:WARN:failure:${operationSpanId}`,
    `retry.scheduled:products.getMessage:WARN:pending:${requestSpanId}`,
    `attempt.completed:products.getMessage:INFO:ok:${operationSpanId}`,
    `operation.completed:products.getMessage:INFO:ok:${requestSpanId}`,
    "request.completed:request:INFO:ok:-",
  ]);
  const retry = {
    retry_delay_ms: RETRY_DELAY_MS,
    retry_reason: "status",
    retry_timing: "retry_after",
  };
  expect(records.slice(ATTEMPT_TWO)).toMatchObject([
    { ...retry, attempt: 1, dependency_status: HTTP_UNAVAILABLE },
    { ...retry, span_id: operationSpanId },
    { attempt: ATTEMPT_TWO, dependency_status: HTTP_OK },
    { source: "getHealth", span_id: operationSpanId },
    { span_id: requestSpanId, status: HTTP_OK },
  ]);
  expect(records.every((record) => !("code" in record))).toBe(true);
});

test.each([
  [["defect"], "defect"],
  [["defect", "ok"], "defect"],
  [["failure", "ok"], "failure"],
  [["failure", "cancelled"], "failure"],
  [["cancelled", "failure"], "failure"],
  [["failure", "defect"], "defect"],
] as const)(
  "request outcome precedence for %j stays %s at HTTP 200",
  (steps, expectedOutcome) => {
    const stdoutLines = captureStdout();
    const diagnostics = startProduction();
    for (const step of steps) {
      const operation = diagnostics.begin("early_access.store");
      if (step === "failure") {
        operation.end(
          "failure",
          failure("EARLY_ACCESS_TRANSPORT", new Error("net")),
        );
      } else if (step === "defect") {
        operation.end("defect", new TypeError("boom"));
      } else {
        operation.end(step);
      }
    }
    diagnostics.complete(HTTP_OK);
    drainAllowlisted(diagnostics.drain);
    expect(parseAllJson(stdoutLines).at(-1)).toMatchObject({
      event: "request.completed",
      level: "WARN",
      outcome: expectedOutcome,
      status: HTTP_OK,
    });
  },
);

test("dependency failures log ERROR for EARLY_ACCESS and BACKEND codes, invalid logs WARN, and unexplained 5xx produces REQUEST_FAILED", () => {
  const stdoutLines = captureStdout();
  const diagnostics = startProduction();
  const transport = failure("EARLY_ACCESS_TRANSPORT", new Error("down"));
  const backend = failure("BACKEND_STATUS", new Error("502"), {
    status: HTTP_BAD_GATEWAY,
  });
  const invalid = failure("EARLY_ACCESS_INVALID", new Error("bad"), {
    field: "email",
  });
  diagnostics.begin("early_access.store").end("failure", transport);
  diagnostics.begin("products.getMessage").end("failure", backend);
  diagnostics.begin("early_access.store").end("failure", invalid);
  diagnostics.complete(HTTP_OK);
  drainAllowlisted(diagnostics.drain);
  expect(
    parseAllJson(stdoutLines).filter(
      (record) => record["event"] === "operation.completed",
    ),
  ).toMatchObject([
    { code: "EARLY_ACCESS_TRANSPORT", level: "ERROR", outcome: "failure" },
    { code: "BACKEND_STATUS", level: "ERROR", outcome: "failure" },
    { code: "EARLY_ACCESS_INVALID", field: "email", level: "WARN" },
  ]);

  stdoutLines.length = 0;
  const unexplained = startProduction();
  unexplained.complete(HTTP_BAD_GATEWAY);
  drainAllowlisted(unexplained.drain);
  expect(parseAllJson(stdoutLines)[1]).toMatchObject({
    cause_kind: "http_status",
    code: "REQUEST_FAILED",
    level: "WARN",
    message: "The server returned an error without an observed cause.",
    next: "Inspect the request ID in the platform logs at this release.",
    outcome: "failure",
    status: HTTP_BAD_GATEWAY,
  });
});

test("cancelled operations, defects via report, writeEarlyFailure, localExportFailure, and development formatting follow the contract", () => {
  const stdoutLines = captureStdout();
  const developmentFields = rootFields("development");
  const { reference } = developmentFields;
  const diagnostics = createDiagnostics(developmentFields, "development");
  diagnostics.begin("landing.data").end("cancelled");
  diagnostics.report(
    "trpc",
    defineStack(new ReferenceError("secret details"), [
      "ReferenceError: secret details",
      "    at renderPage (/app/src/routes/index.tsx:12:3)",
    ]),
  );
  diagnostics.complete(HTTP_INTERNAL);

  const drained = drainAllowlisted(diagnostics.drain);
  diagnostics.localExportFailure("traces", "timeout");
  expect(diagnostics.drain()).toStrictEqual([]);
  const startRegex = new RegExp(
    String.raw`^INFO ${reference} request pending \d+ms request\.started \{`,
    "v",
  );
  expect(stdoutLines[0]).toMatch(startRegex);
  expect(stdoutLines.at(-1)).toContain(
    `WARN ${reference} telemetry.export failure 0ms The diagnostic export failed. Next: Check collector availability, region and project token. Use local logs for this request. {`,
  );
  expect(stdoutLines.map((line) => parsePrefixed(line)).at(-1)).toMatchObject({
    cause_kind: "timeout",
    code: "TELEMETRY_EXPORT_FAILED",
    target: "traces",
  });
  const requestSpanId = drained[0]?.attributes.span_id;
  expect.assert(typeof requestSpanId === "string");
  expect(drained.map(({ attributes }) => summaryOf(attributes))).toStrictEqual([
    "request.started:request:INFO:pending:-",
    `operation.started:landing.data:INFO:pending:${requestSpanId}`,
    `operation.completed:landing.data:WARN:cancelled:${requestSpanId}`,
    `operation.started:trpc:INFO:pending:${requestSpanId}`,
    `operation.completed:trpc:ERROR:defect:${requestSpanId}`,
    "request.completed:request:WARN:defect:-",
  ]);
  expect(drained.at(-ATTEMPT_TWO)?.attributes).toMatchObject({
    code: "UNEXPECTED_DEFECT",
    error_class: "ReferenceError",
    frame_0: "renderPage src/routes/index.tsx:12:3",
    frame_count: 1,
    source: "trpcRequestHandler",
  });

  stdoutLines.length = 0;
  writeEarlyFailure(developmentFields, "CSRF_REJECTED", { next: CSRF_NEXT });
  writeEarlyFailure(
    { ...developmentFields, deployment_environment: "production" },
    "ENV_INVALID",
    { field: "BACKEND_URL", next: ENV_NEXT },
  );
  const [csrfLine, environmentLine] = stdoutLines;
  expect.assert(csrfLine != null && environmentLine != null);
  const csrfPrefix = `WARN ${reference} csrf.check failure 0ms The request failed CSRF validation. Next: ${CSRF_NEXT} {`;
  expect(csrfLine.startsWith(csrfPrefix)).toBe(true);
  expect([
    parsePrefixed(csrfLine),
    parseJsonLine(environmentLine),
  ]).toMatchObject([
    {
      cause_kind: "origin_policy",
      code: "CSRF_REJECTED",
      level: "WARN",
      next: CSRF_NEXT,
      status: HTTP_FORBIDDEN,
    },
    {
      cause_kind: "invalid_configuration",
      code: "ENV_INVALID",
      field: "BACKEND_URL",
      level: "ERROR",
      next: ENV_NEXT,
      status: HTTP_INTERNAL,
    },
  ]);
});
