import { afterEach, expect, test, vi } from "vitest";

import {
  areLandingEventPropertiesSafe,
  beginLandingAnalytics,
  configureLandingAnalytics,
  LANDING_EVENT_NAMES,
  readLandingAttribution,
  resetLandingAnalytics,
  trackLandingEvent,
} from "#/domains/landing/landing-analytics.mod";

function isSnakeCaseEventName(eventName: string): boolean {
  if (eventName === "") {
    return false;
  }
  for (const character of eventName) {
    if (character >= "a" && character <= "z") {
      continue;
    }
    if (character === "_") {
      continue;
    }
    return false;
  }
  return !eventName.startsWith("_") && !eventName.endsWith("_");
}

afterEach(() => {
  resetLandingAnalytics();
});

test("the taxonomy keeps hero_variant as a property, not an event name", () => {
  expect(LANDING_EVENT_NAMES).not.toContain("hero_variant");
});

test("every landing event name is snake_case and listed in the taxonomy", () => {
  expect(LANDING_EVENT_NAMES).toStrictEqual([
    "landing_viewed",
    "section_viewed",
    "scroll_depth",
    "cta_clicked",
    "form_started",
    "form_submitted",
    "form_error",
    "form_unavailable",
    "terminal_tab_changed",
    "faq_opened",
    "theme_changed",
    "outbound_link_clicked",
  ]);

  for (const eventName of LANDING_EVENT_NAMES) {
    expect(isSnakeCaseEventName(eventName)).toBe(true);
  }
});

test("the tracker drops events before the landing runtime starts", () => {
  const sink = { capture: vi.fn() };

  trackLandingEvent({
    name: "theme_changed",
    properties: { theme: "dark" },
  });
  configureLandingAnalytics({
    debug: false,
    debugWrite: null,
    projectToken: "phc_test_public_token",
    sink,
  });

  expect(sink.capture).not.toHaveBeenCalled();
});

test("the tracker queues events after the landing runtime starts and before init", () => {
  const sink = { capture: vi.fn() };
  beginLandingAnalytics();
  trackLandingEvent({
    name: "theme_changed",
    properties: { theme: "dark" },
  });
  configureLandingAnalytics({
    debug: false,
    debugWrite: null,
    projectToken: "phc_test_public_token",
    sink,
  });

  expect(sink.capture).toHaveBeenCalledExactlyOnceWith("theme_changed", {
    theme: "dark",
  });
});

test("the tracker is a silent no-op when the project token is missing", () => {
  const sink = { capture: vi.fn() };
  configureLandingAnalytics({
    debug: false,
    debugWrite: null,
    projectToken: "",
    sink,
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

  expect(sink.capture).not.toHaveBeenCalled();
});

test("the tracker sends a taxonomy event when a project token is present", () => {
  const sink = { capture: vi.fn() };
  configureLandingAnalytics({
    debug: false,
    debugWrite: null,
    projectToken: "phc_test_public_token",
    sink,
  });

  trackLandingEvent({
    name: "form_error",
    properties: {
      error_type: "invalid_email",
      form: "waitlist",
    },
  });

  expect(sink.capture).toHaveBeenCalledExactlyOnceWith("form_error", {
    error_type: "invalid_email",
    form: "waitlist",
  });
});

test("the tracker rejects blocked PII property keys", () => {
  expect(
    areLandingEventPropertiesSafe({
      destination_host: "docs.claude.com",
      href: "https://docs.claude.com/path",
      link_id: "claude_checkpoints",
    }),
  ).toBe(false);
  expect(
    areLandingEventPropertiesSafe({
      email: "name@company.com",
      form: "waitlist",
    }),
  ).toBe(false);
  expect(
    areLandingEventPropertiesSafe({
      message: "free text from a field",
      name: "visitor",
      question: "why",
      url: "https://actalog.example/?email=name@company.com",
      value: "name@company.com",
    }),
  ).toBe(false);
});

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
  const sink = { capture: vi.fn() };
  const debugCalls: unknown[] = [];
  configureLandingAnalytics({
    debug: true,
    debugWrite: (eventName, properties) => {
      debugCalls.push([eventName, properties]);
    },
    projectToken: "",
    sink,
  });

  trackLandingEvent({
    name: "theme_changed",
    properties: { theme: "dark" },
  });

  expect(sink.capture).not.toHaveBeenCalled();
  expect(debugCalls).toStrictEqual([["theme_changed", { theme: "dark" }]]);
});
