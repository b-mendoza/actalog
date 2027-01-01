import { afterEach, expect, test, vi } from "vitest";

import {
  FORBIDDEN_STATUS_CODE,
  INTERNAL_SERVER_ERROR_STATUS_CODE,
} from "#/shared/constants/http/status-codes/status-codes.mod";
import {
  csrfFailure,
  openRequest,
} from "#/shared/libs/effect/request-runtime.mod.server";
import {
  captureStdout,
  FORBIDDEN_BODY,
  LOCAL_BUILD_ID,
  parseDiagnosticLines,
  PRODUCTION_RAW_ENV,
  REQUEST_ID_HEADER,
  REQUEST_ID_HEX_PATTERN,
  REQUEST_URL,
  SAFE_ERROR_MESSAGE,
  SESSION_ID_HEADER,
} from "#/shared/libs/effect/request-runtime-test-helpers.mod.server";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

async function waitOneTimerTick(): Promise<void> {
  const tick = Promise.withResolvers<null>();
  setTimeout(() => {
    tick.resolve(null);
  }, 0);
  await tick.promise;
}

test("openRequest returns safe 500 with X-Request-ID and stdout-only ENV_INVALID on invalid configuration", async () => {
  const stdoutLines = captureStdout();
  const fetchSpy = vi.spyOn(globalThis, "fetch");

  const invalidRaw: NodeJS.ProcessEnv = {
    ...PRODUCTION_RAW_ENV,
    BACKEND_URL: "not-a-valid-url",
  };
  const response = openRequest(new Request(REQUEST_URL), invalidRaw);
  expect.assert(response instanceof Response);
  expect(response.status).toBe(INTERNAL_SERVER_ERROR_STATUS_CODE);
  expect(await response.text()).toBe(SAFE_ERROR_MESSAGE);
  const requestId = response.headers.get(REQUEST_ID_HEADER);
  expect.assert(requestId != null);
  expect(requestId).toMatch(REQUEST_ID_HEX_PATTERN);
  await waitOneTimerTick();
  expect(fetchSpy).not.toHaveBeenCalled();
  expect(stdoutLines.join("\n")).not.toContain("not-a-valid-url");

  const records = parseDiagnosticLines(stdoutLines);
  expect(records).toHaveLength(1);
  expect(records[0]).toMatchObject({
    code: "ENV_INVALID",
    deployment_environment: "production",
    field: "BACKEND_URL",
    next: "BACKEND_URL is missing or invalid. Set it to the HTTP or HTTPS URL of the backend service.",
    request_id: requestId,
    status: INTERNAL_SERVER_ERROR_STATUS_CODE,
  });
});

test("openRequest falls back to unknown deployment and local build ID when metadata is invalid", () => {
  const stdoutLines = captureStdout();
  const response = openRequest(new Request(REQUEST_URL), {
    NODE_ENV: "invalid-stage",
  });
  expect.assert(response instanceof Response);
  expect(response.status).toBe(INTERNAL_SERVER_ERROR_STATUS_CODE);
  const records = parseDiagnosticLines(stdoutLines);
  expect(records).toMatchObject([
    {
      code: "ENV_INVALID",
      deployment_environment: "unknown",
      release: LOCAL_BUILD_ID,
      status: INTERNAL_SERVER_ERROR_STATUS_CODE,
    },
  ]);
});

test("csrfFailure writes stdout-only CSRF_REJECTED with metadata fallback, omits invalid session, and returns 403 Forbidden", async () => {
  const stdoutLines = captureStdout();
  const fetchSpy = vi.spyOn(globalThis, "fetch");
  vi.stubEnv("NODE_ENV", "invalid-mode");
  vi.stubEnv("BACKEND_URL", "");
  vi.stubEnv("POSTHOG_PROJECT_TOKEN", "");

  const request = new Request(REQUEST_URL, {
    headers: { [SESSION_ID_HEADER]: "not-a-uuidv7" },
    method: "POST",
  });
  const response = csrfFailure(request);

  expect(response.status).toBe(FORBIDDEN_STATUS_CODE);
  expect(await response.text()).toBe(FORBIDDEN_BODY);
  const requestId = response.headers.get(REQUEST_ID_HEADER);
  expect.assert(requestId != null);
  expect(requestId).toMatch(REQUEST_ID_HEX_PATTERN);
  await waitOneTimerTick();
  expect(fetchSpy).not.toHaveBeenCalled();

  const records = parseDiagnosticLines(stdoutLines);
  expect(records).toHaveLength(1);
  expect(records[0]).toMatchObject({
    code: "CSRF_REJECTED",
    deployment_environment: "unknown",
    next: "Check the same-origin request headers and proxy origin configuration. Do not disable CSRF.",
    release: LOCAL_BUILD_ID,
    request_id: requestId,
    status: FORBIDDEN_STATUS_CODE,
  });
  expect(records[0]).not.toHaveProperty("sessionId");
});
