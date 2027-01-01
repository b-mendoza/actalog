import * as Cause from "effect/Cause";
import type * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as HttpClient from "effect/http/HttpClient";
import type * as HttpClientError from "effect/http/HttpClientError";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as Layer from "effect/Layer";
import type * as OtlpLogger from "effect/observability/OtlpLogger";
import * as OtlpResource from "effect/observability/OtlpResource";
import * as OtlpSerialization from "effect/observability/OtlpSerialization";
import type * as OtlpTracer from "effect/observability/OtlpTracer";
import * as Option from "effect/Option";

import type { Environment } from "#/shared/config/env/environment.mod.server";
import type { SafeEvent } from "#/shared/libs/effect/diagnostics.mod.server";

const SERVICE_NAME = "actalog-frontend";
const INSTRUMENTATION_SCOPE_NAME = "frontend.server";
const POSTHOG_LOGS_URL = "https://us.i.posthog.com/i/v1/logs";
const LOCAL_TRACES_URL = "http://127.0.0.1:4318/v1/traces";
const EXPORT_TIMEOUT_MS = 1000;
const MAX_ACKNOWLEDGEMENT_BYTES = 4096;
const INITIAL_OFFSET = 0;
const SEVERITY_NUMBER_INFO = 9;
const SEVERITY_NUMBER_WARN = 13;
const SEVERITY_NUMBER_ERROR = 17;
const SPAN_KIND_INTERNAL = 1;
const SPAN_KIND_SERVER = 2;
const SPAN_KIND_CLIENT = 3;
const SPAN_STATUS_OK = 1;
const SPAN_STATUS_ERROR = 2;
const PARTIAL_FAILURE = "partial";
const ACKNOWLEDGEMENT_TOO_LARGE_MESSAGE = "Acknowledgement too large";

const RESOURCE = OtlpResource.make({ serviceName: SERVICE_NAME });
const SCOPE = { name: INSTRUMENTATION_SCOPE_NAME };
const NO_REDIRECT = { redirect: "error" } as const;
const TELEMETRY_LAYER = Layer.mergeAll(
  FetchHttpClient.layer,
  OtlpSerialization.layerProtobuf,
);
const SEVERITY_NUMBERS = {
  ERROR: SEVERITY_NUMBER_ERROR,
  INFO: SEVERITY_NUMBER_INFO,
  WARN: SEVERITY_NUMBER_WARN,
} as const;
const TERMINAL_EVENT_KINDS: ReadonlyMap<string, number> = new Map([
  ["request.completed", SPAN_KIND_SERVER],
  ["operation.completed", SPAN_KIND_INTERNAL],
  ["attempt.completed", SPAN_KIND_CLIENT],
]);

type OtlpEncoder = Context.Service.Shape<
  typeof OtlpSerialization.OtlpSerialization
>;

type ResolvedTarget =
  | { readonly kind: "logs"; readonly token: string }
  | { readonly kind: "traces" };

const TRACES_TARGET: ResolvedTarget = { kind: "traces" };

function resolveTarget(environment: Environment): ResolvedTarget | undefined {
  if (environment.NODE_ENV === "development") {
    return environment.LOCAL_TRACES === "on" ? TRACES_TARGET : undefined;
  }
  return environment.NODE_ENV === "production" &&
    environment.POSTHOG_SERVER_LOGS !== "off"
    ? { kind: "logs", token: environment.POSTHOG_PROJECT_TOKEN }
    : undefined;
}

export function destination(
  environment: Environment,
): "logs" | "traces" | undefined {
  return resolveTarget(environment)?.kind;
}

function projectAttributes(
  attributes: SafeEvent["attributes"],
): OtlpResource.KeyValue[] {
  return OtlpResource.entriesToAttributes(Object.entries(attributes));
}

function buildLogRecord(item: SafeEvent): OtlpLogger.LogRecord {
  const { attributes, endTimeUnixNano } = item;
  return {
    attributes: projectAttributes(attributes),
    body: { stringValue: attributes.message },
    droppedAttributesCount: 0,
    observedTimeUnixNano: endTimeUnixNano,
    severityNumber: SEVERITY_NUMBERS[attributes.level],
    severityText: attributes.level,
    spanId: attributes.span_id,
    timeUnixNano: endTimeUnixNano,
    traceId: attributes.request_id,
  };
}

function buildSpan(item: SafeEvent, kind: number): OtlpTracer.OtlpSpan {
  const { attributes, endTimeUnixNano, startTimeUnixNano } = item;
  return {
    attributes: projectAttributes(attributes),
    droppedAttributesCount: 0,
    droppedEventsCount: 0,
    droppedLinksCount: 0,
    endTimeUnixNano,
    events: [],
    kind,
    links: [],
    name: attributes.operation,
    parentSpanId: attributes.parent_span_id,
    spanId: attributes.span_id,
    startTimeUnixNano,
    status: {
      code: attributes.outcome === "ok" ? SPAN_STATUS_OK : SPAN_STATUS_ERROR,
    },
    traceId: attributes.request_id,
  };
}

function buildSpans(events: readonly SafeEvent[]): OtlpTracer.OtlpSpan[] {
  const spans: OtlpTracer.OtlpSpan[] = [];
  for (const item of events) {
    const kind = TERMINAL_EVENT_KINDS.get(item.attributes.event);
    if (kind != null) {
      spans.push(buildSpan(item, kind));
    }
  }
  return spans;
}

function buildLogsRequest(
  token: string,
  encoder: OtlpEncoder,
  logRecords: OtlpLogger.LogRecord[],
): HttpClientRequest.HttpClientRequest {
  return HttpClientRequest.post(POSTHOG_LOGS_URL).pipe(
    HttpClientRequest.setHeader("authorization", `Bearer ${token}`),
    HttpClientRequest.setBody(
      encoder.logs({
        resourceLogs: [
          {
            resource: RESOURCE,
            scopeLogs: [{ logRecords, scope: SCOPE }],
          },
        ],
      }),
    ),
  );
}

function buildTracesRequest(
  encoder: OtlpEncoder,
  spans: OtlpTracer.OtlpSpan[],
): HttpClientRequest.HttpClientRequest {
  return HttpClientRequest.post(LOCAL_TRACES_URL).pipe(
    HttpClientRequest.setBody(
      encoder.traces({
        resourceSpans: [
          {
            resource: RESOURCE,
            scopeSpans: [{ scope: SCOPE, spans }],
          },
        ],
      }),
    ),
  );
}

function readAcknowledgementChunk(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  bytes: Uint8Array,
  offset: number,
): Effect.Effect<Uint8Array, Cause.UnknownError> {
  return Effect.tryPromise(async () => reader.read()).pipe(
    Effect.flatMap((part) => {
      if (part.done) {
        return Effect.succeed(bytes.subarray(0, offset));
      }
      if (part.value.length > MAX_ACKNOWLEDGEMENT_BYTES - offset) {
        return Effect.fail(
          new Cause.UnknownError(new Error(ACKNOWLEDGEMENT_TOO_LARGE_MESSAGE)),
        );
      }
      bytes.set(part.value, offset);
      return readAcknowledgementChunk(
        reader,
        bytes,
        offset + part.value.length,
      );
    }),
  );
}

function readAcknowledgement(
  response: HttpClientResponse.HttpClientResponse,
): Effect.Effect<Uint8Array, Cause.UnknownError> {
  return Effect.suspend(() => {
    const reader = Option.getOrUndefined(
      HttpClientResponse.toWeb(response),
    )?.body?.getReader();
    return reader == null
      ? Effect.succeed(new Uint8Array())
      : readAcknowledgementChunk(
          reader,
          new Uint8Array(MAX_ACKNOWLEDGEMENT_BYTES),
          INITIAL_OFFSET,
        );
  });
}

function checkAcknowledgement(
  bytes: Uint8Array,
  partialSuccess: OtlpEncoder["partialSuccess"],
): Effect.Effect<void, "partial" | Cause.UnknownError> {
  return partialSuccess == null || bytes.length === 0
    ? Effect.void
    : Effect.try(() => partialSuccess(bytes)).pipe(
        Effect.flatMap((result) =>
          result.rejected > 0 || result.message !== ""
            ? Effect.fail<"partial">(PARTIAL_FAILURE)
            : Effect.void,
        ),
      );
}

function exportBatch(
  buildRequest: (encoder: OtlpEncoder) => HttpClientRequest.HttpClientRequest,
): Effect.Effect<
  undefined,
  | "partial"
  | HttpClientError.HttpClientError
  | Cause.TimeoutError
  | Cause.UnknownError
> {
  return Effect.gen(function* () {
    const encoder = yield* OtlpSerialization.OtlpSerialization;
    const request = buildRequest(encoder);
    const client = HttpClient.withScope(yield* HttpClient.HttpClient);
    const response = yield* client.execute(request);
    yield* HttpClientResponse.filterStatusOk(response);
    const bytes = yield* readAcknowledgement(response);
    yield* checkAcknowledgement(bytes, encoder.partialSuccess);
    return undefined;
  }).pipe(
    Effect.scoped,
    Effect.timeout(EXPORT_TIMEOUT_MS),
    Effect.provideService(FetchHttpClient.RequestInit, NO_REDIRECT),
    Effect.withTracerEnabled(false),
    Effect.provide(TELEMETRY_LAYER),
  );
}

export function serializeBatch(
  environment: Environment,
  events: readonly SafeEvent[],
): Effect.Effect<
  undefined,
  | "partial"
  | HttpClientError.HttpClientError
  | Cause.TimeoutError
  | Cause.UnknownError
> {
  const target = resolveTarget(environment);
  if (target == null) {
    return Effect.succeed(undefined);
  }
  return exportBatch(
    target.kind === "logs"
      ? (encoder) =>
          buildLogsRequest(
            target.token,
            encoder,
            events.map((item) => buildLogRecord(item)),
          )
      : (encoder) => buildTracesRequest(encoder, buildSpans(events)),
  );
}
