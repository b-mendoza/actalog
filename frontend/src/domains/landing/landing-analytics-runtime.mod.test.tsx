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
        href="https://x.com/beMendoza_"
      >
        Founder
      </a>
      <details aria-label="Git answer" data-landing-faq="git_enough">
        <summary>Git</summary>
      </details>
    </>,
  );
  const { unmount } = renderComponent(<LandingAnalyticsRuntime />);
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
  await user.click(join);
  fireEvent(faq, new Event("toggle"));
  expect(capture).not.toHaveBeenCalled();
});
