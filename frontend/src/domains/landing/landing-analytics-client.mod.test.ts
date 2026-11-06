import posthog from "posthog-js";
import { afterEach, expect, test, vi } from "vitest";

import {
  resetLandingAnalytics,
  trackLandingEvent,
} from "#/domains/landing/landing-analytics.mod";
import {
  POSTHOG_UI_HOST,
  readLandingAttribution,
  sanitizeLandingCapture,
  startLandingPostHog,
} from "#/domains/landing/landing-analytics-client.mod";
import type { LandingPageData } from "#/domains/landing/landing-page-data.mod.server";

afterEach(() => {
  resetLandingAnalytics();
  vi.useRealTimers();
});

function productionConfig(): LandingPageData["analytics"] {
  return {
    apiKey: "test_project_token",
    authorizedHost: location.hostname,
    debug: false,
    siteEnvironment: "production",
  };
}

test.each(["development", "preview", "custom-environment"])(
  "%s does not start a PostHog instance",
  async (siteEnvironment) => {
    const init = vi.spyOn(posthog, "init");
    const capture = vi.spyOn(posthog, "capture");
    const debug = vi
      .spyOn(console, "debug")
      .mockImplementation(vi.fn<() => void>());
    vi.useFakeTimers();
    vi.stubGlobal("requestIdleCallback", null);
    startLandingPostHog({
      ...productionConfig(),
      debug: true,
      siteEnvironment,
    });
    await vi.runAllTimersAsync();
    vi.useRealTimers();

    expect(init).not.toHaveBeenCalled();

    trackLandingEvent({
      name: "theme_changed",
      properties: { theme: "dark" },
    });

    expect(capture).not.toHaveBeenCalled();
    expect(debug).toHaveBeenCalledExactlyOnceWith(
      "[actalog-analytics]",
      "theme_changed",
      { theme: "dark" },
    );
  },
);

test("PostHog init keeps the cookieless privacy options", async () => {
  const init = vi.spyOn(posthog, "init").mockReturnValue(posthog);
  const register = vi
    .spyOn(posthog, "register")
    .mockImplementation(vi.fn<() => void>());

  startLandingPostHog({
    ...productionConfig(),
    apiKey: "phc_test_public_token",
    debug: true,
  });

  await vi.waitFor(() => {
    expect(register).toHaveBeenCalledExactlyOnceWith({
      hero_variant: "control",
      site_env: "production",
    });
  });
  expect(init).toHaveBeenCalledExactlyOnceWith("phc_test_public_token", {
    advanced_disable_flags: true,
    api_host: "/relay",
    autocapture: false,
    before_send: sanitizeLandingCapture,
    capture_exceptions: false,
    capture_pageleave: false,
    capture_pageview: false,
    capture_performance: { web_vitals: true, web_vitals_attribution: false },
    cookieless_mode: "always",
    custom_personal_data_properties: ["email"],
    debug: true,
    defaults: "2026-08-30",
    disable_external_dependency_loading: true,
    disable_session_recording: true,
    mask_personal_data_properties: true,
    opt_out_useragent_filter: true,
    person_profiles: "never",
    save_campaign_params: false,
    ui_host: POSTHOG_UI_HOST,
  });
});

test("sanitizeLandingCapture strips query strings inside $web_vitals payloads", () => {
  const stripped = sanitizeLandingCapture({
    event: "$web_vitals",
    properties: {
      $current_url: "https://actalog.example/?utm_source=x",
      $web_vitals_INP_event: {
        name: "INP",
        attribution: {
          interactionTarget: "https://actalog.example/path?q=1",
        },
      },
    },
    timestamp: new Date("2026-11-01T00:00:00.000Z"),
    uuid: "00000000-0000-0000-0000-000000000000",
  });

  expect.assert(stripped != null);
  expect(stripped.properties).toStrictEqual({
    $current_url: "https://actalog.example/",
    $web_vitals_INP_event: {
      name: "INP",
      attribution: {
        interactionTarget: "https://actalog.example/path",
      },
    },
  });
});

test("sanitizeLandingCapture removes IP, email, and query strings", () => {
  const stripped = sanitizeLandingCapture({
    event: "landing_viewed",
    properties: {
      $current_url:
        "https://actalog.example/?utm_source=x&email=name@company.com",
      $ip: "203.0.113.10",
      $referrer: "https://news.ycombinator.com/item?id=1",
      $session_entry_url:
        "https://actalog.example/?utm_source=x&email=name@company.com",
      $session_entry_referrer: "https://news.ycombinator.com/item?id=1",
      email: "name@company.com",
    },
    timestamp: new Date("2026-11-01T00:00:00.000Z"),
    uuid: "00000000-0000-0000-0000-000000000000",
  });

  expect.assert(stripped != null);
  expect(stripped.properties).toStrictEqual({
    $current_url: "https://actalog.example/",
    $referrer: "https://news.ycombinator.com/item",
    $session_entry_url: "https://actalog.example/",
    $session_entry_referrer: "https://news.ycombinator.com/item",
  });
});

test("a non-matching authorized host does not configure a PostHog sink", async () => {
  const init = vi.spyOn(posthog, "init");
  const capture = vi.spyOn(posthog, "capture");
  vi.useFakeTimers();
  vi.stubGlobal("requestIdleCallback", null);
  startLandingPostHog({
    ...productionConfig(),
    apiKey: "phc_test_public_token",
    authorizedHost: "actalog.com",
  });
  await vi.runAllTimersAsync();
  vi.useRealTimers();
  trackLandingEvent({ name: "theme_changed", properties: { theme: "dark" } });

  expect(init).not.toHaveBeenCalled();
  expect(capture).not.toHaveBeenCalled();
});

test("sanitizeLandingCapture drops a capture that still contains an email", () => {
  const stripped = sanitizeLandingCapture({
    event: "form_error",
    properties: {
      error_type: "name@company.com",
      form: "waitlist",
    },
    timestamp: new Date("2026-11-01T00:00:00.000Z"),
    uuid: "00000000-0000-0000-0000-000000000000",
  });

  expect(stripped).toBeNull();
});

test("attribution keeps UTM tokens and a referrer host without query strings", () => {
  const attribution = readLandingAttribution(
    "?utm_source=x&utm_medium=social&utm_campaign=launch-2026&utm_content=hero-primary&email=name@company.com",
    "https://news.ycombinator.com/item?id=1",
  );

  expect(attribution).toStrictEqual({
    referrer_host: "news.ycombinator.com",
    utm_campaign: "launch-2026",
    utm_content: "hero-primary",
    utm_medium: "social",
    utm_source: "x",
  });
});

test("attribution drops an email-like UTM value", () => {
  const attribution = readLandingAttribution(
    "?utm_source=name@company.com&utm_medium=social",
    "not-a-url",
  );

  expect(attribution).toStrictEqual({
    referrer_host: null,
    utm_campaign: null,
    utm_content: null,
    utm_medium: "social",
    utm_source: null,
  });
});
