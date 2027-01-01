import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";

import {
  BASE_ORIGIN,
  createServerEntryHarness,
  createStreamingTestRouter,
  FALLBACK_TEXT,
  LAZY_FORM_TEXT,
  readRemainingText,
  readUntilText,
  SHELL_HEADING_TEXT,
  stubTestEnvironment,
} from "#/server-test-helpers.mod.server";
import { OK_STATUS_CODE } from "#/shared/constants/http/status-codes/status-codes.mod";
import {
  captureStdout,
  flushMicrotasks,
  parseDiagnosticLines,
  REQUEST_ID_HEADER,
  REQUEST_ID_HEX_PATTERN,
  TEST_RAW_ENV,
} from "#/shared/libs/effect/request-runtime-test-helpers.mod.server";

const GOOGLEBOT_USER_AGENT =
  "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";
const FIRST_RECORD_INDEX = 0;

const harness = createServerEntryHarness();

beforeAll(async () => {
  await harness.install();
});

afterEach(() => {
  harness.clearRouter();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

afterAll(() => {
  harness.uninstall();
});

test("server entry streams progressive shell bytes before lazy form resolves without reading or wrapping the stream", async () => {
  stubTestEnvironment();
  const stdoutLines = captureStdout();
  const deferredForm = Promise.withResolvers<string>();
  const createdRouters: Array<ReturnType<typeof createStreamingTestRouter>> =
    [];

  const response = await harness.fetchWithRouter(
    new Request(`${BASE_ORIGIN}/`),
    () => {
      const router = createStreamingTestRouter(deferredForm.promise);
      createdRouters.push(router);
      return router;
    },
  );

  expect(response.status).toBe(OK_STATUS_CODE);
  expect(response.headers.get("Content-Type")).toContain("text/html");
  const requestId = response.headers.get(REQUEST_ID_HEADER);
  expect.assert(requestId != null);
  expect(requestId).toMatch(REQUEST_ID_HEX_PATTERN);
  expect.assert(response.body != null);
  expect(response.body.locked).toBe(false);

  const reader = response.body.getReader();
  const initial = await readUntilText(reader, FALLBACK_TEXT);
  expect(initial.done).toBe(false);
  expect(initial.collected).toContain(SHELL_HEADING_TEXT);
  expect(initial.collected).toContain(String(TEST_RAW_ENV["CONTACT_URL"]));
  expect(initial.collected).not.toContain(LAZY_FORM_TEXT);
  const [activeRouter] = createdRouters;
  expect.assert(activeRouter != null);
  expect(activeRouter.serverSsr).toBeDefined();

  deferredForm.resolve(LAZY_FORM_TEXT);
  const tail = await readRemainingText(reader);
  expect(tail).toContain(LAZY_FORM_TEXT);

  await flushMicrotasks();
  const completedRequests = parseDiagnosticLines(stdoutLines).filter(
    (record) => record["event"] === "request.completed",
  );
  expect(completedRequests).toHaveLength(1);
  expect(completedRequests[FIRST_RECORD_INDEX]).toMatchObject({
    outcome: "ok",
    request_id: requestId,
    status: OK_STATUS_CODE,
  });
});

test("server entry buffers full lazy form content for bot user agents", async () => {
  stubTestEnvironment();
  const stdoutLines = captureStdout();
  const deferredForm = Promise.withResolvers<string>();

  let hasResolvedResponse = false;
  const fetchBotPage = async () => {
    const result = await harness.fetchWithRouter(
      new Request(`${BASE_ORIGIN}/`, {
        headers: { "user-agent": GOOGLEBOT_USER_AGENT },
      }),
      () => createStreamingTestRouter(deferredForm.promise),
    );
    hasResolvedResponse = true;
    return result;
  };
  const responsePromise = fetchBotPage();

  await flushMicrotasks();
  expect(hasResolvedResponse).toBe(false);

  deferredForm.resolve(LAZY_FORM_TEXT);
  const response = await responsePromise;
  const html = await response.text();
  expect(response.status).toBe(OK_STATUS_CODE);
  expect(html).toContain(SHELL_HEADING_TEXT);
  expect(html).toContain(LAZY_FORM_TEXT);

  await flushMicrotasks();
  const completedRequests = parseDiagnosticLines(stdoutLines).filter(
    (record) => record["event"] === "request.completed",
  );
  expect(completedRequests).toHaveLength(1);
});
