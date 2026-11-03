import { afterEach, expect, test, vi } from "vitest";

import { getPostHogBrowserConfig } from "#/shared/config/posthog/posthog-browser-config.mod.server";
import { appBindingsMiddleware } from "#/shared/middlewares/app-bindings/app-bindings.mod";

afterEach(() => {
  vi.unstubAllEnvs();
});

test("a development token does not capture and still ships cookieless options", async () => {
  vi.stubEnv("BACKEND_URL", "https://backend.test/");
  vi.stubEnv("POSTHOG_PROJECT_TOKEN", "phc_test_public_token");
  vi.stubEnv("POSTHOG_HOST", "https://eu.i.posthog.com");
  vi.stubEnv("POSTHOG_DEBUG", "true");
  const handler = appBindingsMiddleware.options.server;
  expect.assert(handler != null);
  const loaded: Array<ReturnType<typeof getPostHogBrowserConfig>> = [];
  const completed = new Error("The configuration is loaded");

  await expect(
    handler({
      request: new Request("https://frontend.test/"),
      pathname: "/",
      // eslint-disable-next-line no-undefined -- TanStack requires undefined for a request middleware without context.
      context: undefined,
      handlerType: "router",
      next: vi.fn<() => Promise<never>>(() => {
        loaded.push(getPostHogBrowserConfig());
        // Stop after the read instead of creating a router context.
        throw completed;
      }),
    }),
  ).rejects.toBe(completed);

  expect(loaded).toStrictEqual([
    {
      apiKey: "",
      authorizedHost: "",
      debug: true,
      heroVariant: "control",
      options: {
        api_host: "/relay",
        autocapture: false,
        capture_exceptions: false,
        capture_pageleave: false,
        capture_pageview: false,
        capture_performance: {
          web_vitals: true,
          web_vitals_attribution: false,
        },
        cookieless_mode: "always",
        custom_personal_data_properties: ["email"],
        debug: true,
        defaults: "2026-08-30",
        disable_external_dependency_loading: true,
        disable_session_recording: true,
        mask_personal_data_properties: true,
        opt_out_useragent_filter: true,
        person_profiles: "never",
        ui_host: "https://eu.i.posthog.com/",
      },
      siteEnvironment: "development",
    },
  ]);
});

test("production with a token captures and preview does not", async () => {
  vi.stubEnv("BACKEND_URL", "https://backend.test/");
  vi.stubEnv("POSTHOG_PROJECT_TOKEN", "phc_test_public_token");
  vi.stubEnv("VERCEL_ENV", "production");
  vi.stubEnv("SITE_URL", "https://actalog.com");
  const handler = appBindingsMiddleware.options.server;
  expect.assert(handler != null);
  const loaded: Array<ReturnType<typeof getPostHogBrowserConfig>> = [];
  const completed = new Error("The configuration is loaded");

  await expect(
    handler({
      request: new Request("https://frontend.test/"),
      pathname: "/",
      // eslint-disable-next-line no-undefined -- TanStack requires undefined for a request middleware without context.
      context: undefined,
      handlerType: "router",
      next: vi.fn<() => Promise<never>>(() => {
        loaded.push(getPostHogBrowserConfig());
        throw completed;
      }),
    }),
  ).rejects.toBe(completed);

  const [productionConfig] = loaded;
  expect(productionConfig).toMatchObject({
    apiKey: "phc_test_public_token",
    authorizedHost: "actalog.com",
    siteEnvironment: "production",
  });
});

test("an empty project token still returns a no-op browser configuration", async () => {
  vi.stubEnv("BACKEND_URL", "https://backend.test/");
  vi.stubEnv("POSTHOG_PROJECT_TOKEN", "");
  vi.stubEnv("POSTHOG_HOST", "https://us.i.posthog.com");
  vi.stubEnv("POSTHOG_DEBUG", "false");
  const handler = appBindingsMiddleware.options.server;
  expect.assert(handler != null);
  const loaded: Array<ReturnType<typeof getPostHogBrowserConfig>> = [];
  const completed = new Error("The configuration is loaded");

  await expect(
    handler({
      request: new Request("https://frontend.test/"),
      pathname: "/",
      // eslint-disable-next-line no-undefined -- TanStack requires undefined for a request middleware without context.
      context: undefined,
      handlerType: "router",
      next: vi.fn<() => Promise<never>>(() => {
        loaded.push(getPostHogBrowserConfig());
        throw completed;
      }),
    }),
  ).rejects.toBe(completed);

  const [config] = loaded;
  expect(config).toMatchObject({
    apiKey: "",
    options: {
      cookieless_mode: "always",
      person_profiles: "never",
    },
  });
});
