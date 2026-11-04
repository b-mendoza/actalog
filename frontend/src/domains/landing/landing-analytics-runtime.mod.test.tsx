import posthog from "posthog-js";
import { afterEach, expect, test, vi } from "vitest";

import {
  configureLandingAnalytics,
  resetLandingAnalytics,
} from "#/domains/landing/landing-analytics.mod";
import { startLandingPostHog } from "#/domains/landing/landing-analytics-client.mod";
import { LandingAnalyticsConfigProvider } from "#/domains/landing/landing-analytics-config-provider.mod";
import { LandingAnalyticsRuntime } from "#/domains/landing/landing-analytics-runtime.mod";
import type { LandingBrowserAnalyticsConfig } from "#/shared/config/posthog/landing-browser-analytics-config.mod";
import {
  getPostHogBrowserInstance,
  setPostHogBrowserInstance,
} from "#/shared/config/posthog/posthog-browser-instance.mod";
import { renderComponent } from "#/tests/utils/renderers/renderers.mod";

vi.mock(import("#/domains/landing/landing-analytics-client.mod"), () => ({
  startLandingPostHog: vi.fn(),
}));

const IDLE_ID = 7;
const NO_IDLE_TIME_LEFT_MS = 0;

afterEach(() => {
  resetLandingAnalytics();
  setPostHogBrowserInstance(null);
  vi.mocked(startLandingPostHog).mockReset();
});

function setupRuntime() {
  const idleCallbacks: IdleRequestCallback[] = [];
  const cancelIdle = vi.fn<typeof cancelIdleCallback>();
  vi.stubGlobal(
    "requestIdleCallback",
    vi.fn<typeof requestIdleCallback>((callback) => {
      idleCallbacks.push(callback);
      return IDLE_ID;
    }),
  );
  vi.stubGlobal("cancelIdleCallback", cancelIdle);
  const config: LandingBrowserAnalyticsConfig = {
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
      ui_host: "https://us.posthog.com",
    },
    siteEnvironment: "development",
  };
  return { cancelIdle, config, idleCallbacks };
}

test("the runtime starts PostHog only after the browser is idle", () => {
  const { config, idleCallbacks } = setupRuntime();

  renderComponent(
    <LandingAnalyticsConfigProvider config={config}>
      <LandingAnalyticsRuntime />
    </LandingAnalyticsConfigProvider>,
  );

  expect(startLandingPostHog).not.toHaveBeenCalled();
  const [startWhenIdle] = idleCallbacks;
  expect.assert(startWhenIdle != null);
  startWhenIdle({
    didTimeout: false,
    timeRemaining: () => NO_IDLE_TIME_LEFT_MS,
  });
  expect(startLandingPostHog).toHaveBeenCalledExactlyOnceWith(config);
});

test("the runtime queues landing_viewed until PostHog configures the tracker", () => {
  const { config } = setupRuntime();
  const sink = { capture: vi.fn() };

  renderComponent(
    <LandingAnalyticsConfigProvider config={config}>
      <LandingAnalyticsRuntime />
    </LandingAnalyticsConfigProvider>,
  );
  configureLandingAnalytics({
    debug: false,
    debugWrite: null,
    projectToken: "phc_test_public_token",
    sink,
  });

  expect(sink.capture).toHaveBeenCalledExactlyOnceWith("landing_viewed", {
    hero_variant: "control",
    referrer_host: null,
    site_env: "development",
    utm_campaign: null,
    utm_content: null,
    utm_medium: null,
    utm_source: null,
  });
});

test("unmounting cancels the idle start and clears the tracker and the PostHog instance", () => {
  const { cancelIdle, config } = setupRuntime();
  const sink = { capture: vi.fn() };

  const { unmount } = renderComponent(
    <LandingAnalyticsConfigProvider config={config}>
      <LandingAnalyticsRuntime />
    </LandingAnalyticsConfigProvider>,
  );
  setPostHogBrowserInstance(posthog);
  unmount();
  configureLandingAnalytics({
    debug: false,
    debugWrite: null,
    projectToken: "phc_test_public_token",
    sink,
  });

  expect(cancelIdle).toHaveBeenCalledExactlyOnceWith(IDLE_ID);
  expect(getPostHogBrowserInstance()).toBeNull();
  expect(sink.capture).not.toHaveBeenCalled();
});
