import posthog from "posthog-js";
import { afterEach, expect, test, vi } from "vitest";

import {
  resetLandingAnalytics,
  trackLandingEvent,
} from "#/domains/landing/landing-analytics.mod";
import {
  POSTHOG_UI_HOST,
  sanitizeLandingCapture,
  startLandingPostHog,
} from "#/domains/landing/landing-analytics-client.mod";
import type { LandingPageData } from "#/domains/landing/landing-page-data.mod.server";
import { posthogBrowser } from "#/shared/config/posthog/posthog-browser-instance.mod";

afterEach(() => {
  resetLandingAnalytics();
  posthogBrowser.instance = null;
});

function disabledConfig(): LandingPageData["analytics"] {
  return {
    apiKey: "",
    authorizedHost: "",
    debug: false,
    heroVariant: "control",
    siteEnvironment: "development",
  };
}

test("an empty project token does not start a PostHog instance", async () => {
  await startLandingPostHog(disabledConfig());

  expect(posthogBrowser.instance).toBeNull();

  trackLandingEvent({
    name: "theme_changed",
    properties: { theme: "dark" },
  });

  expect(posthogBrowser.instance).toBeNull();
});

test("PostHog init keeps the cookieless privacy options", async () => {
  const init = vi.spyOn(posthog, "init").mockReturnValue(posthog);
  vi.spyOn(posthog, "register").mockImplementation(vi.fn<() => void>());

  await startLandingPostHog({
    ...disabledConfig(),
    apiKey: "phc_test_public_token",
    debug: true,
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
  await startLandingPostHog({
    ...disabledConfig(),
    apiKey: "phc_test_public_token",
    authorizedHost: "actalog.com",
  });

  expect(posthogBrowser.instance).toBeNull();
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
