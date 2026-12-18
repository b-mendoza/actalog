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
  saveEarlyAccess,
  STORE_TIMEOUT_MS,
} from "#/domains/landing/early-access-store.mod.server";

const EXPECTED_STORE_TIMEOUT_MS = 5000;
const HTTP_UNAVAILABLE = 503;

const server = setupServer();

beforeAll(() => {
  server.listen({ onUnhandledFrame: "error" });
});

afterAll(() => {
  server.close();
});

afterEach(() => {
  server.resetHandlers();
});

test("a network failure from the list sink is a network reason", async () => {
  server.use(
    http.post("https://lists.invalid/early-access", () => HttpResponse.error()),
  );
  const input: EarlyAccessInput = {
    email: "name@company.com",
    form: "waitlist",
    framework: "Claude Code",
    companyWebsite: "",
  };

  await expect(
    saveEarlyAccess(input, "https://lists.invalid/early-access"),
  ).resolves.toStrictEqual({ reason: "network", stored: false });
});

test("saveEarlyAccess allows an empty waitlist framework and excludes private fields", async () => {
  const bodies: unknown[] = [];
  server.use(
    http.post("https://lists.invalid/early-access", async ({ request }) => {
      bodies.push(await request.json());
      expect(request.headers.get("content-type")).toBe("application/json");
      return new HttpResponse(null, { status: 204 });
    }),
  );
  const input: EarlyAccessInput = {
    email: "name@company.com",
    form: "waitlist",
    framework: " \n\t ",
    companyWebsite: " \n\t ",
  };

  await expect(
    saveEarlyAccess(
      {
        ...input,
        incident: "An incident must not be stored for the waitlist.",
      },
      "https://lists.invalid/early-access",
    ),
  ).resolves.toStrictEqual({ stored: true });
  expect(bodies).toStrictEqual([
    {
      email: "name@company.com",
      form: "waitlist",
      framework: "",
      incident: "",
    },
  ]);
});

test("saveEarlyAccess sends trimmed design-partner values at the allowed limits", async () => {
  const bodies: unknown[] = [];
  server.use(
    http.post("https://lists.invalid/early-access", async ({ request }) => {
      bodies.push(await request.json());
      return HttpResponse.json({ ok: true });
    }),
  );
  const email = `a@${"b".repeat(EMAIL_MAX_LENGTH - "a@.com".length)}.com`;
  const framework = "x".repeat(FRAMEWORK_MAX_LENGTH);
  const incident = "x".repeat(INCIDENT_MAX_LENGTH);
  const input: EarlyAccessInput = {
    email,
    form: "design_partner",
    framework: ` ${framework} `,
    companyWebsite: " \n\t ",
    incident: ` ${incident} `,
  };

  await expect(
    saveEarlyAccess(input, "https://lists.invalid/early-access"),
  ).resolves.toStrictEqual({ stored: true });
  expect(bodies).toStrictEqual([
    { email, form: "design_partner", framework, incident },
  ]);
});

test.each<readonly [string, EarlyAccessInput]>([
  [
    "saveEarlyAccess rejects a filled waitlist honeypot without sending a request",
    {
      email: "name@company.com",
      form: "waitlist",
      framework: "",
      companyWebsite: "https://spam.invalid",
    },
  ],
  [
    "saveEarlyAccess rejects a filled design_partner honeypot without sending a request",
    {
      email: "name@company.com",
      form: "design_partner",
      framework: "Claude Code",
      companyWebsite: "https://spam.invalid",
      incident: "A table was dropped.",
    },
  ],
  [
    "saveEarlyAccess does not trim an invalid padded email into an accepted address",
    {
      email: " name@company.com",
      form: "waitlist",
      framework: "",
      companyWebsite: "",
    },
  ],
  [
    "rejects email one character over its limit without a POST",
    {
      email: `a@${"b".repeat(EMAIL_MAX_LENGTH - "a@.com".length + 1)}.com`,
      form: "waitlist",
      framework: "",
      companyWebsite: "",
    },
  ],
  [
    "rejects incident one character over its limit without a POST",
    {
      email: "name@company.com",
      form: "design_partner",
      framework: "Claude Code",
      companyWebsite: "",
      incident: "x".repeat(INCIDENT_MAX_LENGTH + 1),
    },
  ],
  [
    "rejects waitlist framework one character over its limit without a POST",
    {
      email: "name@company.com",
      form: "waitlist",
      framework: "x".repeat(FRAMEWORK_MAX_LENGTH + 1),
      companyWebsite: "",
    },
  ],
])("%s", async (_title, input) => {
  const onPost = vi.fn(() => HttpResponse.json({ ok: true }));
  server.use(http.post("https://lists.invalid/early-access", onPost));

  await expect(
    saveEarlyAccess(input, "https://lists.invalid/early-access"),
  ).resolves.toStrictEqual({ reason: "invalid", stored: false });
  expect(onPost).not.toHaveBeenCalled();
});

test("saveEarlyAccess reports sink rejection even when unused body cleanup fails", async () => {
  const cancelBody = vi
    .spyOn(ReadableStream.prototype, "cancel")
    .mockRejectedValue(new Error("The response body could not be released"));
  server.use(
    http.post(
      "https://lists.invalid/early-access",
      () =>
        new HttpResponse("unused response body", { status: HTTP_UNAVAILABLE }),
    ),
  );
  const input: EarlyAccessInput = {
    email: "name@company.com",
    form: "waitlist",
    framework: "Claude Code",
    companyWebsite: "",
  };

  await expect(
    saveEarlyAccess(input, "https://lists.invalid/early-access"),
  ).resolves.toStrictEqual({ reason: "server", stored: false });
  expect(cancelBody).toHaveBeenCalledOnce();
});

test("a stalled list sink aborts once and returns network", async () => {
  const requestStarted = Promise.withResolvers<null>();
  const responseReady = Promise.withResolvers<null>();
  const controller = new AbortController();
  const timeout = vi
    .spyOn(AbortSignal, "timeout")
    .mockReturnValue(controller.signal);
  const onPost = vi.fn(async () => {
    requestStarted.resolve(null);
    await responseReady.promise;
    return HttpResponse.json({ ok: true });
  });
  server.use(http.post("https://lists.invalid/early-access", onPost));
  const input: EarlyAccessInput = {
    email: "name@company.com",
    form: "waitlist",
    framework: "Claude Code",
    companyWebsite: "",
  };

  try {
    const result = saveEarlyAccess(input, "https://lists.invalid/early-access");

    await requestStarted.promise;
    controller.abort(new DOMException("The request timed out", "TimeoutError"));
    responseReady.resolve(null);

    await expect(result).resolves.toStrictEqual({
      reason: "network",
      stored: false,
    });
    expect(onPost).toHaveBeenCalledOnce();
    expect(STORE_TIMEOUT_MS).toBe(EXPECTED_STORE_TIMEOUT_MS);
    expect(timeout).toHaveBeenCalledExactlyOnceWith(STORE_TIMEOUT_MS);
  } finally {
    responseReady.resolve(null);
  }
});
