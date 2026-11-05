import posthog from "posthog-js";
import { afterEach, expect, test, vi } from "vitest";

import {
  configureLandingAnalytics,
  resetLandingAnalytics,
} from "#/domains/landing/landing-analytics.mod";
import { startLandingPostHog } from "#/domains/landing/landing-analytics-client.mod";
import { LandingAnalyticsRuntime } from "#/domains/landing/landing-analytics-runtime.mod";
import type { LandingPageData } from "#/domains/landing/landing-page-data.mod.server";
import { posthogBrowser } from "#/shared/config/posthog/posthog-browser-instance.mod";
import { renderComponent } from "#/tests/utils/renderers/renderers.mod";

vi.mock(import("#/domains/landing/landing-analytics-client.mod"), () => ({
  startLandingPostHog: vi.fn(),
}));

const IDLE_ID = 7;
const NO_IDLE_TIME_LEFT_MS = 0;

afterEach(() => {
  resetLandingAnalytics();
  posthogBrowser.instance = null;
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
  const config: LandingPageData["analytics"] = {
    apiKey: "",
    authorizedHost: "",
    debug: false,
    heroVariant: "control",
    siteEnvironment: "development",
  };
  return { cancelIdle, config, idleCallbacks };
}

test("the runtime starts PostHog only after the browser is idle", () => {
  const { config, idleCallbacks } = setupRuntime();

  renderComponent(<LandingAnalyticsRuntime config={config} />);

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
  const capture = vi.fn<() => void>();

  renderComponent(<LandingAnalyticsRuntime config={config} />);
  configureLandingAnalytics({
    debug: false,
    capture,
  });

  expect(capture).toHaveBeenCalledExactlyOnceWith("landing_viewed", {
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
  const capture = vi.fn<() => void>();

  const { unmount } = renderComponent(
    <LandingAnalyticsRuntime config={config} />,
  );
  posthogBrowser.instance = posthog;
  unmount();
  configureLandingAnalytics({
    debug: false,
    capture,
  });

  expect(cancelIdle).toHaveBeenCalledExactlyOnceWith(IDLE_ID);
  expect(posthogBrowser.instance).toBeNull();
  expect(capture).not.toHaveBeenCalled();
});
