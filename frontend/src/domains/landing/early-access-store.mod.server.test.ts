import type { HttpResponseResolver } from "msw";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  test,
  vi,
} from "vitest";

import type { EarlyAccessResult } from "#/domains/landing/early-access.mod";
import {
  EMAIL_MAX_LENGTH,
  FRAMEWORK_MAX_LENGTH,
  INCIDENT_MAX_LENGTH,
} from "#/domains/landing/early-access-form.mod";
import type { EarlyAccessInput } from "#/domains/landing/early-access-store.mod.server";
import { saveEarlyAccess } from "#/domains/landing/early-access-store.mod.server";
import { appBindingsMiddleware } from "#/shared/middlewares/app-bindings/app-bindings.mod";

const ONE_EXTRA_CHARACTER = 1;

const server = setupServer();

beforeAll(() => {
  server.listen({ onUnhandledFrame: "error" });
});

afterAll(() => {
  server.close();
});

beforeEach(() => {
  vi.stubEnv("BACKEND_URL", "https://backend.test/");
  vi.stubEnv("POSTHOG_PROJECT_TOKEN", "");
  vi.stubEnv("POSTHOG_DEBUG", "false");
});

afterEach(() => {
  vi.unstubAllEnvs();
  server.resetHandlers();
});

test("an empty list endpoint does not store a row", async () => {
  const input: EarlyAccessInput = {
    email: "name@company.com",
    form: "waitlist",
    framework: "Claude Code",
    honeypot: "",
    incident: "",
  };
  const handler = appBindingsMiddleware.options.server;
  expect.assert(handler != null);
  const completed = new Error("The request started");
  let wasStored = true;

  await expect(
    handler({
      request: new Request("https://frontend.test/"),
      pathname: "/",
      // eslint-disable-next-line no-undefined -- TanStack requires undefined for a request middleware without context.
      context: undefined,
      handlerType: "router",
      next: vi.fn<() => Promise<never>>(async () => {
        const result = await saveEarlyAccess(input);
        wasStored = result.stored;
        throw completed;
      }),
    }),
  ).rejects.toBe(completed);

  expect(wasStored).toBe(false);
});

test("a rejected list sink does not store a row", async () => {
  vi.stubEnv("EARLY_ACCESS_ENDPOINT", "https://lists.test/early-access");
  server.use(
    http.post("https://lists.test/early-access", () =>
      HttpResponse.json({ ok: false }, { status: 500 }),
    ),
  );
  const input: EarlyAccessInput = {
    email: "name@company.com",
    form: "waitlist",
    framework: "Claude Code",
    honeypot: "",
    incident: "",
  };
  const handler = appBindingsMiddleware.options.server;
  expect.assert(handler != null);
  const completed = new Error("The request started");
  let reason: string | null = null;

  await expect(
    handler({
      request: new Request("https://frontend.test/"),
      pathname: "/",
      // eslint-disable-next-line no-undefined -- TanStack requires undefined for a request middleware without context.
      context: undefined,
      handlerType: "router",
      next: vi.fn<() => Promise<never>>(async () => {
        const result = await saveEarlyAccess(input);
        reason = result.stored ? null : result.reason;
        throw completed;
      }),
    }),
  ).rejects.toBe(completed);

  expect(reason).toBe("server");
});

test("a network failure from the list sink is a network reason", async () => {
  vi.stubEnv("EARLY_ACCESS_ENDPOINT", "https://lists.test/early-access");
  server.use(
    http.post("https://lists.test/early-access", () => HttpResponse.error()),
  );
  const input: EarlyAccessInput = {
    email: "name@company.com",
    form: "waitlist",
    framework: "Claude Code",
    honeypot: "",
    incident: "",
  };
  const handler = appBindingsMiddleware.options.server;
  expect.assert(handler != null);
  const completed = new Error("The request started");
  let reason: string | null = null;

  await expect(
    handler({
      request: new Request("https://frontend.test/"),
      pathname: "/",
      // eslint-disable-next-line no-undefined -- TanStack requires undefined for a request middleware without context.
      context: undefined,
      handlerType: "router",
      next: vi.fn<() => Promise<never>>(async () => {
        const result = await saveEarlyAccess(input);
        reason = result.stored ? null : result.reason;
        throw completed;
      }),
    }),
  ).rejects.toBe(completed);

  expect(reason).toBe("network");
});

test("a configured list endpoint stores a valid row without the honeypot", async () => {
  vi.stubEnv("EARLY_ACCESS_ENDPOINT", "https://lists.test/early-access");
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
    honeypot: "",
    incident: "",
  };
  const handler = appBindingsMiddleware.options.server;
  expect.assert(handler != null);
  const completed = new Error("The request started");
  let wasStored = false;

  await expect(
    handler({
      request: new Request("https://frontend.test/"),
      pathname: "/",
      // eslint-disable-next-line no-undefined -- TanStack requires undefined for a request middleware without context.
      context: undefined,
      handlerType: "router",
      next: vi.fn<() => Promise<never>>(async () => {
        const result = await saveEarlyAccess(input);
        wasStored = result.stored;
        throw completed;
      }),
    }),
  ).rejects.toBe(completed);

  expect(wasStored).toBe(true);
  expect(handlerResponse).toHaveBeenCalledOnce();
  expect(bodies).toStrictEqual([
    {
      email: "name@company.com",
      form: "waitlist",
      framework: "Claude Code",
      incident: "",
    },
  ]);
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
    vi.stubEnv("EARLY_ACCESS_ENDPOINT", "https://lists.test/early-access");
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
      honeypot: "",
      incident,
    };
    const handler = appBindingsMiddleware.options.server;
    expect.assert(handler != null);
    const completed = new Error("The request started");
    let result: EarlyAccessResult | null = null;
    await expect(
      handler({
        request: new Request("https://frontend.test/"),
        pathname: "/",
        // eslint-disable-next-line no-undefined -- TanStack requires undefined for a request middleware without context.
        context: undefined,
        handlerType: "router",
        next: async () => {
          result = await saveEarlyAccess(input);
          throw completed;
        },
      }),
    ).rejects.toBe(completed);

    expect(result).toStrictEqual({ reason: "invalid", stored: false });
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
    honeypot: "",
    incident: "A table was dropped.",
    [field]: value,
  };

  await expect(saveEarlyAccess(input)).resolves.toStrictEqual({
    reason: "invalid",
    stored: false,
  });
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
    vi.stubEnv("EARLY_ACCESS_ENDPOINT", "https://lists.test/early-access");
    const bodies: unknown[] = [];
    server.use(
      http.post("https://lists.test/early-access", async ({ request }) => {
        bodies.push(await request.json());
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const input: EarlyAccessInput = {
      email,
      form,
      framework,
      honeypot: "",
      incident,
    };
    const handler = appBindingsMiddleware.options.server;
    expect.assert(handler != null);
    const completed = new Error("The request started");
    await expect(
      handler({
        request: new Request("https://frontend.test/"),
        pathname: "/",
        // eslint-disable-next-line no-undefined -- TanStack requires undefined for a request middleware without context.
        context: undefined,
        handlerType: "router",
        next: async () => {
          await expect(saveEarlyAccess(input)).resolves.toStrictEqual({
            stored: true,
          });
          throw completed;
        },
      }),
    ).rejects.toBe(completed);
    expect(bodies).toStrictEqual([{ email, form, framework, incident }]);
  },
);

test.each([
  {
    email: "name@company.com",
    honeypot: "https://spam.test",
    name: "a filled honeypot is rejected",
  },
  { email: "not-an-email", honeypot: "", name: "an invalid email is rejected" },
])("$name", async ({ email, honeypot }) => {
  const input: EarlyAccessInput = {
    email,
    form: "waitlist",
    framework: "",
    honeypot,
    incident: "",
  };

  await expect(saveEarlyAccess(input)).resolves.toStrictEqual({
    reason: "invalid",
    stored: false,
  });
});
