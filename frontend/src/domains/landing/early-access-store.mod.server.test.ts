import type { HttpResponseResolver } from "msw";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";

import {
  EMAIL_MAX_LENGTH,
  FRAMEWORK_MAX_LENGTH,
  INCIDENT_MAX_LENGTH,
} from "#/domains/landing/early-access-form.mod";
import type { EarlyAccessInput } from "#/domains/landing/early-access-store.mod.server";
import { saveEarlyAccess } from "#/domains/landing/early-access-store.mod.server";

const HTTP_OK = 200;
const HTTP_UNAVAILABLE = 503;
const ONE_EXTRA_CHARACTER = 1;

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

test("a rejected list sink does not store a row", async () => {
  server.use(
    http.post("https://lists.test/early-access", () =>
      HttpResponse.json({ ok: false }, { status: 500 }),
    ),
  );
  const input: EarlyAccessInput = {
    email: "name@company.com",
    form: "waitlist",
    framework: "Claude Code",
    companyWebsite: "",
  };

  await expect(
    saveEarlyAccess(input, "https://lists.test/early-access"),
  ).resolves.toStrictEqual({ reason: "server", stored: false });
});

test("a network failure from the list sink is a network reason", async () => {
  server.use(
    http.post("https://lists.test/early-access", () => HttpResponse.error()),
  );
  const input: EarlyAccessInput = {
    email: "name@company.com",
    form: "waitlist",
    framework: "Claude Code",
    companyWebsite: "",
  };

  await expect(
    saveEarlyAccess(input, "https://lists.test/early-access"),
  ).resolves.toStrictEqual({ reason: "network", stored: false });
});

test("a waitlist wire payload ignores an extra incident and omits the honeypot", async () => {
  const bodies: unknown[] = [];
  const handlerResponse = vi.fn<HttpResponseResolver>(async ({ request }) => {
    bodies.push(await request.json());
    return HttpResponse.json({ ok: true });
  });
  server.use(http.post("https://lists.test/early-access", handlerResponse));
  const input: EarlyAccessInput = {
    email: "name@company.com",
    form: "waitlist",
    framework: "Claude Code",
    companyWebsite: "",
  };
  const record: Omit<EarlyAccessInput, "companyWebsite"> & {
    incident: string;
  } = {
    email: "name@company.com",
    form: "waitlist",
    framework: "Claude Code",
    incident: "",
  };

  await expect(
    saveEarlyAccess(
      {
        ...input,
        incident: "An incident must not be stored for the waitlist.",
      },
      "https://lists.test/early-access",
    ),
  ).resolves.toStrictEqual({ stored: true });
  expect(handlerResponse).toHaveBeenCalledOnce();
  expect(bodies).toStrictEqual([record]);
});

test.each([
  { framework: "", incident: "A table was dropped." },
  {
    framework: " ".repeat(ONE_EXTRA_CHARACTER),
    incident: "A table was dropped.",
  },
  { framework: "Claude Code", incident: "" },
  { framework: "Claude Code", incident: " \n\t " },
])(
  "design partners require trimmed fields: %j",
  async ({ framework, incident }) => {
    server.use(
      http.post(
        "https://lists.test/early-access",
        () => new HttpResponse(null, { status: 204 }),
      ),
    );
    const input: EarlyAccessInput = {
      email: "name@company.com",
      form: "design_partner",
      framework,
      companyWebsite: "",
      incident,
    };

    await expect(
      saveEarlyAccess(input, "https://lists.test/early-access"),
    ).resolves.toStrictEqual({ reason: "invalid", stored: false });
  },
);

test.each([
  {
    field: "email",
    value: `a@${"b".repeat(EMAIL_MAX_LENGTH - "a@.com".length + ONE_EXTRA_CHARACTER)}.com`,
  },
  {
    field: "framework",
    value: "x".repeat(FRAMEWORK_MAX_LENGTH + ONE_EXTRA_CHARACTER),
  },
  {
    field: "incident",
    value: "x".repeat(INCIDENT_MAX_LENGTH + ONE_EXTRA_CHARACTER),
  },
])("the store rejects $field above its limit", async ({ field, value }) => {
  const input: EarlyAccessInput = {
    email: "name@company.com",
    form: "design_partner",
    framework: "Claude Code",
    companyWebsite: "",
    incident: "A table was dropped.",
    [field]: value,
  };

  await expect(
    saveEarlyAccess(input, "https://lists.test/early-access"),
  ).resolves.toStrictEqual({ reason: "invalid", stored: false });
});

test.each([
  { form: "waitlist", email: "name@company.com", framework: "", incident: "" },
  {
    form: "design_partner",
    email: `a@${"b".repeat(EMAIL_MAX_LENGTH - "a@.com".length)}.com`,
    framework: "x".repeat(FRAMEWORK_MAX_LENGTH),
    incident: "x".repeat(INCIDENT_MAX_LENGTH),
  },
] as const)(
  "the store accepts $form boundary values",
  async ({ form, email, framework, incident }) => {
    const bodies: unknown[] = [];
    server.use(
      http.post("https://lists.test/early-access", async ({ request }) => {
        bodies.push(await request.json());
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const input: EarlyAccessInput =
      form === "design_partner"
        ? {
            email,
            form,
            framework: ` ${framework} `,
            companyWebsite: " \n\t ",
            incident: ` ${incident} `,
          }
        : {
            email,
            form,
            framework: ` ${framework} `,
            companyWebsite: " \n\t ",
          };
    const record: Omit<EarlyAccessInput, "companyWebsite"> & {
      incident: string;
    } = {
      email,
      form,
      framework,
      incident,
    };

    await expect(
      saveEarlyAccess(input, "https://lists.test/early-access"),
    ).resolves.toStrictEqual({ stored: true });
    expect(bodies).toStrictEqual([record]);
  },
);

test.each([
  {
    email: "name@company.com",
    companyWebsite: "https://spam.test",
    name: "a filled honeypot is rejected",
  },
  {
    email: "not-an-email",
    companyWebsite: "",
    name: "an invalid email is rejected",
  },
  {
    email: " name@company.com",
    companyWebsite: "",
    name: "leading email padding is rejected",
  },
  {
    email: "name@company.com ",
    companyWebsite: "",
    name: "trailing email padding is rejected",
  },
  {
    email: "name@@company.com",
    companyWebsite: "",
    name: "two email at signs are rejected",
  },
  {
    email: "first..last@company.com",
    companyWebsite: "",
    name: "consecutive email dots are rejected",
  },
])("$name", async ({ email, companyWebsite }) => {
  const input: EarlyAccessInput = {
    email,
    form: "waitlist",
    framework: "",
    companyWebsite,
  };

  await expect(
    saveEarlyAccess(input, "https://lists.test/early-access"),
  ).resolves.toStrictEqual({ reason: "invalid", stored: false });
});

test.each([
  { status: HTTP_OK, expected: { stored: true } },
  {
    status: HTTP_UNAVAILABLE,
    expected: { reason: "server", stored: false },
  },
] as const)(
  "a failed body cancellation preserves the store outcome for status $status",
  async ({ status, expected }) => {
    const cancel = vi
      .spyOn(ReadableStream.prototype, "cancel")
      .mockRejectedValue(new Error("The response body could not be released"));
    server.use(
      http.post(
        "https://lists.invalid/early-access",
        () => new HttpResponse("unused response body", { status }),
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
    ).resolves.toStrictEqual(expected);
    expect(cancel).toHaveBeenCalledOnce();
  },
);

test.each([HTTP_OK, HTTP_UNAVAILABLE])(
  "the store cancels an unused response body with status %i",
  async (status) => {
    const cancel = vi.spyOn(ReadableStream.prototype, "cancel");
    server.use(
      http.post(
        "https://lists.invalid/early-access",
        () => new HttpResponse("unused response body", { status }),
      ),
    );
    const input: EarlyAccessInput = {
      email: "name@company.com",
      form: "waitlist",
      framework: "Claude Code",
      companyWebsite: "",
    };
    await saveEarlyAccess(input, "https://lists.invalid/early-access");
    expect(cancel).toHaveBeenCalledOnce();
  },
);
