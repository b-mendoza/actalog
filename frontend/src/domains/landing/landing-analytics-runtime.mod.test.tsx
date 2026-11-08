import { fireEvent, screen } from "@testing-library/react";
import posthog from "posthog-js";
import { expect, test, vi } from "vitest";

import { LandingAnalyticsRuntime } from "#/domains/landing/landing-analytics-runtime.mod";
import { renderComponent } from "#/tests/utils/renderers/renderers.mod";

test("delegated click and FAQ signals check identifiers and stop after unmount", async () => {
  const capture = vi
    .spyOn(posthog, "capture")
    .mockImplementation(vi.fn<typeof posthog.capture>());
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
        href="https://x.com/private-path?secret=private-query"
      >
        Founder
      </a>
      <details aria-label="Git answer" data-landing-faq="git_enough">
        <summary>Git</summary>
      </details>
    </>,
  );
  const { unmount } = renderComponent(<LandingAnalyticsRuntime />);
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
    // eslint-disable-next-line prefer-arrow-callback -- The browser calls this replacement with new, so it must be constructable.
    vi.fn(function (callback: IntersectionObserverCallback) {
      notify.mockImplementation(callback);
      return observer;
    }),
  );
  renderComponent(
    <>
      <section aria-label="Hero" data-landing-section="hero" />
      <section aria-label="Unknown" data-landing-section="unknown" />
    </>,
  );
  const { unmount } = renderComponent(<LandingAnalyticsRuntime />);
  const hero = screen.getByRole("region", { name: "Hero" });
  const unknown = screen.getByRole("region", { name: "Unknown" });
  expect(observe).toHaveBeenCalledWith(hero);
  expect(observe).toHaveBeenCalledWith(unknown);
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
