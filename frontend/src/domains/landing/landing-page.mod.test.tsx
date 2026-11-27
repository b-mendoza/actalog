import { screen, within } from "@testing-library/react";
import posthog from "posthog-js";
import { renderToReadableStream } from "react-dom/server";
import { expect, test, vi } from "vitest";

import { LandingPage } from "#/domains/landing/landing-page.mod";
import { renderComponent } from "#/tests/utils/renderers/renderers.mod";

test("server rendering includes both lazy forms before browser JavaScript runs", async () => {
  const view = await renderToReadableStream(
    <LandingPage
      contactUrl="https://cal.com/actalog/intro"
      privacyContactEmail="owner@actalog.test"
    />,
  );
  await view.allReady;
  const html = await new Response(view).text();
  expect(html).toContain('id="design-partner"');
  expect(html).toContain('id="partner-email"');
  expect(html).toContain('id="waitlist"');
  expect(html).toContain('id="waitlist-email"');
});

test("the landing copy follows product names, planned claims, alternatives, and recovery limits", () => {
  const { container } = renderComponent(
    <LandingPage
      contactUrl="https://cal.com/actalog/intro"
      privacyContactEmail="owner@actalog.test"
    />,
  );

  expect(container).toHaveTextContent("Actalog");
  expect(container).toHaveTextContent("signed log");
  expect(container).toHaveTextContent("identity and permissions layer");
  expect(container).not.toHaveTextContent("Bedrock");
  expect(container).not.toHaveTextContent("signed record");
  expect(container).not.toHaveTextContent("identity and access layer");
  expect(container).not.toHaveTextContent("small teams");
  expect(container).not.toHaveTextContent("nobody does undo");
  expect(
    screen.getByText(
      "Early stage: the undo layer is in design. We are looking for design partners.",
    ),
  ).toBeVisible();
  expect(screen.getByRole("link", { name: "Git" })).toHaveAttribute(
    "href",
    "https://git-scm.com/docs/git",
  );
  expect(container).toHaveTextContent("Rubrik Agent Rewind");
  expect(container).toHaveTextContent("Keycard");
  expect(container).toHaveTextContent(
    "A database restore can lose data and cause downtime.",
  );
  expect(container).toHaveTextContent(
    "Planned: held for approval, then logged. Not undone.",
  );
});

test("the page passes contact and privacy addresses to both forms", async () => {
  renderComponent(
    <LandingPage
      contactUrl="https://contact.actalog.test/intro"
      privacyContactEmail="privacy@actalog.test"
    />,
  );
  const ctas = screen.getAllByRole("link", {
    name: "Talk about your last incident",
  });
  for (const cta of ctas) {
    expect(cta).toHaveAttribute("href", "https://contact.actalog.test/intro");
  }
  const partner = await screen.findByRole("form", { name: "Help shape it" });
  const waitlist = await screen.findByRole("form", {
    name: "Get notified when it works with your stack",
  });
  expect(
    within(partner).getByRole("link", { name: "privacy@actalog.test" }),
  ).toHaveAttribute("href", "mailto:privacy@actalog.test");
  expect(
    within(waitlist).getByRole("link", { name: "privacy@actalog.test" }),
  ).toHaveAttribute("href", "mailto:privacy@actalog.test");
  expect(partner).toHaveTextContent(
    "Write to privacy@actalog.test to be removed.",
  );
  expect(waitlist).toHaveTextContent(
    "Write to privacy@actalog.test to be removed.",
  );
});

test("the page emits a theme change for each explicit choice", async () => {
  const capture = vi
    .spyOn(posthog, "capture")
    .mockImplementation(vi.fn<typeof posthog.capture>());
  const { user } = renderComponent(
    <LandingPage
      contactUrl="https://contact.actalog.test/intro"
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
