import { getResponseHeader } from "@tanstack/react-start/server";
import { createServerEntry } from "@tanstack/react-start/server-entry";
import * as ProtobufReader from "effect/protobuf/ProtobufReader";
import { expect, vi } from "vitest";

import {
  INTERNAL_SERVER_ERROR_STATUS_CODE,
  OK_STATUS_CODE,
} from "#/shared/constants/http/status-codes/status-codes.mod";

export const POSTHOG_LOGS_URL = "https://us.i.posthog.com/i/v1/logs";
export const LOCAL_TRACES_URL = "http://127.0.0.1:4318/v1/traces";
export const REMOTE_COLLECTOR_URLS = [
  POSTHOG_LOGS_URL,
  LOCAL_TRACES_URL,
] as const;
export const REQUEST_URL = "https://frontend.test/landing";
export const REQUEST_ID_HEADER = "X-Request-ID";
export const SESSION_ID_HEADER = "X-POSTHOG-SESSION-ID";
export const SAFE_ERROR_MESSAGE = "The request could not be completed.";
export const FORBIDDEN_BODY = "Forbidden";
export const LOCAL_BUILD_ID = "local";
export const REQUEST_ID_HEX_PATTERN = /^[0-9a-f]{32}$/v;
export const SESSION_A = "01955c6e-1234-7abc-8def-0123456789ab";
export const SESSION_B = "01955c6e-5678-7def-9abc-fedcba987654";
const RELEASE_A = "0123456789abcdef0123456789abcdef01234567";
const RELEASE_B = "fedcba9876543210fedcba9876543210fedcba98";
export const SERVICE_UNAVAILABLE_STATUS_CODE = 503;
export const EXPORT_TIMEOUT_MS = 1000;
const MICROTASK_FLUSH_ROUNDS = 8;

const RESOURCE_LOGS_FIELD = 1;
const SCOPE_LOGS_FIELD = 2;
const LOG_RECORDS_FIELD = 2;
const LOG_RECORD_ATTRIBUTES_FIELD = 6;
const KEY_VALUE_KEY_FIELD = 1;
const KEY_VALUE_VALUE_FIELD = 2;
const ANY_VALUE_STRING_FIELD = 1;

export const PRODUCTION_RAW_ENV: NodeJS.ProcessEnv = {
  BACKEND_URL: "https://backend.invalid/",
  CONTACT_URL: "mailto:contact@actalog.invalid",
  EARLY_ACCESS_ENDPOINT: "https://sink.invalid/early-access",
  NODE_ENV: "production",
  POSTHOG_PROJECT_TOKEN: "phc_synthetic_test_token_alpha",
  PRIVACY_CONTACT_EMAIL: "privacy@actalog.invalid",
  RELEASE_SHA: RELEASE_A,
  SITE_URL: "https://actalog.invalid",
  VERCEL_ENV: "production",
};

export const PREVIEW_RAW_ENV: NodeJS.ProcessEnv = {
  ...PRODUCTION_RAW_ENV,
  POSTHOG_PROJECT_TOKEN: "phc_synthetic_test_token_beta",
  RELEASE_SHA: RELEASE_B,
  VERCEL_ENV: "preview",
};

export const PRODUCTION_LOGS_OFF_RAW_ENV: NodeJS.ProcessEnv = {
  ...PRODUCTION_RAW_ENV,
  POSTHOG_SERVER_LOGS: "off",
};

export const TEST_RAW_ENV: NodeJS.ProcessEnv = {
  ...PRODUCTION_RAW_ENV,
  NODE_ENV: "test",
};

export const DEVELOPMENT_RAW_ENV: NodeJS.ProcessEnv = {
  BACKEND_URL: "https://backend.invalid/",
  CONTACT_URL: "mailto:contact@actalog.invalid",
  EARLY_ACCESS_ENDPOINT: "https://sink.invalid/early-access",
  NODE_ENV: "development",
  PRIVACY_CONTACT_EMAIL: "privacy@actalog.invalid",
  RELEASE_SHA: RELEASE_A,
  SITE_URL: "https://actalog.invalid",
};

export const DEVELOPMENT_TRACES_ON_RAW_ENV: NodeJS.ProcessEnv = {
  ...DEVELOPMENT_RAW_ENV,
  LOCAL_TRACES: "on",
};

export const OK_RESPONSE_INIT = { status: OK_STATUS_CODE } as const;
export const INTERNAL_ERROR_RESPONSE_INIT = {
  status: INTERNAL_SERVER_ERROR_STATUS_CODE,
} as const;

export function captureStdout(): string[] {
  const lines: string[] = [];
  vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
    lines.push(
      typeof chunk === "string" ? chunk : new TextDecoder().decode(chunk),
    );
    return true;
  });
  return lines;
}

function parseDiagnosticRecord(line: string): Record<string, unknown> {
  const jsonStart = line.indexOf("{");
  expect.assert(jsonStart !== -1);
  const parsed: unknown = JSON.parse(line.slice(jsonStart));
  expect.assert(
    typeof parsed === "object" && parsed != null && !Array.isArray(parsed),
  );
  return Object.fromEntries(Object.entries(parsed));
}

export function parseDiagnosticLines(
  lines: readonly string[],
): Array<Record<string, unknown>> {
  return lines.map((line) => parseDiagnosticRecord(line));
}

export function attachWaitUntil(
  request: Request,
  hook: (promise: Promise<unknown>) => void,
): Request {
  return Object.defineProperty(request, "waitUntil", {
    configurable: true,
    enumerable: true,
    value: hook,
    writable: true,
  });
}

export function createWaitUntilRecorder() {
  const tasks: Array<Promise<unknown>> = [];
  const waitUntil = vi.fn<(promise: Promise<unknown>) => void>((promise) => {
    tasks.push(promise);
  });

  async function settleFrom(index: number): Promise<void> {
    if (index >= tasks.length) {
      return;
    }
    const nextIndex = tasks.length;
    await Promise.all(tasks.slice(index, nextIndex));
    await settleFrom(nextIndex);
  }

  return {
    settle: async () => {
      await settleFrom(0);
    },
    tasks,
    waitUntil,
  };
}

export async function flushMicrotasks(
  rounds = MICROTASK_FLUSH_ROUNDS,
): Promise<void> {
  if (rounds <= 0) {
    return;
  }
  await Promise.resolve();
  await flushMicrotasks(rounds - 1);
}

export async function runInStartEntry(
  request: Request,
  handler: (incomingRequest: Request) => Promise<Response> | Response,
): Promise<{
  readonly requestIdHeader: string | undefined;
  readonly response: Response;
}> {
  const capturedHeaders: Array<string | undefined> = [];
  const handlerErrors: unknown[] = [];
  const invokeHandler = async (incomingRequest: Request) =>
    handler(incomingRequest);
  const entry = createServerEntry({
    async fetch(incomingRequest) {
      const [settled] = await Promise.allSettled([
        invokeHandler(incomingRequest),
      ]);
      if (settled.status === "rejected") {
        handlerErrors.push(settled.reason);
        return new Response(null, INTERNAL_ERROR_RESPONSE_INIT);
      }
      capturedHeaders.push(getResponseHeader(REQUEST_ID_HEADER));
      return settled.value;
    },
  });
  const response = await entry.fetch(request);
  expect(handlerErrors).toStrictEqual([]);
  return {
    requestIdHeader: capturedHeaders[0],
    response,
  };
}

function readAnyStringValue(reader: ProtobufReader.ProtobufReader): string {
  let stringValue = "";
  while (!reader.isDone()) {
    const tag = reader.tag();
    if (ProtobufReader.fieldNumber(tag) === ANY_VALUE_STRING_FIELD) {
      stringValue = reader.string();
    } else {
      reader.skip(tag);
    }
  }
  return stringValue;
}

function readKeyValueEntry(
  reader: ProtobufReader.ProtobufReader,
): readonly [string, string] {
  let key = "";
  let value = "";
  while (!reader.isDone()) {
    const tag = reader.tag();
    const field = ProtobufReader.fieldNumber(tag);
    if (field === KEY_VALUE_KEY_FIELD) {
      key = reader.string();
    } else if (field === KEY_VALUE_VALUE_FIELD) {
      value = readAnyStringValue(reader.delimited());
    } else {
      reader.skip(tag);
    }
  }
  return [key, value];
}

function readLogRecordAttributes(
  reader: ProtobufReader.ProtobufReader,
): Record<string, string> {
  const entries: Array<readonly [string, string]> = [];
  while (!reader.isDone()) {
    const tag = reader.tag();
    if (ProtobufReader.fieldNumber(tag) === LOG_RECORD_ATTRIBUTES_FIELD) {
      entries.push(readKeyValueEntry(reader.delimited()));
    } else {
      reader.skip(tag);
    }
  }
  return Object.fromEntries(entries);
}

function readScopeLogRecords(
  reader: ProtobufReader.ProtobufReader,
  output: Array<Record<string, string>>,
): void {
  while (!reader.isDone()) {
    const tag = reader.tag();
    if (ProtobufReader.fieldNumber(tag) === LOG_RECORDS_FIELD) {
      output.push(readLogRecordAttributes(reader.delimited()));
    } else {
      reader.skip(tag);
    }
  }
}

function readResourceLogRecords(
  reader: ProtobufReader.ProtobufReader,
  output: Array<Record<string, string>>,
): void {
  while (!reader.isDone()) {
    const tag = reader.tag();
    if (ProtobufReader.fieldNumber(tag) === SCOPE_LOGS_FIELD) {
      readScopeLogRecords(reader.delimited(), output);
    } else {
      reader.skip(tag);
    }
  }
}

export function decodeExportedLogRecords(
  bytes: Uint8Array,
): Array<Record<string, string>> {
  const records: Array<Record<string, string>> = [];
  const reader = ProtobufReader.make(bytes);
  while (!reader.isDone()) {
    const tag = reader.tag();
    if (ProtobufReader.fieldNumber(tag) === RESOURCE_LOGS_FIELD) {
      readResourceLogRecords(reader.delimited(), records);
    } else {
      reader.skip(tag);
    }
  }
  return records;
}
