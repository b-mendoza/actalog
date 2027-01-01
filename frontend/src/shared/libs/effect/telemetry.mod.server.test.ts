import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as OtlpResource from "effect/observability/OtlpResource";
import * as OtlpSerialization from "effect/observability/OtlpSerialization";
import { http as mswHttp, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";

import type { Environment } from "#/shared/config/env/environment.mod.server";
import {
  NO_CONTENT_STATUS_CODE,
  OK_STATUS_CODE,
} from "#/shared/constants/http/status-codes/status-codes.mod";
import {
  createDiagnostics,
  requestFields,
} from "#/shared/libs/effect/diagnostics.mod.server";
import { failure } from "#/shared/libs/effect/failure.mod.server";
import {
  destination,
  serializeBatch,
} from "#/shared/libs/effect/telemetry.mod.server";

const originalHostOtelEnvironment = vi.hoisted(() => {
  const previous = {
    attributes: process.env["OTEL_RESOURCE_ATTRIBUTES"],
    serviceName: process.env["OTEL_SERVICE_NAME"],
  };
  process.env["OTEL_RESOURCE_ATTRIBUTES"] =
    "secret=SENTINEL_OTEL_RESOURCE_ATTR_303";
  process.env["OTEL_SERVICE_NAME"] = "SENTINEL_OTEL_RESOURCE_ATTR_303";
  return previous;
});

const LOGS_URL = "https://us.i.posthog.com/i/v1/logs";
const TRACES_URL = "http://127.0.0.1:4318/v1/traces";
const SERVICE_UNAVAILABLE_STATUS = 503;
const SEVERITY_INFO = 9;
const SEVERITY_WARN = 13;
const SEVERITY_ERROR = 17;
const SPAN_KIND_INTERNAL = 1;
const SPAN_KIND_SERVER = 2;
const SPAN_KIND_CLIENT = 3;
const SPAN_STATUS_OK = 1;
const SPAN_STATUS_ERROR = 2;
const RETRY_DELAY_MS = 125;
const SECOND_ATTEMPT = 2;
const BASE_TIMESTAMP_MS = 1_700_000_000_000;
const TIMESTAMP_STEP_MS = 25;
const PROJECT_TOKEN = "phc_sentinel_project_token_alpha";
const OTEL_ATTRIBUTE_SENTINEL = "SENTINEL_OTEL_RESOURCE_ATTR_303";
const EMAIL_SENTINEL = "sentinel.visitor@example.invalid";
const EXCEPTION_SENTINEL = "SENTINEL_EXCEPTION_MESSAGE_101";
const INCIDENT_SENTINEL = "SENTINEL_INCIDENT_TEXT_202";
const DISTINCT_SENTINEL = "SENTINEL_DISTINCT_ID_404";
const NON_TERMINAL_EVENT_PATTERN =
  /request\.started|operation\.started|retry\.scheduled/v;
const RETRY_ATTRIBUTES = ["retry_reason", "retry_timing", "retry_delay_ms"];
const CHECKED_HEADERS = [
  "authorization",
  "content-type",
  "b3",
  "baggage",
  "cookie",
  "traceparent",
  "tracestate",
];
const NO_FORBIDDEN_HEADER_VALUES = [null, null, null, null, null];
const SEVERITY_BY_LEVEL = {
  ERROR: SEVERITY_ERROR,
  INFO: SEVERITY_INFO,
  WARN: SEVERITY_WARN,
} as const;
const TERMINAL_SPAN_KINDS = new Map([
  ["request.completed", SPAN_KIND_SERVER],
  ["operation.completed", SPAN_KIND_INTERNAL],
  ["attempt.completed", SPAN_KIND_CLIENT],
]);
const RESOURCE = OtlpResource.make({ serviceName: "actalog-frontend" });
const SCOPE = { name: "frontend.server" };
const DEVELOPMENT_ENVIRONMENT = {
  BACKEND_URL: new URL("https://backend.sentinel.invalid/"),
  CONTACT_URL: "mailto:contact@actalog.invalid",
  EARLY_ACCESS_ENDPOINT: "https://sink.sentinel.invalid/hook",
  NODE_ENV: "development" as const,
  PRIVACY_CONTACT_EMAIL: "privacy@actalog.invalid",
  RELEASE_SHA: "0123456789abcdef0123456789abcdef01234567",
  SITE_URL: "https://actalog.invalid",
} satisfies Environment;
const DEVELOPMENT_TRACES_ON = {
  ...DEVELOPMENT_ENVIRONMENT,
  LOCAL_TRACES: "on" as const,
};
const PRODUCTION_ENVIRONMENT = {
  ...DEVELOPMENT_ENVIRONMENT,
  NODE_ENV: "production" as const,
  POSTHOG_PROJECT_TOKEN: PROJECT_TOKEN,
} satisfies Environment;
const PRODUCTION_LOGS_OFF = {
  ...PRODUCTION_ENVIRONMENT,
  POSTHOG_SERVER_LOGS: "off" as const,
};
const TEST_ENVIRONMENT = {
  ...PRODUCTION_ENVIRONMENT,
  NODE_ENV: "test" as const,
};
const FORBIDDEN_TEXTS = [
  EXCEPTION_SENTINEL,
  EMAIL_SENTINEL,
  INCIDENT_SENTINEL,
  OTEL_ATTRIBUTE_SENTINEL,
  DISTINCT_SENTINEL,
  PROJECT_TOKEN,
  LOGS_URL,
  TRACES_URL,
  DEVELOPMENT_ENVIRONMENT.EARLY_ACCESS_ENDPOINT,
  DEVELOPMENT_ENVIRONMENT.BACKEND_URL.href,
].map((value) => value.toLowerCase());
const PROTOBUF_ENCODER = Effect.runSync(
  Effect.gen(function* () {
    return yield* OtlpSerialization.OtlpSerialization;
  }).pipe(Effect.provide(OtlpSerialization.layerProtobuf)),
);
const throwOnRead = () => {
  throw new Error("events should not be read");
};
const server = setupServer();

beforeAll(() => {
  server.listen({ onUnhandledFrame: "error" });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  server.resetHandlers();
});
afterAll(() => {
  server.close();
  if (originalHostOtelEnvironment.attributes === undefined) {
    Reflect.deleteProperty(process.env, "OTEL_RESOURCE_ATTRIBUTES");
  } else {
    process.env["OTEL_RESOURCE_ATTRIBUTES"] =
      originalHostOtelEnvironment.attributes;
  }
  if (originalHostOtelEnvironment.serviceName === undefined) {
    Reflect.deleteProperty(process.env, "OTEL_SERVICE_NAME");
  } else {
    process.env["OTEL_SERVICE_NAME"] = originalHostOtelEnvironment.serviceName;
  }
});

type ExportMode = "development" | "production";
type EventBatch = ReturnType<typeof createTimedSampleEvents>;
type BatchItem = EventBatch[number];

function toAttributes(record: Record<string, unknown>) {
  return OtlpResource.entriesToAttributes(
    Object.entries(record).filter(([, value]) => value !== undefined),
  );
}

function toExpectedLogRecord(item: BatchItem) {
  return {
    attributes: toAttributes(item.attributes),
    body: { stringValue: item.attributes.message },
    droppedAttributesCount: 0,
    observedTimeUnixNano: item.endTimeUnixNano,
    severityNumber: SEVERITY_BY_LEVEL[item.attributes.level],
    severityText: item.attributes.level,
    spanId: item.attributes.span_id,
    timeUnixNano: item.endTimeUnixNano,
    traceId: item.attributes.request_id,
  };
}

function toExpectedSpan(item: BatchItem) {
  return {
    attributes: toAttributes(item.attributes),
    droppedAttributesCount: 0,
    droppedEventsCount: 0,
    droppedLinksCount: 0,
    endTimeUnixNano: item.endTimeUnixNano,
    events: [],
    kind: TERMINAL_SPAN_KINDS.get(item.attributes.event) ?? 0,
    links: [],
    name: item.attributes.operation,
    parentSpanId: item.attributes.parent_span_id,
    spanId: item.attributes.span_id,
    startTimeUnixNano: item.startTimeUnixNano,
    status: {
      code:
        item.attributes.outcome === "ok" ? SPAN_STATUS_OK : SPAN_STATUS_ERROR,
    } as const,
    traceId: item.attributes.request_id,
  };
}

function buildExpectedProtobufBytes(mode: ExportMode, events: EventBatch) {
  const resource = RESOURCE;
  const logRecords = events.map((item) => toExpectedLogRecord(item));
  const scopeLogs = [{ logRecords, scope: SCOPE }];
  const spans = events
    .filter(({ attributes }) => TERMINAL_SPAN_KINDS.has(attributes.event))
    .map((item) => toExpectedSpan(item));
  const scopeSpans = [{ scope: SCOPE, spans }];
  const body =
    mode === "production"
      ? PROTOBUF_ENCODER.logs({ resourceLogs: [{ resource, scopeLogs }] })
      : PROTOBUF_ENCODER.traces({ resourceSpans: [{ resource, scopeSpans }] });
  expect.assert(body._tag === "Uint8Array");
  return body.body;
}

async function runExport(
  environment: Environment,
  events: EventBatch,
  hasParentSpan = false,
) {
  const effect = serializeBatch(environment, events);
  return Effect.runPromiseExit(
    hasParentSpan ? effect.pipe(Effect.withSpan("parent.request")) : effect,
  );
}

function createTimedSampleEvents(mode: ExportMode) {
  vi.spyOn(process.stdout, "write").mockImplementation(() => true);
  vi.useFakeTimers();
  vi.setSystemTime(BASE_TIMESTAMP_MS);
  try {
    const { BACKEND_URL, EARLY_ACCESS_ENDPOINT, RELEASE_SHA, SITE_URL } =
      DEVELOPMENT_ENVIRONMENT;
    const headers = {
      Authorization: `Bearer ${PROJECT_TOKEN}`,
      "X-POSTHOG-DISTINCT-ID": DISTINCT_SENTINEL,
      "X-POSTHOG-SESSION-ID": "01955c6e-1234-7abc-8def-0123456789ab",
    };
    const request = new Request(`${SITE_URL}/?e=${EMAIL_SENTINEL}`, {
      headers,
    });
    const fields = requestFields(request, { NODE_ENV: mode, RELEASE_SHA }, "b");
    const diagnostics = createDiagnostics(fields, mode);
    vi.advanceTimersByTime(TIMESTAMP_STEP_MS);
    const health = diagnostics.begin("products.getMessage");
    health.startAttempt(1);
    vi.advanceTimersByTime(TIMESTAMP_STEP_MS);
    health.attempt(1, SERVICE_UNAVAILABLE_STATUS);
    health.retry(RETRY_DELAY_MS, "status", "retry_after");
    health.startAttempt(SECOND_ATTEMPT);
    vi.advanceTimersByTime(TIMESTAMP_STEP_MS);
    health.attempt(SECOND_ATTEMPT, OK_STATUS_CODE);
    health.end("ok");
    const earlyAccess = diagnostics.begin("early_access.store");
    vi.advanceTimersByTime(TIMESTAMP_STEP_MS);
    const causeText = `${EXCEPTION_SENTINEL} ${EMAIL_SENTINEL} ${INCIDENT_SENTINEL} ${EARLY_ACCESS_ENDPOINT}`;
    earlyAccess.end(
      "failure",
      failure("EARLY_ACCESS_TRANSPORT", new Error(causeText)),
    );
    const loaderError = new TypeError(
      `${EXCEPTION_SENTINEL} ${BACKEND_URL.href}`,
    );
    diagnostics.report("ssr.loader", loaderError);
    vi.advanceTimersByTime(TIMESTAMP_STEP_MS);
    diagnostics.complete(OK_STATUS_CODE);
    return diagnostics.drain();
  } finally {
    vi.useRealTimers();
  }
}

function captureSinglePost(url: string) {
  const captured: Array<readonly [Array<string | null>, Uint8Array]> = [];
  server.use(
    mswHttp.post(url, async ({ request }) => {
      const headerValues = CHECKED_HEADERS.map((name) =>
        request.headers.get(name),
      );
      const metadata = [request.url, request.method, ...headerValues];
      captured.push([metadata, await request.bytes()]);
      return new HttpResponse(null, { status: NO_CONTENT_STATUS_CODE });
    }),
  );
  return (expectedAuthorization: string | null) => {
    expect.assert(captured.length === 1 && captured[0] != null);
    const expectedMetadata = [
      url,
      "POST",
      expectedAuthorization,
      "application/x-protobuf",
      ...NO_FORBIDDEN_HEADER_VALUES,
    ];
    expect(captured[0][0]).toStrictEqual(expectedMetadata);
    return captured[0][1];
  };
}

test.each([
  ["production default", "logs", PRODUCTION_ENVIRONMENT],
  [
    "production preview",
    "logs",
    { ...PRODUCTION_ENVIRONMENT, VERCEL_ENV: "preview" },
  ],
  [
    "production logs on",
    "logs",
    { ...PRODUCTION_ENVIRONMENT, POSTHOG_SERVER_LOGS: "on" },
  ],
  ["production logs off", undefined, PRODUCTION_LOGS_OFF],
  ["test default", undefined, TEST_ENVIRONMENT],
  [
    "test logs on",
    undefined,
    { ...TEST_ENVIRONMENT, POSTHOG_SERVER_LOGS: "on" },
  ],
  ["development default", undefined, DEVELOPMENT_ENVIRONMENT],
  [
    "development traces off",
    undefined,
    { ...DEVELOPMENT_ENVIRONMENT, LOCAL_TRACES: "off" },
  ],
  ["development traces on", "traces", DEVELOPMENT_TRACES_ON],
] as const)(
  "selects the expected telemetry destination for %s",
  (_caseLabel, expectedDestination, environment) => {
    expect(destination(environment)).toBe(expectedDestination);
  },
);

test("ignores process.env overrides when selecting a destination", () => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("POSTHOG_SERVER_LOGS", "on");
  vi.stubEnv("LOCAL_TRACES", "on");
  for (const environment of [
    PRODUCTION_LOGS_OFF,
    TEST_ENVIRONMENT,
    DEVELOPMENT_ENVIRONMENT,
  ]) {
    expect(destination(environment)).toBeUndefined();
  }
});

test.each([
  ["production logs off", PRODUCTION_LOGS_OFF],
  ["test mode", TEST_ENVIRONMENT],
  ["development default", DEVELOPMENT_ENVIRONMENT],
  [
    "development traces off",
    { ...DEVELOPMENT_ENVIRONMENT, LOCAL_TRACES: "off" },
  ],
] as const)(
  "skips reading events and network requests when disabled (%s)",
  async (_caseLabel, environment) => {
    const fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", fetchMock);
    const eventsProxy = new Proxy(createTimedSampleEvents("production"), {
      get: throwOnRead,
    });
    expect(await runExport(environment, eventsProxy)).toStrictEqual(
      Exit.succeed(undefined),
    );
    expect(fetchMock).not.toHaveBeenCalled();
  },
);

test("returns a lazy Effect without reading events or calling fetch", () => {
  const fetchMock = vi.fn<typeof fetch>();
  vi.stubGlobal("fetch", fetchMock);
  const eventsProxy = new Proxy(createTimedSampleEvents("production"), {
    get: throwOnRead,
  });
  expect(
    Effect.isEffect(serializeBatch(PRODUCTION_ENVIRONMENT, eventsProxy)),
  ).toBe(true);
  expect(fetchMock).not.toHaveBeenCalled();
});

test("posts production logs as OTLP protobuf with bearer auth, end timestamps, and no trace or cookie headers", async () => {
  const events = createTimedSampleEvents("production");
  expect(
    events.some((item) => item.startTimeUnixNano !== item.endTimeUnixNano),
  ).toBe(true);
  const expectPost = captureSinglePost(LOGS_URL);
  const previewEnvironment = {
    ...PRODUCTION_ENVIRONMENT,
    VERCEL_ENV: "preview",
  } as const;
  expect.assert(
    Exit.isSuccess(await runExport(previewEnvironment, events, true)),
  );
  const wireBytes = expectPost(`Bearer ${PROJECT_TOKEN}`);
  expect(wireBytes).toStrictEqual(
    buildExpectedProtobufBytes("production", events),
  );
});

test("posts development traces with terminal spans, distinct start and end timestamps, and no auth or trace headers", async () => {
  const events = createTimedSampleEvents("development");
  const terminalEvents = events.filter(({ attributes }) =>
    TERMINAL_SPAN_KINDS.has(attributes.event),
  );
  expect(
    terminalEvents.some(
      (item) => item.startTimeUnixNano !== item.endTimeUnixNano,
    ),
  ).toBe(true);
  const expectPost = captureSinglePost(TRACES_URL);
  expect.assert(
    Exit.isSuccess(await runExport(DEVELOPMENT_TRACES_ON, events, true)),
  );
  const wireBytes = expectPost(null);
  expect(wireBytes).toStrictEqual(
    buildExpectedProtobufBytes("development", events),
  );
  const decodedText = new TextDecoder().decode(wireBytes);
  expect(decodedText).not.toMatch(NON_TERMINAL_EVENT_PATTERN);
  expect(RETRY_ATTRIBUTES.every((key) => decodedText.includes(key))).toBe(true);
});

test.each([
  ["production logs", PRODUCTION_ENVIRONMENT, LOGS_URL],
  ["development traces", DEVELOPMENT_TRACES_ON, TRACES_URL],
] as const)(
  "keeps host OTEL attributes and raw sentinels out of exported %s",
  async (_caseLabel, environment, url) => {
    const events = createTimedSampleEvents(environment.NODE_ENV);
    const expectPost = captureSinglePost(url);
    expect.assert(Exit.isSuccess(await runExport(environment, events)));
    const isProduction = environment.NODE_ENV === "production";
    const wireBytes = expectPost(
      isProduction ? `Bearer ${PROJECT_TOKEN}` : null,
    );
    expect(wireBytes).toStrictEqual(
      buildExpectedProtobufBytes(environment.NODE_ENV, events),
    );
    const lowerText = new TextDecoder().decode(wireBytes).toLowerCase();
    const leakedValues = FORBIDDEN_TEXTS.filter((value) =>
      lowerText.includes(value),
    );
    expect(leakedValues).toStrictEqual([]);
  },
);
