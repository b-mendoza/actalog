import { fireEvent, screen } from "@solidjs/testing-library";
import posthog from "posthog-js";
import { afterEach, expect, test, vi } from "vitest";

import {
  SCROLL_DEPTH_END,
  SCROLL_DEPTH_HALF,
  SCROLL_DEPTH_QUARTER,
  SCROLL_DEPTH_THREE_QUARTERS,
} from "#/domains/landing/landing-analytics.mod";
import { LandingAnalyticsRuntime } from "#/domains/landing/landing-analytics-runtime.mod";
import { renderComponent } from "#/tests/utils/renderers/renderers.mod";

afterEach(() => {
  vi.useRealTimers();
});

test("delegated click and FAQ signals check identifiers and stop after unmount", async () => {
  const capture = vi
    .spyOn(posthog, "capture")
    .mockImplementation(vi.fn<typeof posthog.capture>());
  const { user } = renderComponent(() => (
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
        href="https://x.com/private-path?secret=private-query"
      >
        Founder
      </a>
      <details aria-label="Git answer" data-landing-faq="git_enough">
        <summary>Git</summary>
      </details>
    </>
  ));
  const { unmount } = renderComponent(() => <LandingAnalyticsRuntime />);
  const join = screen.getByText("Join");
  const faq = screen.getByRole<HTMLDetailsElement>("group", {
    name: "Git answer",
  });
  await user.click(join);
  await user.click(screen.getByRole("button", { name: "Unknown" }));
  expect(
    capture.mock.calls.filter(([name]) => name === "cta_clicked"),
  ).toStrictEqual([
    ["cta_clicked", { cta: "primary_design_partner", location: "hero" }],
  ]);
  await user.click(screen.getByRole("link", { name: "Founder" }));
  expect(
    capture.mock.calls.filter(([name]) => name === "outbound_link_clicked"),
  ).toStrictEqual([
    [
      "outbound_link_clicked",
      { destination_host: "x.com", link_id: "founder_x", location: "founder" },
    ],
  ]);
  fireEvent(faq, new Event("toggle"));
  expect(capture).not.toHaveBeenCalledWith("faq_opened", expect.anything());
  await user.click(screen.getByText("Git"));
  expect(
    capture.mock.calls.filter(([name]) => name === "faq_opened"),
  ).toStrictEqual([["faq_opened", { question_id: "git_enough" }]]);

  unmount();
  capture.mockClear();
  await user.click(join);
  fireEvent(faq, new Event("toggle"));
  expect(capture).not.toHaveBeenCalled();
});

test("section views ignore hidden and unknown sections, emit once, and disconnect on unmount", () => {
  const capture = vi
    .spyOn(posthog, "capture")
    .mockImplementation(vi.fn<typeof posthog.capture>());
  const BrowserObserver = IntersectionObserver;
  const observer = new BrowserObserver(vi.fn<IntersectionObserverCallback>());
  const notify = vi.fn<IntersectionObserverCallback>();
  const disconnect = vi.spyOn(observer, "disconnect");
  const observe = vi.spyOn(observer, "observe");
  vi.stubGlobal(
    "IntersectionObserver",
    // oxlint-disable-next-line prefer-arrow-callback -- The browser calls this replacement with new, so it must be constructable.
    vi.fn(function (callback: IntersectionObserverCallback) {
      notify.mockImplementation(callback);
      return observer;
    }),
  );
  renderComponent(() => (
    <>
      <section aria-label="Hero" data-landing-section="hero" />
      <section aria-label="Unknown" data-landing-section="unknown" />
    </>
  ));
  const { unmount } = renderComponent(() => <LandingAnalyticsRuntime />);
  const hero = screen.getByRole("region", { name: "Hero" });
  const unknown = screen.getByRole("region", { name: "Unknown" });
  expect(observe).toHaveBeenCalledWith(hero);
  const rect = hero.getBoundingClientRect();
  const entry = {
    boundingClientRect: rect,
    intersectionRatio: 0,
    intersectionRect: rect,
    isIntersecting: false,
    rootBounds: rect,
    target: hero,
    time: 0,
  } satisfies IntersectionObserverEntry;
  notify(
    [entry, { ...entry, target: unknown, isIntersecting: true }],
    observer,
  );
  expect(capture).not.toHaveBeenCalledWith("section_viewed", expect.anything());
  notify([{ ...entry, isIntersecting: true }], observer);
  notify([entry, { ...entry, isIntersecting: true }], observer);
  expect(
    capture.mock.calls.filter(([name]) => name === "section_viewed"),
  ).toStrictEqual([["section_viewed", { section: "hero" }]]);
  unmount();
  expect(disconnect).toHaveBeenCalledExactlyOnceWith();
});

test("scroll depth waits for startup, handles zero height and skipped marks once, and stops on unmount", () => {
  vi.useFakeTimers();
  const viewportHeight = 800;
  const documentHeight = 1600;
  const quarterScroll = 200;
  const threeQuarterScroll = 600;
  const startupDelayMs = 250;
  const finalTickMs = 1;
  const capture = vi
    .spyOn(posthog, "capture")
    .mockImplementation(vi.fn<typeof posthog.capture>());
  const height = vi
    .spyOn(document.documentElement, "scrollHeight", "get")
    .mockReturnValue(viewportHeight);
  vi.stubGlobal("innerHeight", viewportHeight);
  vi.stubGlobal("scrollY", 0);
  const { unmount: cancelStartup } = renderComponent(() => (
    <LandingAnalyticsRuntime />
  ));
  cancelStartup();
  vi.advanceTimersByTime(startupDelayMs);
  height.mockReturnValue(documentHeight);
  vi.stubGlobal("scrollY", viewportHeight);
  dispatchEvent(new Event("scroll"));
  expect(capture).not.toHaveBeenCalledWith("scroll_depth", expect.anything());

  vi.stubGlobal("scrollY", quarterScroll);
  const { unmount } = renderComponent(() => <LandingAnalyticsRuntime />);
  dispatchEvent(new Event("scroll"));
  vi.advanceTimersByTime(startupDelayMs - finalTickMs);
  expect(capture).not.toHaveBeenCalledWith("scroll_depth", expect.anything());
  vi.advanceTimersByTime(finalTickMs);
  expect(
    capture.mock.calls.filter(([name]) => name === "scroll_depth"),
  ).toStrictEqual([["scroll_depth", { depth: SCROLL_DEPTH_QUARTER }]]);
  height.mockReturnValue(viewportHeight);
  dispatchEvent(new Event("scroll"));
  expect(
    capture.mock.calls.filter(([name]) => name === "scroll_depth"),
  ).toStrictEqual([["scroll_depth", { depth: SCROLL_DEPTH_QUARTER }]]);
  height.mockReturnValue(documentHeight);
  vi.stubGlobal("scrollY", threeQuarterScroll);
  dispatchEvent(new Event("scroll"));
  dispatchEvent(new Event("scroll"));
  expect(
    capture.mock.calls.filter(([name]) => name === "scroll_depth"),
  ).toStrictEqual([
    ["scroll_depth", { depth: SCROLL_DEPTH_QUARTER }],
    ["scroll_depth", { depth: SCROLL_DEPTH_HALF }],
    ["scroll_depth", { depth: SCROLL_DEPTH_THREE_QUARTERS }],
  ]);
  vi.stubGlobal("scrollY", 0);
  dispatchEvent(new Event("scroll"));
  vi.stubGlobal("scrollY", viewportHeight);
  dispatchEvent(new Event("scroll"));
  dispatchEvent(new Event("scroll"));
  expect(
    capture.mock.calls.filter(([name]) => name === "scroll_depth"),
  ).toStrictEqual([
    ["scroll_depth", { depth: SCROLL_DEPTH_QUARTER }],
    ["scroll_depth", { depth: SCROLL_DEPTH_HALF }],
    ["scroll_depth", { depth: SCROLL_DEPTH_THREE_QUARTERS }],
    ["scroll_depth", { depth: SCROLL_DEPTH_END }],
  ]);
  unmount();
  vi.stubGlobal("scrollY", 0);
  const { unmount: stopScroll } = renderComponent(() => (
    <LandingAnalyticsRuntime />
  ));
  vi.advanceTimersByTime(startupDelayMs);
  stopScroll();
  capture.mockClear();
  vi.stubGlobal("scrollY", viewportHeight);
  dispatchEvent(new Event("scroll"));
  vi.advanceTimersByTime(startupDelayMs);
  expect(capture).not.toHaveBeenCalled();
});
