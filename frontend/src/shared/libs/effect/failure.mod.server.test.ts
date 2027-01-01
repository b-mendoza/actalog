import * as Effect from "effect/Effect";
import { expect, test } from "vitest";

import {
  describeFailure,
  failure,
  systemCode,
} from "#/shared/libs/effect/failure.mod.server";

const HTTP_BAD_GATEWAY = 502;
const HTTP_SERVICE_UNAVAILABLE = 503;
const RETRY_DELAY_MS = 120;
const DEPTH_FOUR = 4;
const DEPTH_FIVE = 5;

function createErrorWithCode(message: string, code: string) {
  return Object.assign(new Error(message), { code });
}

function nestError(inner: Error, wrapperCount: number) {
  let current = inner;
  for (let index = 0; index < wrapperCount; index += 1) {
    current = new Error(`wrapper-${index}`, { cause: current });
  }
  return current;
}

test.each([
  {
    code: "EARLY_ACCESS_INVALID",
    cause: new Error("secret email@example.com"),
    details: { field: "email" },
    expectedOperation: "early_access.store",
    expectedDescription: {
      code: "EARLY_ACCESS_INVALID",
      cause_kind: "invalid_field",
      field: "email",
      message: "Early-access input was rejected.",
      next: "Check the indicated field and empty honeypot; no write was attempted.",
    },
  },
  {
    code: "EARLY_ACCESS_INVALID",
    cause: new Error("bot filled honeypot"),
    details: { field: "companyWebsite" },
    expectedOperation: "early_access.store",
    expectedDescription: {
      code: "EARLY_ACCESS_INVALID",
      cause_kind: "honeypot",
      field: "companyWebsite",
      message: "Early-access input was rejected.",
      next: "Check the indicated field and empty honeypot; no write was attempted.",
    },
  },
  {
    code: "EARLY_ACCESS_TRANSPORT",
    cause: createErrorWithCode("connect failed", "ECONNREFUSED"),
    details: undefined,
    expectedOperation: "early_access.store",
    expectedDescription: {
      code: "EARLY_ACCESS_TRANSPORT",
      cause_kind: "connection_refused",
      message: "The dependency connection failed.",
      next: "Check EARLY_ACCESS_ENDPOINT, DNS, TLS and listener. Reconcile before replaying.",
      source: "postEarlyAccess",
      system_code: "ECONNREFUSED",
    },
  },
  {
    code: "EARLY_ACCESS_TIMEOUT",
    cause: new Error("timed out"),
    details: undefined,
    expectedOperation: "early_access.store",
    expectedDescription: {
      code: "EARLY_ACCESS_TIMEOUT",
      cause_kind: "attempt_timeout",
      message: "The dependency exceeded its deadline.",
      next: "Check sink latency. Delivery is unknown; reconcile before replaying.",
    },
  },
  {
    code: "EARLY_ACCESS_STATUS",
    cause: new Error("upstream 503"),
    details: { status: HTTP_SERVICE_UNAVAILABLE },
    expectedOperation: "early_access.store",
    expectedDescription: {
      code: "EARLY_ACCESS_STATUS",
      cause_kind: "http_status",
      dependency_status: HTTP_SERVICE_UNAVAILABLE,
      message: "The dependency returned a non-success status.",
      next: "Check the sink status and storage configuration. Reconcile before replaying.",
    },
  },
  {
    code: "BACKEND_TRANSPORT",
    cause: createErrorWithCode("dns failed", "ENOTFOUND"),
    details: undefined,
    expectedOperation: "products.getMessage",
    expectedDescription: {
      code: "BACKEND_TRANSPORT",
      cause_kind: "dns",
      message: "The dependency connection failed.",
      next: "Check BACKEND_URL, DNS, TLS and backend availability.",
      source: "getHealth",
      system_code: "ENOTFOUND",
    },
  },
  {
    code: "BACKEND_STATUS",
    cause: new Error("upstream 502"),
    details: { status: HTTP_BAD_GATEWAY },
    expectedOperation: "products.getMessage",
    expectedDescription: {
      code: "BACKEND_STATUS",
      cause_kind: "http_status",
      dependency_status: HTTP_BAD_GATEWAY,
      message: "The dependency returned a non-success status.",
      next: "Check the backend health status and service logs.",
    },
  },
  {
    code: "BACKEND_BODY",
    cause: new SyntaxError("Unexpected token < in JSON"),
    details: undefined,
    expectedOperation: "products.getMessage",
    expectedDescription: {
      code: "BACKEND_BODY",
      cause_kind: "invalid_json",
      message: "The backend response was not readable JSON.",
      next: "Check the backend body and JSON serialization.",
    },
  },
  {
    code: "BACKEND_BODY",
    cause: new Error("body stream interrupted"),
    details: undefined,
    expectedOperation: "products.getMessage",
    expectedDescription: {
      code: "BACKEND_BODY",
      cause_kind: "response_body",
      message: "The backend response was not readable JSON.",
      next: "Check the backend body and JSON serialization.",
    },
  },
  {
    code: "BACKEND_SCHEMA",
    cause: new Error("status was degraded"),
    details: undefined,
    expectedOperation: "products.getMessage",
    expectedDescription: {
      code: "BACKEND_SCHEMA",
      cause_kind: "schema",
      message: "The backend health response did not match its schema.",
      next: "Check that /api/health returns a JSON object with status exactly reachable.",
    },
  },
  {
    code: "BACKEND_ATTEMPT_TIMEOUT",
    cause: new Error("attempt timeout"),
    details: undefined,
    expectedOperation: "products.getMessage",
    expectedDescription: {
      code: "BACKEND_ATTEMPT_TIMEOUT",
      cause_kind: "attempt_timeout",
      message: "The dependency exceeded its deadline.",
      next: "Check backend latency against the 3000 ms attempt limit.",
    },
  },
  {
    code: "BACKEND_TOTAL_TIMEOUT",
    cause: new Error("total timeout"),
    details: { delay: RETRY_DELAY_MS, timing: "backoff" },
    expectedOperation: "products.getMessage",
    expectedDescription: {
      code: "BACKEND_TOTAL_TIMEOUT",
      cause_kind: "total_timeout",
      message: "The dependency exceeded its deadline.",
      next: "Check both attempts and delay against the 5000 ms total limit.",
    },
  },
] as const)(
  "failure and describeFailure produce exact catalog metadata for $code ($expectedDescription.cause_kind)",
  ({ code, cause, details, expectedOperation, expectedDescription }) => {
    const requestFailure = failure(code, cause, details);

    expect(requestFailure._tag).toBe("RequestFailure");
    expect(Effect.isEffect(requestFailure)).toBe(true);
    expect(requestFailure.operation).toBe(expectedOperation);
    expect(requestFailure.next).toBe(expectedDescription.next);
    expect(describeFailure(requestFailure)).toStrictEqual(expectedDescription);
  },
);

test.each([
  ["ECONNREFUSED", "connection_refused"],
  ["ENOTFOUND", "dns"],
  ["EAI_AGAIN", "dns"],
  ["ECONNRESET", "reset"],
  ["EPIPE", "reset"],
  ["UND_ERR_SOCKET", "reset"],
  ["ETIMEDOUT", "transport_timeout"],
  ["UND_ERR_CONNECT_TIMEOUT", "transport_timeout"],
  ["ENETUNREACH", "network"],
  ["EHOSTUNREACH", "network"],
  ["CERT_HAS_EXPIRED", "tls"],
  ["ERR_TLS_CERT_ALTNAME_INVALID", "tls"],
  ["UNABLE_TO_VERIFY_LEAF_SIGNATURE", "tls"],
  ["SELF_SIGNED_CERT_IN_CHAIN", "tls"],
  ["DEPTH_ZERO_SELF_SIGNED_CERT", "tls"],
  ["ERR_SSL_WRONG_VERSION_NUMBER", "tls"],
] as const)(
  "recognizes system code %s and classifies transport cause_kind as %s",
  (code, expectedCauseKind) => {
    const cause = createErrorWithCode("transport error", code);

    expect(systemCode(cause)).toBe(code);
    expect(describeFailure(failure("BACKEND_TRANSPORT", cause))).toMatchObject({
      cause_kind: expectedCauseKind,
      source: "getHealth",
      system_code: code,
    });
  },
);

test("systemCode reads nested causes up to depth 5 and rejects deeper, unknown, non-Error, or throwing causes", () => {
  const leaf = createErrorWithCode("deep socket reset", "ECONNRESET");
  const withinDepth = nestError(leaf, DEPTH_FOUR);
  const beyondDepth = nestError(leaf, DEPTH_FIVE);

  expect(systemCode(withinDepth)).toBe("ECONNRESET");
  expect(systemCode(beyondDepth)).toBeUndefined();

  const bogusCodeError = createErrorWithCode(
    "secret details",
    "SECRET_TOKEN_XYZ_999",
  );
  expect(systemCode(bogusCodeError)).toBeUndefined();
  expect(systemCode({ code: "ECONNREFUSED" })).toBeUndefined();
  expect(systemCode("ECONNREFUSED")).toBeUndefined();
  expect(systemCode(null)).toBeUndefined();

  const throwingCauseError = new Error("outer");
  Object.defineProperty(throwingCauseError, "cause", {
    get() {
      throw new Error("getter exploded");
    },
  });
  expect(systemCode(throwingCauseError)).toBeUndefined();

  const describedUnknownTransport = describeFailure(
    failure("EARLY_ACCESS_TRANSPORT", bogusCodeError),
  );
  expect(describedUnknownTransport).toStrictEqual({
    cause_kind: "network",
    code: "EARLY_ACCESS_TRANSPORT",
    message: "The dependency connection failed.",
    next: "Check EARLY_ACCESS_ENDPOINT, DNS, TLS and listener. Reconcile before replaying.",
    source: "postEarlyAccess",
  });
  expect(describedUnknownTransport).not.toHaveProperty("system_code");
  expect(describedUnknownTransport).not.toHaveProperty("field");
  expect(describedUnknownTransport).not.toHaveProperty("dependency_status");
});

test.each(["email", "framework", "incident", "form"] as const)(
  "EARLY_ACCESS_INVALID classifies non-honeypot field %s as invalid_field",
  (field) => {
    const described = describeFailure(
      failure("EARLY_ACCESS_INVALID", new Error("bad input"), { field }),
    );
    expect(described).toMatchObject({
      cause_kind: "invalid_field",
      field,
    });
  },
);
