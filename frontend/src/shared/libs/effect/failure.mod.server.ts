import * as Data from "effect/Data";
import * as Result from "effect/Result";

const MAX_CAUSE_DEPTH = 5;

const ACTIONS = {
  EARLY_ACCESS_INVALID:
    "Check the indicated field and empty honeypot; no write was attempted.",
  EARLY_ACCESS_TRANSPORT:
    "Check EARLY_ACCESS_ENDPOINT, DNS, TLS and listener. Reconcile before replaying.",
  EARLY_ACCESS_TIMEOUT:
    "Check sink latency. Delivery is unknown; reconcile before replaying.",
  EARLY_ACCESS_STATUS:
    "Check the sink status and storage configuration. Reconcile before replaying.",
  BACKEND_TRANSPORT: "Check BACKEND_URL, DNS, TLS and backend availability.",
  BACKEND_STATUS: "Check the backend health status and service logs.",
  BACKEND_BODY: "Check the backend body and JSON serialization.",
  BACKEND_SCHEMA:
    "Check that /api/health returns a JSON object with status exactly reachable.",
  BACKEND_ATTEMPT_TIMEOUT:
    "Check backend latency against the 3000 ms attempt limit.",
  BACKEND_TOTAL_TIMEOUT:
    "Check both attempts and delay against the 5000 ms total limit.",
} as const;

const Expected = Data.TaggedError("RequestFailure");

type Code = keyof typeof ACTIONS;

interface Details {
  readonly status?: number;
  readonly delay?: number;
  readonly timing?: "retry_after" | "backoff";
  readonly field?:
    | "email"
    | "framework"
    | "companyWebsite"
    | "incident"
    | "form";
}

interface Fields extends Details {
  code: Code;
  operation: "early_access.store" | "products.getMessage";
  cause: unknown;
  next: string;
}

const NETWORK_CAUSE_KINDS: ReadonlyMap<string, string> = new Map([
  ["ECONNREFUSED", "connection_refused"],
  ["ENOTFOUND", "dns"],
  ["EAI_AGAIN", "dns"],
  ["ECONNRESET", "reset"],
  ["EPIPE", "reset"],
  ["UND_ERR_SOCKET", "reset"],
  ["ETIMEDOUT", "transport_timeout"],
  ["UND_ERR_CONNECT_TIMEOUT", "transport_timeout"],
  ["EHOSTUNREACH", "network"],
  ["ENETUNREACH", "network"],
  ["CERT_HAS_EXPIRED", "tls"],
  ["ERR_TLS_CERT_ALTNAME_INVALID", "tls"],
  ["UNABLE_TO_VERIFY_LEAF_SIGNATURE", "tls"],
  ["SELF_SIGNED_CERT_IN_CHAIN", "tls"],
  ["DEPTH_ZERO_SELF_SIGNED_CERT", "tls"],
  ["ERR_SSL_WRONG_VERSION_NUMBER", "tls"],
]);

const TRANSPORT_FAILURE_MESSAGE = "The dependency connection failed.";
const STATUS_FAILURE_DETAIL = {
  cause_kind: "http_status",
  message: "The dependency returned a non-success status.",
} as const;
const SCHEMA_FAILURE_DETAIL = {
  cause_kind: "schema",
  message: "The backend health response did not match its schema.",
} as const;
const INVALID_INPUT_MESSAGE = "Early-access input was rejected.";
const BODY_FAILURE_MESSAGE = "The backend response was not readable JSON.";
const TIMEOUT_FAILURE_MESSAGE = "The dependency exceeded its deadline.";

export const failure = (code: Code, cause: unknown, details?: Details) =>
  new Expected<Fields>({
    code,
    operation: code.startsWith("BACKEND_")
      ? "products.getMessage"
      : "early_access.store",
    cause,
    next: ACTIONS[code],
    ...details,
  });

export type RequestFailure = ReturnType<typeof failure>;

function readRecognizedSystemCode(value: unknown): string | undefined {
  let current = value;
  for (
    let depth = 0;
    depth < MAX_CAUSE_DEPTH && current instanceof Error;
    depth += 1
  ) {
    if (
      "code" in current &&
      typeof current.code === "string" &&
      NETWORK_CAUSE_KINDS.has(current.code)
    ) {
      return current.code;
    }
    current = current.cause;
  }
  return undefined;
}

export function systemCode(value: unknown): string | undefined {
  return Result.getOrElse(
    Result.try(() => readRecognizedSystemCode(value)),
    () => undefined,
  );
}

function classifyNetworkCause(code: string | undefined): string {
  return code == null
    ? "network"
    : (NETWORK_CAUSE_KINDS.get(code) ?? "network");
}

function describeNonTransportFailure(error: RequestFailure): {
  cause_kind: string;
  message: string;
} {
  switch (error.code) {
    case "EARLY_ACCESS_STATUS":
    case "BACKEND_STATUS": {
      return STATUS_FAILURE_DETAIL;
    }
    case "EARLY_ACCESS_INVALID": {
      return {
        cause_kind:
          error.field === "companyWebsite" ? "honeypot" : "invalid_field",
        message: INVALID_INPUT_MESSAGE,
      };
    }
    case "BACKEND_BODY": {
      return {
        cause_kind:
          error.cause instanceof SyntaxError ? "invalid_json" : "response_body",
        message: BODY_FAILURE_MESSAGE,
      };
    }
    case "BACKEND_SCHEMA": {
      return SCHEMA_FAILURE_DETAIL;
    }
    default: {
      return {
        cause_kind:
          error.code === "BACKEND_TOTAL_TIMEOUT"
            ? "total_timeout"
            : "attempt_timeout",
        message: TIMEOUT_FAILURE_MESSAGE,
      };
    }
  }
}

export function describeFailure(error: RequestFailure) {
  const recognizedSystemCode = systemCode(error.cause);
  const common = {
    code: error.code,
    next: error.next,
    ...(error.field != null && { field: error.field }),
    ...(error.status != null &&
      error.status !== 0 && { dependency_status: error.status }),
    ...(recognizedSystemCode != null && { system_code: recognizedSystemCode }),
  };

  if (error.code.endsWith("TRANSPORT")) {
    return {
      ...common,
      source:
        error.operation === "early_access.store"
          ? "postEarlyAccess"
          : "getHealth",
      cause_kind: classifyNetworkCause(recognizedSystemCode),
      message: TRANSPORT_FAILURE_MESSAGE,
    };
  }

  return {
    ...common,
    ...describeNonTransportFailure(error),
  };
}
