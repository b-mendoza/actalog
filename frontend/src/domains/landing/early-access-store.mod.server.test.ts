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

import type { EarlyAccessRecord } from "#/domains/landing/early-access-store.mod.server";
import { storeEarlyAccessRecord } from "#/domains/landing/early-access-store.mod.server";
import { appBindingsMiddleware } from "#/shared/middlewares/app-bindings/app-bindings.mod";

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
  const record: EarlyAccessRecord = {
    email: "name@company.com",
    form: "waitlist",
    framework: "Claude Code",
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
        const result = await storeEarlyAccessRecord(record);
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
  const record: EarlyAccessRecord = {
    email: "name@company.com",
    form: "waitlist",
    framework: "Claude Code",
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
        const result = await storeEarlyAccessRecord(record);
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
  const record: EarlyAccessRecord = {
    email: "name@company.com",
    form: "waitlist",
    framework: "Claude Code",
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
        const result = await storeEarlyAccessRecord(record);
        reason = result.stored ? null : result.reason;
        throw completed;
      }),
    }),
  ).rejects.toBe(completed);

  expect(reason).toBe("network");
});

test("a configured list endpoint stores the accepted row", async () => {
  vi.stubEnv("EARLY_ACCESS_ENDPOINT", "https://lists.test/early-access");
  const bodies: unknown[] = [];
  const handlerResponse = vi.fn<HttpResponseResolver>(async ({ request }) => {
    bodies.push(await request.json());
    return HttpResponse.json({ ok: true });
  });
  server.use(http.post("https://lists.test/early-access", handlerResponse));
  const record: EarlyAccessRecord = {
    email: "name@company.com",
    form: "waitlist",
    framework: "Claude Code",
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
        const result = await storeEarlyAccessRecord(record);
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
