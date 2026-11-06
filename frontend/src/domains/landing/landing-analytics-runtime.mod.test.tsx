import { fireEvent, screen } from "@testing-library/react";
import posthog from "posthog-js";
import { afterEach, expect, test, vi } from "vitest";

import {
  configureLandingAnalytics,
  resetLandingAnalytics,
} from "#/domains/landing/landing-analytics.mod";
import { LandingAnalyticsRuntime } from "#/domains/landing/landing-analytics-runtime.mod";
import type { LandingPageData } from "#/domains/landing/landing-page-data.mod.server";
import { renderComponent } from "#/tests/utils/renderers/renderers.mod";

const IDLE_ID = 7;
const IDLE_TIMEOUT_MS = 2000;
const NO_IDLE_TIME_LEFT_MS = 0;
const NEXT_TASK_MS = 0;

afterEach(() => {
  resetLandingAnalytics();
  vi.useRealTimers();
});

function setupRuntime() {
  const idleCallbacks: IdleRequestCallback[] = [];
  const cancelIdle = vi.fn<typeof cancelIdleCallback>();
  const requestIdle = vi.fn<typeof requestIdleCallback>((callback) => {
    idleCallbacks.push(callback);
    return IDLE_ID;
  });
  vi.stubGlobal("requestIdleCallback", requestIdle);
  vi.stubGlobal("cancelIdleCallback", cancelIdle);
  const config: LandingPageData["analytics"] = {
    apiKey: "test_project_token",
    authorizedHost: location.hostname,
    debug: false,
    siteEnvironment: "production",
  };
  return { cancelIdle, config, idleCallbacks, requestIdle };
}

test("the runtime starts PostHog only after the browser is idle", async () => {
  const { config, idleCallbacks, requestIdle } = setupRuntime();
  const init = vi.spyOn(posthog, "init").mockReturnValue(posthog);
  vi.spyOn(posthog, "register").mockImplementation(vi.fn<() => void>());
  const capture = vi
    .spyOn(posthog, "capture")
    .mockImplementation(vi.fn<typeof posthog.capture>());

  renderComponent(
    <LandingAnalyticsRuntime
      config={{ ...config, apiKey: "phc_test_public_token" }}
    />,
  );

  expect(init).not.toHaveBeenCalled();
  expect(requestIdle).toHaveBeenCalledWith(expect.any(Function), {
    timeout: IDLE_TIMEOUT_MS,
  });
  const [startWhenIdle] = idleCallbacks;
  expect.assert(startWhenIdle != null);
  startWhenIdle({
    didTimeout: false,
    timeRemaining: () => NO_IDLE_TIME_LEFT_MS,
  });
  await vi.waitFor(() => {
    expect(capture).toHaveBeenCalledWith("landing_viewed", {
      hero_variant: "control",
      referrer_host: null,
      site_env: "production",
      utm_campaign: null,
      utm_content: null,
      utm_medium: null,
      utm_source: null,
    });
  });
});

test("the runtime queues attribution captured at start until the tracker is configured", () => {
  const { config } = setupRuntime();
  const capture = vi.fn<() => void>();
  const search = vi
    .spyOn(location, "search", "get")
    .mockReturnValue("?utm_source=first");

  renderComponent(<LandingAnalyticsRuntime config={config} />);
  search.mockReturnValue("?utm_source=later");
  configureLandingAnalytics({ debug: false, capture });

  expect(capture).toHaveBeenCalledExactlyOnceWith("landing_viewed", {
    hero_variant: "control",
    referrer_host: null,
    site_env: "production",
    utm_campaign: null,
    utm_content: null,
    utm_medium: null,
    utm_source: "first",
  });
});

test("unmounting cancels the idle start and clears queued events", () => {
  const { cancelIdle, config } = setupRuntime();
  const capture = vi.fn<() => void>();
  const init = vi.spyOn(posthog, "init");

  const { unmount } = renderComponent(
    <LandingAnalyticsRuntime config={config} />,
  );
  unmount();
  configureLandingAnalytics({ debug: false, capture });

  expect(cancelIdle).toHaveBeenCalledExactlyOnceWith(IDLE_ID);
  expect(init).not.toHaveBeenCalled();
  expect(capture).not.toHaveBeenCalled();
});

test("without idle callbacks the runtime starts on the next task", async () => {
  const { config } = setupRuntime();
  vi.useFakeTimers();
  vi.stubGlobal("requestIdleCallback", null);
  const init = vi.spyOn(posthog, "init").mockReturnValue(posthog);
  vi.spyOn(posthog, "register").mockImplementation(vi.fn<() => void>());
  const capture = vi
    .spyOn(posthog, "capture")
    .mockImplementation(vi.fn<typeof posthog.capture>());
  const { unmount } = renderComponent(
    <LandingAnalyticsRuntime
      config={{ ...config, apiKey: "phc_test_public_token" }}
    />,
  );

  expect(init).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(NEXT_TASK_MS);
  await vi.waitFor(() => {
    expect(capture).toHaveBeenCalledWith("landing_viewed", expect.any(Object));
  });
  unmount();
});

test("unmounting cancels the next-task fallback", async () => {
  const { config } = setupRuntime();
  vi.useFakeTimers();
  vi.stubGlobal("requestIdleCallback", null);
  const init = vi.spyOn(posthog, "init");
  const { unmount } = renderComponent(
    <LandingAnalyticsRuntime
      config={{ ...config, apiKey: "phc_test_public_token" }}
    />,
  );

  unmount();
  await vi.runAllTimersAsync();

  expect(init).not.toHaveBeenCalled();
});

test("delegated click and FAQ signals check identifiers and stop after unmount", async () => {
  const { config } = setupRuntime();
  const capture = vi.fn<() => void>();
  const { user } = renderComponent(
    <>
      <button
        data-landing-cta="primary_design_partner"
        data-landing-cta-location="hero"
        type="button"
      >
        <span>Join</span>
      </button>
      <button
        data-landing-cta="unknown"
        data-landing-cta-location="hero"
        type="button"
      >
        Unknown
      </button>
      <a
        data-landing-outbound="founder_x"
        data-landing-outbound-location="founder"
        href="https://x.com/beMendoza_"
      >
        Founder
      </a>
      <details aria-label="Git answer" data-landing-faq="git_enough">
        <summary>Git</summary>
      </details>
    </>,
  );
  const { unmount } = renderComponent(
    <LandingAnalyticsRuntime
      config={{ ...config, debug: true, siteEnvironment: "preview" }}
    />,
  );
  configureLandingAnalytics({ debug: false, capture });
  capture.mockClear();
  const join = screen.getByText("Join");
  const faq = screen.getByRole<HTMLDetailsElement>("group", {
    name: "Git answer",
  });
  await user.click(join);
  await user.click(screen.getByRole("button", { name: "Unknown" }));
  await user.click(screen.getByRole("link", { name: "Founder" }));
  fireEvent(faq, new Event("toggle"));
  await user.click(screen.getByText("Git"));
  expect(capture.mock.calls).toStrictEqual([
    ["cta_clicked", { cta: "primary_design_partner", location: "hero" }],
    [
      "outbound_link_clicked",
      { destination_host: "x.com", link_id: "founder_x", location: "founder" },
    ],
    ["faq_opened", { question_id: "git_enough" }],
  ]);

  unmount();
  capture.mockClear();
  configureLandingAnalytics({ debug: false, capture });
  await user.click(join);
  fireEvent(faq, new Event("toggle"));
  expect(capture).not.toHaveBeenCalled();
});
