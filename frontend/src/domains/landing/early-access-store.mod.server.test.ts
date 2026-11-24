import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";

import type { EarlyAccessInput } from "#/domains/landing/early-access-form.mod";
import {
  EMAIL_MAX_LENGTH,
  FRAMEWORK_MAX_LENGTH,
  INCIDENT_MAX_LENGTH,
} from "#/domains/landing/early-access-form.mod";
import { saveEarlyAccess } from "#/domains/landing/early-access-store.mod.server";

const SUBMISSION_COUNT = 2;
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

test.each(["waitlist", "design_partner"] as const)(
  "saveEarlyAccess rejects a filled %s honeypot without sending a request",
  async (form) => {
    const bodies: unknown[] = [];
    server.use(
      http.post("https://lists.invalid/early-access", async ({ request }) => {
        bodies.push(await request.json());
        return HttpResponse.json({ ok: true });
      }),
    );
    const input: EarlyAccessInput =
      form === "waitlist"
        ? {
            email: "name@company.com",
            form,
            framework: "",
            companyWebsite: "https://spam.invalid",
          }
        : {
            email: "name@company.com",
            form,
            framework: "Claude Code",
            companyWebsite: "https://spam.invalid",
            incident: "A table was dropped.",
          };

    await expect(
      saveEarlyAccess(input, "https://lists.invalid/early-access"),
    ).resolves.toStrictEqual({ reason: "invalid", stored: false });
    expect(bodies).toStrictEqual([]);
  },
);

test("saveEarlyAccess does not trim an invalid padded email into an accepted address", async () => {
  const bodies: unknown[] = [];
  server.use(
    http.post("https://lists.invalid/early-access", async ({ request }) => {
      bodies.push(await request.json());
      return HttpResponse.json({ ok: true });
    }),
  );
  const input: EarlyAccessInput = {
    email: " name@company.com",
    form: "waitlist",
    framework: "",
    companyWebsite: "",
  };

  await expect(
    saveEarlyAccess(input, "https://lists.invalid/early-access"),
  ).resolves.toStrictEqual({ reason: "invalid", stored: false });
  expect(bodies).toStrictEqual([]);
});

test("saveEarlyAccess reports sink rejection even when unused body cleanup fails", async () => {
  vi.spyOn(ReadableStream.prototype, "cancel").mockRejectedValue(
    new Error("The response body could not be released"),
  );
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
});

test("a caller cannot change the next invalid result", async () => {
  const endpoint = "https://lists.invalid/early-access";
  const respond = vi.fn(() => new HttpResponse());
  server.use(http.post(endpoint, respond));
  const input: EarlyAccessInput = {
    email: "not-an-email",
    form: "waitlist",
    companyWebsite: "",
    framework: "",
  };
  const first = await saveEarlyAccess(input, endpoint);
  expect(first).toStrictEqual({ reason: "invalid", stored: false });
  expect.assert(!first.stored);
  first.reason = "server";
  await expect(saveEarlyAccess(input, endpoint)).resolves.toStrictEqual({
    reason: "invalid",
    stored: false,
  });
  expect(respond).not.toHaveBeenCalled();
});

test("a caller cannot change the next network result", async () => {
  const endpoint = "https://lists.invalid/early-access";
  const respond = vi.fn(() => HttpResponse.error());
  server.use(http.post(endpoint, respond));
  const input: EarlyAccessInput = {
    email: "reader@example.com",
    form: "waitlist",
    companyWebsite: "",
    framework: "",
  };
  const first = await saveEarlyAccess(input, endpoint);
  expect(first).toStrictEqual({ reason: "network", stored: false });
  expect.assert(!first.stored);
  first.reason = "server";
  await expect(saveEarlyAccess(input, endpoint)).resolves.toStrictEqual({
    reason: "network",
    stored: false,
  });
  expect(respond).toHaveBeenCalledTimes(SUBMISSION_COUNT);
});

test("a caller cannot change the next stored result", async () => {
  const endpoint = "https://lists.invalid/early-access";
  const respond = vi.fn(() => new HttpResponse());
  server.use(http.post(endpoint, respond));
  const input: EarlyAccessInput = {
    email: "reader@example.com",
    form: "waitlist",
    companyWebsite: "",
    framework: "",
  };
  const first = await saveEarlyAccess(input, endpoint);
  expect(first).toStrictEqual({ stored: true });
  first.stored = false;
  await expect(saveEarlyAccess(input, endpoint)).resolves.toStrictEqual({
    stored: true,
  });
  expect(respond).toHaveBeenCalledTimes(SUBMISSION_COUNT);
});

test("a caller cannot change the next server result", async () => {
  const endpoint = "https://lists.invalid/early-access";
  const respond = vi.fn(
    () => new HttpResponse(null, { status: HTTP_UNAVAILABLE }),
  );
  server.use(http.post(endpoint, respond));
  const input: EarlyAccessInput = {
    email: "reader@example.com",
    form: "waitlist",
    companyWebsite: "",
    framework: "",
  };
  const first = await saveEarlyAccess(input, endpoint);
  expect(first).toStrictEqual({ reason: "server", stored: false });
  expect.assert(!first.stored);
  first.reason = "invalid";
  await expect(saveEarlyAccess(input, endpoint)).resolves.toStrictEqual({
    reason: "server",
    stored: false,
  });
  expect(respond).toHaveBeenCalledTimes(SUBMISSION_COUNT);
});
