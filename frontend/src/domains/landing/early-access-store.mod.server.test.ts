import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";

import type { EarlyAccessInput } from "#/domains/landing/early-access-form.mod";
import {
  EMAIL_MAX_LENGTH,
  FRAMEWORK_MAX_LENGTH,
  INCIDENT_MAX_LENGTH,
} from "#/domains/landing/early-access-form.mod";
import {
  ABORT_LISTENER_OPTIONS,
  createConnectionRefusedError,
  createIncomingRequest,
  DESIGN_PARTNER_INPUT,
  DISTINCT_ID_HEADER,
  DISTINCT_ID_SENTINEL,
  EARLY_ACCESS_ENDPOINT,
  EARLY_ACCESS_TIMEOUT_MS,
  HTTP_FORBIDDEN_STATUS_CODE,
  ONE_MILLISECOND_MS,
  runStoreWithRuntime,
  WAITLIST_INPUT,
} from "#/domains/landing/early-access-store-test-helpers.mod.server";
import { NO_CONTENT_STATUS_CODE } from "#/shared/constants/http/status-codes/status-codes.mod";
import {
  SAFE_ERROR_MESSAGE,
  SERVICE_UNAVAILABLE_STATUS_CODE,
  SESSION_A,
  SESSION_ID_HEADER,
} from "#/shared/libs/effect/request-runtime-test-helpers.mod.server";

const BLANK_SPACE_COUNT = 3;
const BLANK_SPACES = " ".repeat(BLANK_SPACE_COUNT);

const server = setupServer();

beforeAll(() => {
  server.listen({ onUnhandledFrame: "error" });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  server.resetHandlers();
});

afterAll(() => {
  server.close();
});

test("transport failure returns network, sends one POST, logs EARLY_ACCESS_TRANSPORT without visitor data", async () => {
  const onPost = vi.fn(() => HttpResponse.error());
  server.use(http.post(EARLY_ACCESS_ENDPOINT, onPost));

  const { completed, outcome, reference, stdoutText } =
    await runStoreWithRuntime(WAITLIST_INPUT);

  expect(outcome).toStrictEqual({
    status: "fulfilled",
    value: { reason: "network", stored: false },
  });
  expect(onPost).toHaveBeenCalledOnce();
  expect(completed).toHaveLength(1);
  expect(completed[0]).toMatchObject({
    code: "EARLY_ACCESS_TRANSPORT",
    level: "ERROR",
    operation: "early_access.store",
    outcome: "failure",
    reference,
  });
  expect(stdoutText).not.toContain(WAITLIST_INPUT.email);
  expect(stdoutText).not.toContain(WAITLIST_INPUT.framework);
});

test("connection refusal returns network, sends one POST, and logs ECONNREFUSED transport record", async () => {
  const fetchMock = vi
    .fn<typeof fetch>()
    .mockRejectedValue(createConnectionRefusedError());
  vi.stubGlobal("fetch", fetchMock);

  const { completed, outcome, reference, stdoutText } =
    await runStoreWithRuntime(DESIGN_PARTNER_INPUT);

  expect(outcome).toStrictEqual({
    status: "fulfilled",
    value: { reason: "network", stored: false },
  });
  expect(fetchMock).toHaveBeenCalledOnce();
  expect(completed).toHaveLength(1);
  expect(completed[0]).toMatchObject({
    cause_kind: "connection_refused",
    code: "EARLY_ACCESS_TRANSPORT",
    level: "ERROR",
    operation: "early_access.store",
    outcome: "failure",
    reference,
    system_code: "ECONNREFUSED",
  });
  expect(stdoutText).not.toContain(DESIGN_PARTNER_INPUT.email);
  expect(stdoutText).not.toContain(DESIGN_PARTNER_INPUT.framework);
  expect(stdoutText).not.toContain(DESIGN_PARTNER_INPUT.incident);
});

test("waitlist 204 normalizes row, strips sentinels, isolates analytics IDs from sink and distinct ID from logs", async () => {
  const captured: unknown[] = [];
  server.use(
    http.post(EARLY_ACCESS_ENDPOINT, async ({ request }) => {
      const body = await request.json();
      captured.push({
        body,
        contentType: request.headers.get("content-type"),
        distinctHeader: request.headers.get(DISTINCT_ID_HEADER),
        sessionHeader: request.headers.get(SESSION_ID_HEADER),
      });
      return new HttpResponse(null, { status: NO_CONTENT_STATUS_CODE });
    }),
  );
  const request = createIncomingRequest({
    [DISTINCT_ID_HEADER]: DISTINCT_ID_SENTINEL,
    [SESSION_ID_HEADER]: SESSION_A,
  });

  const { completed, outcome, reference, stdoutText } =
    await runStoreWithRuntime(
      {
        companyWebsite: " \n\t ",
        email: WAITLIST_INPUT.email,
        extraSentinel: "extra_field_must_not_reach_sink",
        form: "waitlist",
        framework: " \n\t ",
        incident: "An incident must not be stored for the waitlist.",
      },
      request,
    );

  expect(outcome).toStrictEqual({
    status: "fulfilled",
    value: { stored: true },
  });
  expect(captured).toStrictEqual([
    {
      body: {
        email: WAITLIST_INPUT.email,
        form: "waitlist",
        framework: "",
        incident: "",
      },
      contentType: "application/json",
      distinctHeader: null,
      sessionHeader: null,
    },
  ]);
  expect(completed).toHaveLength(1);
  expect(completed[0]).toMatchObject({
    level: "INFO",
    operation: "early_access.store",
    outcome: "ok",
    reference,
    sessionId: SESSION_A,
  });
  expect(stdoutText).not.toContain(WAITLIST_INPUT.email);
  expect(stdoutText).not.toContain(DISTINCT_ID_SENTINEL);
  expect(stdoutText).not.toContain("extra_field_must_not_reach_sink");
});

test("design-partner 200 sends trimmed values at exact allowed limits without logging visitor text", async () => {
  const bodies: unknown[] = [];
  server.use(
    http.post(EARLY_ACCESS_ENDPOINT, async ({ request }) => {
      bodies.push(await request.json());
      return HttpResponse.json({ ok: true });
    }),
  );
  const email = `a@${"b".repeat(EMAIL_MAX_LENGTH - "a@.com".length)}.com`;
  const framework = "f".repeat(FRAMEWORK_MAX_LENGTH);
  const incident = "i".repeat(INCIDENT_MAX_LENGTH);
  const input: EarlyAccessInput = {
    companyWebsite: " \n\t ",
    email,
    form: "design_partner",
    framework: ` ${framework} `,
    incident: ` ${incident} `,
  };

  const { completed, outcome, stdoutText } = await runStoreWithRuntime(input);

  expect(outcome).toStrictEqual({
    status: "fulfilled",
    value: { stored: true },
  });
  expect(bodies).toStrictEqual([
    { email, form: "design_partner", framework, incident },
  ]);
  expect(completed).toHaveLength(1);
  expect(completed[0]).toMatchObject({
    operation: "early_access.store",
    outcome: "ok",
  });
  expect(stdoutText).not.toContain(email);
  expect(stdoutText).not.toContain(framework);
  expect(stdoutText).not.toContain(incident);
});

const INVALID_CASES = [
  {
    causeKind: "honeypot",
    field: "companyWebsite",
    input: {
      ...WAITLIST_INPUT,
      companyWebsite: "https://spam-waitlist.invalid",
    },
    label: "filled waitlist honeypot",
  },
  {
    causeKind: "honeypot",
    field: "companyWebsite",
    input: {
      ...DESIGN_PARTNER_INPUT,
      companyWebsite: "https://spam-partner.invalid",
    },
    label: "filled design_partner honeypot",
  },
  {
    causeKind: "invalid_field",
    field: "email",
    input: {
      ...WAITLIST_INPUT,
      email: " name@company.invalid",
    },
    label: "padded email is not trimmed",
  },
  {
    causeKind: "invalid_field",
    field: "email",
    input: {
      ...WAITLIST_INPUT,
      email: `a@${"b".repeat(EMAIL_MAX_LENGTH - "a@.com".length + 1)}.com`,
    },
    label: "overlong email",
  },
  {
    causeKind: "invalid_field",
    field: "framework",
    input: {
      ...WAITLIST_INPUT,
      framework: "x".repeat(FRAMEWORK_MAX_LENGTH + 1),
    },
    label: "overlong waitlist framework",
  },
  {
    causeKind: "invalid_field",
    field: "framework",
    input: {
      ...DESIGN_PARTNER_INPUT,
      framework: BLANK_SPACES,
    },
    label: "empty design_partner framework",
  },
  {
    causeKind: "invalid_field",
    field: "incident",
    input: {
      ...DESIGN_PARTNER_INPUT,
      incident: "x".repeat(INCIDENT_MAX_LENGTH + 1),
    },
    label: "overlong design_partner incident",
  },
  {
    causeKind: "invalid_field",
    field: "incident",
    input: {
      ...DESIGN_PARTNER_INPUT,
      incident: " \t\n ",
    },
    label: "empty design_partner incident",
  },
  {
    causeKind: "invalid_field",
    field: "form",
    input: {
      ...WAITLIST_INPUT,
      form: "enterprise",
    },
    label: "unknown form discriminant falls back to form",
  },
  {
    causeKind: "invalid_field",
    field: "form",
    input: "not-an-object",
    label: "non-object input falls back to form",
  },
] as const;

test.each(INVALID_CASES)(
  "invalid input ($label) sends zero POSTs and logs EARLY_ACCESS_INVALID with field $field",
  async ({ causeKind, field, input }) => {
    const onPost = vi.fn(() => HttpResponse.json({ ok: true }));
    server.use(http.post(EARLY_ACCESS_ENDPOINT, onPost));

    const { completed, outcome, reference, stdoutText } =
      await runStoreWithRuntime(input);

    expect(outcome).toStrictEqual({
      status: "fulfilled",
      value: { reason: "invalid", stored: false },
    });
    expect(onPost).not.toHaveBeenCalled();
    expect(completed).toHaveLength(1);
    expect(completed[0]).toMatchObject({
      cause_kind: causeKind,
      code: "EARLY_ACCESS_INVALID",
      field,
      level: "WARN",
      operation: "early_access.store",
      outcome: "failure",
      reference,
    });
    expect(stdoutText).not.toContain(WAITLIST_INPUT.email);
    expect(stdoutText).not.toContain(DESIGN_PARTNER_INPUT.email);
    expect(stdoutText).not.toContain(DESIGN_PARTNER_INPUT.framework);
    expect(stdoutText).not.toContain(DESIGN_PARTNER_INPUT.incident);
    expect(stdoutText).not.toContain("spam-waitlist.invalid");
    expect(stdoutText).not.toContain("spam-partner.invalid");
  },
);

test.each([
  ["503 service unavailable", SERVICE_UNAVAILABLE_STATUS_CODE],
  ["403 sink refusal", HTTP_FORBIDDEN_STATUS_CODE],
] as const)(
  "sink %s returns server, sends one POST, cancels unused body even if cancel rejects, and logs EARLY_ACCESS_STATUS",
  async (_label, statusCode) => {
    const onCancel = vi.fn(async () => {
      await Promise.resolve();
      throw new Error("The response body could not be released");
    });
    const onPost = vi.fn(() => {
      const body = new ReadableStream<Uint8Array>({
        cancel: onCancel,
        start(controller) {
          controller.enqueue(new TextEncoder().encode("unused response body"));
        },
      });
      return new HttpResponse(body, { status: statusCode });
    });
    server.use(http.post(EARLY_ACCESS_ENDPOINT, onPost));

    const { completed, outcome, reference, stdoutText } =
      await runStoreWithRuntime(DESIGN_PARTNER_INPUT);

    expect(outcome).toStrictEqual({
      status: "fulfilled",
      value: { reason: "server", stored: false },
    });
    expect(onPost).toHaveBeenCalledOnce();
    expect(onCancel).toHaveBeenCalledOnce();
    expect(completed).toHaveLength(1);
    expect(completed[0]).toMatchObject({
      code: "EARLY_ACCESS_STATUS",
      dependency_status: statusCode,
      level: "ERROR",
      operation: "early_access.store",
      outcome: "failure",
      reference,
    });
    expect(stdoutText).not.toContain(DESIGN_PARTNER_INPUT.email);
    expect(stdoutText).not.toContain(DESIGN_PARTNER_INPUT.framework);
    expect(stdoutText).not.toContain(DESIGN_PARTNER_INPUT.incident);
  },
);

test("stalled sink hits the 5000 ms Effect deadline once, returns network, and logs EARLY_ACCESS_TIMEOUT", async () => {
  vi.useFakeTimers();
  const signals: Array<AbortSignal | undefined> = [];
  const fetchMock = vi.fn<typeof fetch>(async (_input, init) => {
    signals.push(init?.signal ?? undefined);
    const pending = Promise.withResolvers<Response>();
    init?.signal?.addEventListener(
      "abort",
      () => {
        pending.reject(new DOMException("Aborted", "AbortError"));
      },
      ABORT_LISTENER_OPTIONS,
    );
    return pending.promise;
  });
  vi.stubGlobal("fetch", fetchMock);

  const pendingRun = runStoreWithRuntime(DESIGN_PARTNER_INPUT);
  await vi.advanceTimersByTimeAsync(
    EARLY_ACCESS_TIMEOUT_MS - ONE_MILLISECOND_MS,
  );
  expect(signals[0]?.aborted).toBe(false);
  await vi.advanceTimersByTimeAsync(ONE_MILLISECOND_MS);

  const { completed, outcome, reference, stdoutText } = await pendingRun;

  expect(outcome).toStrictEqual({
    status: "fulfilled",
    value: { reason: "network", stored: false },
  });
  expect(fetchMock).toHaveBeenCalledOnce();
  expect(signals[0]?.aborted).toBe(true);
  expect(completed).toHaveLength(1);
  expect(completed[0]).toMatchObject({
    code: "EARLY_ACCESS_TIMEOUT",
    level: "ERROR",
    next: "Check sink latency. Delivery is unknown; reconcile before replaying.",
    operation: "early_access.store",
    outcome: "failure",
    reference,
  });
  expect(stdoutText).not.toContain(DESIGN_PARTNER_INPUT.email);
  expect(stdoutText).not.toContain(DESIGN_PARTNER_INPUT.framework);
  expect(stdoutText).not.toContain(DESIGN_PARTNER_INPUT.incident);
});

test("aborted incoming request signal cancels transport and logs REQUEST_CANCELLED", async () => {
  const fetchMock = vi.fn<typeof fetch>(async (_input, init) => {
    const pending = Promise.withResolvers<Response>();
    init?.signal?.addEventListener(
      "abort",
      () => {
        pending.reject(new DOMException("Aborted", "AbortError"));
      },
      ABORT_LISTENER_OPTIONS,
    );
    return pending.promise;
  });
  vi.stubGlobal("fetch", fetchMock);
  const controller = new AbortController();
  controller.abort();

  const { completed, outcome, reference } = await runStoreWithRuntime(
    WAITLIST_INPUT,
    createIncomingRequest(undefined, controller.signal),
  );

  expect(outcome.status).toBe("rejected");
  expect.assert(outcome.status === "rejected");
  expect.assert(outcome.reason instanceof Error);
  expect(outcome.reason.message).toBe(SAFE_ERROR_MESSAGE);
  expect(fetchMock).not.toHaveBeenCalled();
  expect(completed).toHaveLength(1);
  expect(completed[0]).toMatchObject({
    code: "REQUEST_CANCELLED",
    level: "WARN",
    operation: "early_access.store",
    outcome: "cancelled",
    reference,
  });
});

test("unexpected defect rejects with safe error and logs UNEXPECTED_DEFECT without secret text", async () => {
  const secretDetail = "secret_getter_defect_payload";
  const hostileInput = Object.defineProperty({}, "form", {
    enumerable: true,
    get() {
      throw new Error(secretDetail);
    },
  });

  const { completed, outcome, reference, stdoutText } =
    await runStoreWithRuntime(hostileInput);

  expect(outcome.status).toBe("rejected");
  expect.assert(outcome.status === "rejected");
  expect.assert(outcome.reason instanceof Error);
  expect(outcome.reason.message).toBe(SAFE_ERROR_MESSAGE);
  expect(completed).toHaveLength(1);
  expect(completed[0]).toMatchObject({
    code: "UNEXPECTED_DEFECT",
    error_class: "Error",
    level: "ERROR",
    operation: "early_access.store",
    outcome: "defect",
    reference,
  });
  expect(stdoutText).not.toContain(secretDetail);
});
