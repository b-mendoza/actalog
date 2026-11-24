import type { PostHogConfig } from "posthog-js";
import { afterEach, expect, test, vi } from "vitest";

import { getPostHogBrowserConfig } from "#/shared/config/posthog/posthog-browser-config.mod.server";
import { appBindingsMiddleware } from "#/shared/middlewares/app-bindings/app-bindings.mod";

afterEach(() => {
  vi.unstubAllEnvs();
});

test("the browser configuration uses the validated project token and fixed options", async () => {
  vi.stubEnv("NODE_ENV", "test");
  vi.stubEnv("CONTACT_URL", "mailto:owner@actalog.test");
  vi.stubEnv("EARLY_ACCESS_ENDPOINT", "https://lists.test/early-access");
  vi.stubEnv("SITE_URL", "https://actalog.com");
  vi.stubEnv("PRIVACY_CONTACT_EMAIL", "owner@actalog.test");
  vi.stubEnv("BACKEND_URL", "https://backend.test/");
  vi.stubEnv("POSTHOG_PROJECT_TOKEN", "phc_test_public_token");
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
      apiKey: "phc_test_public_token",
      options: {
        defaults: "2026-08-30",
        api_host: "/relay",
        ui_host: "https://us.posthog.com",
        capture_exceptions: true,
        capture_performance: { web_vitals: true },
        disable_session_recording: true,
        person_profiles: "identified_only",
      },
    },
  ]);
});

test("requests do not share mutable performance settings", async () => {
  vi.stubEnv("NODE_ENV", "test");
  vi.stubEnv("CONTACT_URL", "mailto:owner@actalog.test");
  vi.stubEnv("EARLY_ACCESS_ENDPOINT", "https://lists.test/early-access");
  vi.stubEnv("SITE_URL", "https://actalog.com");
  vi.stubEnv("PRIVACY_CONTACT_EMAIL", "owner@actalog.test");
  vi.stubEnv("BACKEND_URL", "https://backend.test/");
  const handler = appBindingsMiddleware.options.server;
  expect.assert(handler != null);
  const loaded: Array<ReturnType<typeof getPostHogBrowserConfig>> = [];
  const completed = new Error("The configuration is loaded");
  const load = async (token: string) => {
    vi.stubEnv("POSTHOG_PROJECT_TOKEN", token);
    return handler({
      request: new Request("https://frontend.test/"),
      pathname: "/",
      // eslint-disable-next-line no-undefined -- TanStack requires undefined for middleware without context.
      context: undefined,
      handlerType: "router",
      next: vi.fn<() => Promise<never>>(() => {
        loaded.push(getPostHogBrowserConfig());
        throw completed;
      }),
    });
  };
  await expect(load("phc_first_token")).rejects.toBe(completed);
  const [first] = loaded;
  expect.assert(first != null);
  expect(first.apiKey).toBe("phc_first_token");
  const performanceSettings: Extract<
    PostHogConfig["capture_performance"],
    object
  > = first.options.capture_performance;
  performanceSettings.web_vitals = false;
  await expect(load("phc_second_token")).rejects.toBe(completed);
  const [, second] = loaded;
  expect.assert(second != null);
  expect(second.apiKey).toBe("phc_second_token");
  expect(second.options.capture_performance).not.toBe(performanceSettings);
  expect(second.options.capture_performance.web_vitals).toBe(true);
});
