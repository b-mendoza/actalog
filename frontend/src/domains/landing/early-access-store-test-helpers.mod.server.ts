import { expect } from "vitest";

import type { EarlyAccessInput } from "#/domains/landing/early-access-form.mod";
import { saveEarlyAccess } from "#/domains/landing/early-access-store.mod.server";
import {
  INTERNAL_SERVER_ERROR_STATUS_CODE,
  OK_STATUS_CODE,
} from "#/shared/constants/http/status-codes/status-codes.mod";
import type { RequestRuntime } from "#/shared/libs/effect/request-runtime.mod.server";
import { openRequest } from "#/shared/libs/effect/request-runtime.mod.server";
import {
  captureStdout,
  flushMicrotasks,
  OK_RESPONSE_INIT,
  parseDiagnosticLines,
  REQUEST_URL,
  runInStartEntry,
  TEST_RAW_ENV,
} from "#/shared/libs/effect/request-runtime-test-helpers.mod.server";

export const EARLY_ACCESS_ENDPOINT = "https://sink.invalid/early-access";
export const EARLY_ACCESS_TIMEOUT_MS = 5000;
export const ONE_MILLISECOND_MS = 1;
export const HTTP_FORBIDDEN_STATUS_CODE = 403;
export const DISTINCT_ID_HEADER = "X-POSTHOG-DISTINCT-ID";
export const DISTINCT_ID_SENTINEL = "distinct_id_must_not_leak";
export const ABORT_LISTENER_OPTIONS = { once: true } as const;

const REFERENCE_LENGTH = 16;

const CONNECTION_REFUSED_PROPS = { code: "ECONNREFUSED" } as const;

export const WAITLIST_INPUT = {
  companyWebsite: "",
  email: "waitlist-secret@company.invalid",
  form: "waitlist",
  framework: "Claude Code",
} as const satisfies EarlyAccessInput;

export const DESIGN_PARTNER_INPUT = {
  companyWebsite: "",
  email: "partner-secret@company.invalid",
  form: "design_partner",
  framework: "PrivatePartnerFramework",
  incident: "PrivatePartnerIncident dropped production table.",
} as const satisfies EarlyAccessInput;

export function createIncomingRequest(
  headers?: HeadersInit,
  signal?: AbortSignal,
): Request {
  return new Request(REQUEST_URL, {
    ...(headers != null && { headers }),
    method: "POST",
    ...(signal != null && { signal }),
  });
}

async function invokeStore(runtime: RequestRuntime, data: unknown) {
  return saveEarlyAccess(runtime, data);
}

export async function runStoreWithRuntime(
  data: unknown,
  request: Request = createIncomingRequest(),
) {
  const stdoutLines = captureStdout();
  const outcomes: Array<
    PromiseSettledResult<Awaited<ReturnType<typeof saveEarlyAccess>>>
  > = [];
  const { requestIdHeader } = await runInStartEntry(
    request,
    async (incomingRequest) => {
      const opened = openRequest(incomingRequest, TEST_RAW_ENV);
      if (opened instanceof Response) {
        return opened;
      }
      const [settled] = await Promise.allSettled([
        invokeStore(opened.runtime, data),
      ]);
      outcomes.push(settled);
      opened.finish(
        settled.status === "fulfilled"
          ? OK_STATUS_CODE
          : INTERNAL_SERVER_ERROR_STATUS_CODE,
      );
      return new Response(null, OK_RESPONSE_INIT);
    },
  );
  await flushMicrotasks();
  const [outcome] = outcomes;
  expect.assert(outcome != null && requestIdHeader != null);
  const records = parseDiagnosticLines(stdoutLines);
  const completed = records.filter(
    (record) =>
      record["event"] === "operation.completed" &&
      record["operation"] === "early_access.store",
  );
  return {
    completed,
    outcome,
    reference: requestIdHeader.slice(0, REFERENCE_LENGTH),
    requestIdHeader,
    stdoutText: stdoutLines.join("\n"),
  };
}

export function createConnectionRefusedError(): TypeError {
  const inner = Object.assign(
    new Error("connect ECONNREFUSED"),
    CONNECTION_REFUSED_PROPS,
  );
  return new TypeError("fetch failed", { cause: inner });
}
