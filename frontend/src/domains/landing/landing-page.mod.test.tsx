import { screen, within } from "@testing-library/react";
import posthog from "posthog-js";
import { expect, test, vi } from "vitest";

import { LandingPage } from "#/domains/landing/landing-page.mod";
import { renderComponent } from "#/tests/utils/renderers/renderers.mod";

const LAZY_FORM_TIMEOUT_MS = 4000;
const LAZY_FORM_WAIT = { timeout: LAZY_FORM_TIMEOUT_MS };

function q(selector: string) {
  return document.querySelector(selector);
}
function qDetails(selector: string) {
  const node = q(selector);
  expect.assert(node instanceof HTMLDetailsElement);
  return node;
}

test("the page sends the contact URL to each contact link and the privacy address to both forms", async () => {
  renderComponent(
    <LandingPage
      contactUrl="https://contact.actalog.test/intro"
      heroExperimentArmed={false}
      privacyContactEmail="privacy@actalog.test"
    />,
  );
  const ctas = screen.getAllByRole("link", {
    name: "Talk about your last incident",
  });
  for (const cta of ctas) {
    expect(cta).toHaveAttribute("href", "https://contact.actalog.test/intro");
  }

  const partners = qDetails("#partners");
  expect(partners.open).toBe(false);
  expect(
    within(partners).getByText("Apply as a design partner"),
  ).toBeInTheDocument();
  expect(
    within(partners).getByText(
      "Tell us about an agent mistake that cost you time. We’ll use your experience to decide what to build.",
    ),
  ).toBeInTheDocument();

  partners.open = true;
  const [partner, waitlist] = await Promise.all([
    screen.findByRole("form", { name: "Help shape it" }, LAZY_FORM_WAIT),
    screen.findByRole(
      "form",
      { name: "Get notified when it works with your stack" },
      LAZY_FORM_WAIT,
    ),
  ]);
  expect(waitlist).toHaveAttribute("id", "waitlist-form");
  expect(
    within(waitlist).getByRole("link", { name: "privacy@actalog.test" }),
  ).toHaveAttribute("href", "mailto:privacy@actalog.test");

  expect(partner).toHaveAttribute("id", "design-partner");
  expect(
    within(partner).getByRole("link", { name: "privacy@actalog.test" }),
  ).toHaveAttribute("href", "mailto:privacy@actalog.test");
});

test("the page emits a theme change for each explicit choice", async () => {
  const capture = vi
    .spyOn(posthog, "capture")
    .mockImplementation(vi.fn<typeof posthog.capture>());
  const { user } = renderComponent(
    <LandingPage
      contactUrl="https://contact.actalog.test/intro"
      heroExperimentArmed={false}
      privacyContactEmail="owner@actalog.test"
    />,
  );
  const group = screen.getByRole("group", { name: "Theme" });
  await user.click(within(group).getByRole("radio", { name: "Dark" }));
  await user.click(within(group).getByRole("radio", { name: "Light" }));
  expect(
    capture.mock.calls.filter(([name]) => name === "theme_changed"),
  ).toStrictEqual([
    ["theme_changed", { theme: "dark" }],
    ["theme_changed", { theme: "light" }],
  ]);
});
