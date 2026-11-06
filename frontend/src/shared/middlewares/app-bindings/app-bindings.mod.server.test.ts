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

import { getLandingPageData } from "#/domains/landing/landing-page-data.mod.server";
import {
  appBindingsMiddleware,
  getAppBindings,
} from "#/shared/middlewares/app-bindings/app-bindings.mod";

const server = setupServer();

beforeAll(() => {
  server.listen({ onUnhandledFrame: "error" });
});

afterAll(() => {
  server.close();
});

beforeEach(() => {
  vi.stubEnv("BACKEND_URL", "https://backend.test/");
  vi.stubEnv("POSTHOG_PROJECT_TOKEN", "phc_test_public_token");
  vi.stubEnv("POSTHOG_DEBUG", "false");
  vi.stubEnv("VERCEL_ENV", "development");
  vi.stubEnv("CONTACT_URL", "mailto:owner@actalog.test");
  vi.stubEnv("EARLY_ACCESS_ENDPOINT", "https://lists.test/early-access");
  vi.stubEnv("SITE_URL", "https://actalog.com");
  vi.stubEnv("PRIVACY_CONTACT_EMAIL", "owner@actalog.test");
});

afterEach(() => {
  vi.unstubAllEnvs();
  server.resetHandlers();
});

test.each(["development", "preview", "production", "custom-environment"])(
  "landing data projects the token and authorized host for %s",
  async (siteEnvironment) => {
    vi.stubEnv("POSTHOG_DEBUG", "true");
    vi.stubEnv("VERCEL_ENV", siteEnvironment);
    const token = "phc_test_public_token";
    const handler = appBindingsMiddleware.options.server;
    expect.assert(handler != null);
    const loaded: Array<ReturnType<typeof getLandingPageData>["analytics"]> =
      [];
    const completed = new Error("The request started");

    await expect(
      handler({
        request: new Request("https://frontend.test/"),
        pathname: "/",
        // eslint-disable-next-line no-undefined -- TanStack requires undefined for a request middleware without context.
        context: undefined,
        handlerType: "router",
        next: vi.fn<() => Promise<never>>(() => {
          const { environment } = getAppBindings();
          expect.assert(environment.NODE_ENV !== "development");
          expect(environment.POSTHOG_PROJECT_TOKEN).toBe(token);
          loaded.push(getLandingPageData().analytics);
          throw completed;
        }),
      }),
    ).rejects.toBe(completed);

    expect(loaded).toStrictEqual([
      {
        apiKey: token,
        authorizedHost: "actalog.com",
        debug: true,
        siteEnvironment,
      },
    ]);
  },
);

test("requests fail before downstream code runs with an empty token", async () => {
  vi.stubEnv("POSTHOG_PROJECT_TOKEN", "");
  const handler = appBindingsMiddleware.options.server;
  expect.assert(handler != null);
  const next = vi.fn<() => Promise<never>>();

  await expect(
    handler({
      request: new Request("https://frontend.test/"),
      pathname: "/",
      // eslint-disable-next-line no-undefined -- TanStack requires undefined for a request middleware without context.
      context: undefined,
      handlerType: "router",
      next,
    }),
  ).rejects.toThrow("POSTHOG_PROJECT_TOKEN is required.");
  expect(next).not.toHaveBeenCalled();
});

test("development landing data has no analytics configuration", async () => {
  vi.stubEnv("NODE_ENV", "development");
  const handler = appBindingsMiddleware.options.server;
  expect.assert(handler != null);
  const loaded: Array<ReturnType<typeof getLandingPageData>["analytics"]> = [];
  const completed = new Error("The request started");

  await expect(
    handler({
      request: new Request("https://frontend.test/"),
      pathname: "/",
      // eslint-disable-next-line no-undefined -- TanStack requires undefined for a request middleware without context.
      context: undefined,
      handlerType: "router",
      next: vi.fn<() => Promise<never>>(() => {
        loaded.push(getLandingPageData().analytics);
        throw completed;
      }),
    }),
  ).rejects.toBe(completed);

  expect(loaded).toStrictEqual([null]);
});

test.each([
  {
    name: "both IDs",
    headers: {
      "X-POSTHOG-DISTINCT-ID": "visitor-a",
      "X-POSTHOG-SESSION-ID": "session-a",
    },
    distinctId: "visitor-a",
    sessionId: "session-a",
  },
  {
    name: "only the distinct ID",
    headers: { "X-POSTHOG-DISTINCT-ID": "visitor-a" },
    distinctId: "visitor-a",
    sessionId: null,
  },
  {
    name: "only the session ID",
    headers: { "X-POSTHOG-SESSION-ID": "session-a" },
    distinctId: null,
    sessionId: "session-a",
  },
])(
  "telemetry calls forward $name without other incoming headers",
  async ({ headers, distinctId, sessionId }) => {
    const request = new Request("https://frontend.test/api/trpc", {
      headers: {
        ...headers,
        Authorization: "Bearer private",
        Cookie: "private=value",
      },
    });
    const handlerResponse = vi.fn<HttpResponseResolver>(
      () => new HttpResponse(null),
    );
    server.use(http.get("https://backend.test/api/events", handlerResponse));
    const handler = appBindingsMiddleware.options.server;
    expect.assert(handler != null);
    const completed = new Error("The outbound request is complete");

    await expect(
      handler({
        request,
        pathname: "/api/trpc",
        // eslint-disable-next-line no-undefined -- TanStack requires undefined for a request middleware without context.
        context: undefined,
        handlerType: "router",
        next: async (): Promise<never> => {
          const { telemetryHttpClient } = getAppBindings();
          await telemetryHttpClient.get("/api/events");
          // Stop after the outbound request instead of creating a router context.
          throw completed;
        },
      }),
    ).rejects.toBe(completed);

    const [[handlerInfo] = []] = handlerResponse.mock.calls;
    expect.assert(handlerInfo?.request instanceof Request);
    expect(handlerInfo.request.headers.get("X-POSTHOG-DISTINCT-ID")).toBe(
      distinctId,
    );
    expect(handlerInfo.request.headers.get("X-POSTHOG-SESSION-ID")).toBe(
      sessionId,
    );
    expect(handlerInfo.request.headers.has("Authorization")).toBe(false);
    expect(handlerInfo.request.headers.has("Cookie")).toBe(false);
  },
);

test("health calls never forward incoming PostHog IDs", async () => {
  const request = new Request("https://frontend.test/api/trpc", {
    headers: {
      "X-POSTHOG-DISTINCT-ID": "visitor-a",
      "X-POSTHOG-SESSION-ID": "session-a",
    },
  });
  const handlerResponse = vi.fn<HttpResponseResolver>(
    () => new HttpResponse(null),
  );
  server.use(http.get("https://backend.test/api/health", handlerResponse));
  const handler = appBindingsMiddleware.options.server;
  expect.assert(handler != null);
  const completed = new Error("The outbound request is complete");

  await expect(
    handler({
      request,
      pathname: "/api/trpc",
      // eslint-disable-next-line no-undefined -- TanStack requires undefined for a request middleware without context.
      context: undefined,
      handlerType: "router",
      next: async (): Promise<never> => {
        const { httpClient } = getAppBindings();
        await httpClient.get("/api/health");
        // Stop after the outbound request instead of creating a router context.
        throw completed;
      },
    }),
  ).rejects.toBe(completed);

  const [[handlerInfo] = []] = handlerResponse.mock.calls;
  expect.assert(handlerInfo?.request instanceof Request);
  expect(handlerInfo.request.headers.has("X-POSTHOG-DISTINCT-ID")).toBe(false);
  expect(handlerInfo.request.headers.has("X-POSTHOG-SESSION-ID")).toBe(false);
});
