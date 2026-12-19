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
import type { MessageResponse } from "#/domains/products/products-router.mod.server";
import { productsRouter } from "#/domains/products/products-router.mod.server";
import {
  getPostHogBrowserConfig,
  POSTHOG_UI_HOST,
} from "#/shared/config/posthog/posthog-browser-config.mod.server";
import {
  createCallerFactory,
  createTRPCRequestContext,
} from "#/shared/libs/trpc/utils/initializer/initializer.mod.server";
import { appBindingsMiddleware } from "#/shared/middlewares/app-bindings/app-bindings.mod";

const createProductsCaller = createCallerFactory(productsRouter);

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
  vi.stubEnv("CONTACT_URL", "mailto:owner@actalog.test");
  vi.stubEnv("EARLY_ACCESS_ENDPOINT", "https://lists.test/early-access");
  vi.stubEnv("SITE_URL", "https://actalog.com");
  vi.stubEnv("PRIVACY_CONTACT_EMAIL", "owner@actalog.test");
  vi.stubEnv("LANDING_HERO_EXPERIMENT_ARMED", undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
  server.resetHandlers();
});

test("request bindings separate public landing data from browser analytics", async () => {
  vi.stubEnv("NODE_ENV", "test");
  const handler = appBindingsMiddleware.options.server;
  expect.assert(handler != null);
  const landingData: Array<ReturnType<typeof getLandingPageData>> = [];
  const analyticsConfig: Array<ReturnType<typeof getPostHogBrowserConfig>> = [];
  const completed = new Error("The request started");

  await expect(
    handler({
      request: new Request("https://frontend.test/"),
      pathname: "/",
      context: undefined,
      handlerType: "router",
      next: vi.fn<() => Promise<never>>(() => {
        landingData.push(getLandingPageData());
        analyticsConfig.push(getPostHogBrowserConfig());
        throw completed;
      }),
    }),
  ).rejects.toBe(completed);

  expect(landingData).toStrictEqual([
    {
      contactUrl: "mailto:owner@actalog.test",
      heroExperimentArmed: false,
      privacyContactEmail: "owner@actalog.test",
      siteUrl: "https://actalog.com",
    },
  ]);
  const anyString: unknown = expect.any(String);
  expect(analyticsConfig).toStrictEqual([
    {
      apiKey: "phc_test_public_token",
      options: {
        defaults: anyString,
        api_host: "/relay",
        ui_host: POSTHOG_UI_HOST,
        capture_exceptions: true,
        capture_performance: { web_vitals: true },
        disable_session_recording: true,
        person_profiles: "identified_only",
      },
    },
  ]);
});

test("landing data exposes heroExperimentArmed as true when armed in deployed environments", async () => {
  vi.stubEnv("LANDING_HERO_EXPERIMENT_ARMED", "true");
  const handler = appBindingsMiddleware.options.server;
  expect.assert(handler != null);
  const loaded: Array<ReturnType<typeof getLandingPageData>> = [];
  const completed = new Error("The request started");

  await expect(
    handler({
      request: new Request("https://frontend.test/"),
      pathname: "/",
      context: undefined,
      handlerType: "router",
      next: vi.fn<() => Promise<never>>(() => {
        loaded.push(getLandingPageData());
        throw completed;
      }),
    }),
  ).rejects.toBe(completed);

  expect(loaded).toStrictEqual([
    {
      contactUrl: "mailto:owner@actalog.test",
      heroExperimentArmed: true,
      privacyContactEmail: "owner@actalog.test",
      siteUrl: "https://actalog.com",
    },
  ]);
});

test("landing data keeps heroExperimentArmed false in development", async () => {
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("LANDING_HERO_EXPERIMENT_ARMED", "true");
  const handler = appBindingsMiddleware.options.server;
  expect.assert(handler != null);
  const loaded: Array<ReturnType<typeof getLandingPageData>> = [];
  const completed = new Error("The request started");

  await expect(
    handler({
      request: new Request("https://frontend.test/"),
      pathname: "/",
      context: undefined,
      handlerType: "router",
      next: vi.fn<() => Promise<never>>(() => {
        loaded.push(getLandingPageData());
        throw completed;
      }),
    }),
  ).rejects.toBe(completed);

  expect(loaded).toStrictEqual([
    {
      contactUrl: "mailto:owner@actalog.test",
      heroExperimentArmed: false,
      privacyContactEmail: "owner@actalog.test",
      siteUrl: "https://actalog.com",
    },
  ]);
});

test("requests fail before downstream code runs with an empty token", async () => {
  vi.stubEnv("POSTHOG_PROJECT_TOKEN", "");
  const handler = appBindingsMiddleware.options.server;
  expect.assert(handler != null);
  const next = vi.fn<() => Promise<never>>();

  await expect(
    handler({
      request: new Request("https://frontend.test/"),
      pathname: "/",
      context: undefined,
      handlerType: "router",
      next,
    }),
  ).rejects.toThrow("POSTHOG_PROJECT_TOKEN is required.");
  expect(next).not.toHaveBeenCalled();
});

test("development has no browser analytics configuration", async () => {
  vi.stubEnv("NODE_ENV", "development");
  const handler = appBindingsMiddleware.options.server;
  expect.assert(handler != null);
  const loaded: Array<ReturnType<typeof getPostHogBrowserConfig>> = [];
  const completed = new Error("The request started");

  await expect(
    handler({
      request: new Request("https://frontend.test/"),
      pathname: "/",
      context: undefined,
      handlerType: "router",
      next: vi.fn<() => Promise<never>>(() => {
        loaded.push(getPostHogBrowserConfig());
        throw completed;
      }),
    }),
  ).rejects.toBe(completed);

  expect(loaded).toStrictEqual([null]);
});

test("a reachable health response succeeds without forwarding incoming PostHog IDs", async () => {
  const request = new Request("https://frontend.test/api/trpc", {
    headers: {
      "X-POSTHOG-DISTINCT-ID": "visitor-a",
      "X-POSTHOG-SESSION-ID": "session-a",
    },
  });
  const response: MessageResponse = { status: "reachable" };
  const handlerResponse = vi.fn<HttpResponseResolver>(() =>
    HttpResponse.json(response),
  );
  server.use(http.get("https://backend.test/api/health", handlerResponse));
  const handler = appBindingsMiddleware.options.server;
  expect.assert(handler != null);
  const completed = new Error("The outbound request is complete");

  await expect(
    handler({
      request,
      pathname: "/api/trpc",
      context: undefined,
      handlerType: "router",
      next: async (): Promise<never> => {
        const health = await createProductsCaller(
          createTRPCRequestContext(request),
          {
            signal: request.signal,
          },
        ).getMessage();
        expect(health).toStrictEqual({ status: "reachable" });
        throw completed;
      },
    }),
  ).rejects.toBe(completed);

  expect(handlerResponse).toHaveBeenCalledTimes(1);
  const [[handlerInfo] = []] = handlerResponse.mock.calls;
  expect.assert(handlerInfo?.request instanceof Request);
  expect(handlerInfo.request.headers.has("X-POSTHOG-DISTINCT-ID")).toBe(false);
  expect(handlerInfo.request.headers.has("X-POSTHOG-SESSION-ID")).toBe(false);
});
