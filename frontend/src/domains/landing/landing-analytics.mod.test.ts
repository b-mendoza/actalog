import { afterEach, expect, test, vi } from "vitest";

import {
  areLandingEventPropertiesSafe,
  beginLandingAnalytics,
  configureLandingAnalytics,
  readLandingAttribution,
  resetLandingAnalytics,
  trackLandingEvent,
} from "#/domains/landing/landing-analytics.mod";

afterEach(() => {
  resetLandingAnalytics();
  vi.restoreAllMocks();
});

test("the tracker drops events before the landing runtime starts", () => {
  const capture = vi.fn<() => void>();

  trackLandingEvent({
    name: "theme_changed",
    properties: { theme: "dark" },
  });
  configureLandingAnalytics({
    debug: false,
    capture,
  });

  expect(capture).not.toHaveBeenCalled();
});

test("the tracker queues events after the landing runtime starts and before init", () => {
  const capture = vi.fn<() => void>();
  beginLandingAnalytics();
  trackLandingEvent({
    name: "theme_changed",
    properties: { theme: "dark" },
  });
  trackLandingEvent({
    name: "theme_changed",
    properties: { theme: "light" },
  });
  configureLandingAnalytics({
    debug: false,
    capture,
  });

  expect(capture.mock.calls).toStrictEqual([
    ["theme_changed", { theme: "dark" }],
    ["theme_changed", { theme: "light" }],
  ]);
});

test("the tracker is a silent no-op when the project token is missing", () => {
  const debug = vi.spyOn(console, "debug").mockImplementation(() => {
    /*
     * Keep the debug output out of the test log.
     */
  });
  configureLandingAnalytics({
    debug: false,
    capture: null,
  });

  trackLandingEvent({
    name: "landing_viewed",
    properties: {
      hero_variant: "control",
      referrer_host: null,
      site_env: "development",
      utm_campaign: null,
      utm_content: null,
      utm_medium: null,
      utm_source: null,
    },
  });

  expect(debug).not.toHaveBeenCalled();
});

test("the tracker sends a taxonomy event when a project token is present", () => {
  const capture = vi.fn<() => void>();
  configureLandingAnalytics({
    debug: false,
    capture,
  });

  trackLandingEvent({
    name: "form_error",
    properties: {
      error_type: "invalid_email",
      form: "waitlist",
    },
  });

  expect(capture).toHaveBeenCalledExactlyOnceWith("form_error", {
    error_type: "invalid_email",
    form: "waitlist",
  });
});

test.each(["email", "href", "message", "name", "question", "url", "value"])(
  "the tracker rejects the blocked PII property key %s",
  (blockedKey) => {
    expect(
      areLandingEventPropertiesSafe({
        form: "waitlist",
        [blockedKey]: "plain-text",
      }),
    ).toBe(false);
  },
);

test("the tracker rejects a string value that contains an email", () => {
  expect(
    areLandingEventPropertiesSafe({
      cta: "primary_design_partner",
      location: "name@company.com",
    }),
  ).toBe(false);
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

test("debug logging writes the event name without sending when the token is missing", () => {
  const debug = vi.spyOn(console, "debug").mockImplementation(() => {
    /*
     * Keep the debug output out of the test log.
     */
  });
  configureLandingAnalytics({
    debug: true,
    capture: null,
  });

  trackLandingEvent({
    name: "theme_changed",
    properties: { theme: "dark" },
  });

  expect(debug).toHaveBeenCalledExactlyOnceWith(
    "[actalog-analytics]",
    "theme_changed",
    { theme: "dark" },
  );
});
