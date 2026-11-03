import { afterEach, expect, test } from "vitest";

import {
  resetLandingAnalytics,
  trackLandingEvent,
} from "#/domains/landing/landing-analytics.mod";
import {
  resetLandingCaptureGuard,
  sanitizeLandingCapture,
  startLandingPostHog,
} from "#/domains/landing/landing-analytics-client.mod";
import type { LandingBrowserAnalyticsConfig } from "#/shared/config/posthog/landing-browser-analytics-config.mod";
import {
  getPostHogBrowserInstance,
  setPostHogBrowserInstance,
} from "#/shared/config/posthog/posthog-browser-instance.mod";

afterEach(() => {
  resetLandingAnalytics();
  resetLandingCaptureGuard();
  setPostHogBrowserInstance(null);
});

function disabledConfig(): LandingBrowserAnalyticsConfig {
  return {
    apiKey: "",
    authorizedHost: "",
    debug: false,
    heroVariant: "control",
    options: {
      api_host: "/relay",
      autocapture: false,
      capture_exceptions: false,
      capture_pageleave: false,
      capture_pageview: false,
      capture_performance: { web_vitals: true, web_vitals_attribution: false },
      cookieless_mode: "always",
      custom_personal_data_properties: ["email"],
      debug: false,
      defaults: "2026-08-30",
      disable_external_dependency_loading: true,
      disable_session_recording: true,
      mask_personal_data_properties: true,
      opt_out_useragent_filter: false,
      person_profiles: "never",
      ui_host: "https://us.i.posthog.com/",
    },
    siteEnvironment: "development",
  };
}

test("an empty project token does not start a PostHog instance", async () => {
  await startLandingPostHog(disabledConfig());

  expect(getPostHogBrowserInstance()).toBeNull();

  trackLandingEvent({
    name: "theme_changed",
    properties: { theme: "dark" },
  });

  expect(getPostHogBrowserInstance()).toBeNull();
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

test("sanitizeLandingCapture drops a page that is not the authorized host", async () => {
  await startLandingPostHog({
    ...disabledConfig(),
    authorizedHost: "actalog.com",
  });
  const stripped = sanitizeLandingCapture({
    event: "landing_viewed",
    properties: {
      $current_url: "https://preview.vercel.app/",
    },
    timestamp: new Date("2026-11-01T00:00:00.000Z"),
    uuid: "00000000-0000-0000-0000-000000000000",
  });

  expect(stripped).toBeNull();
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
