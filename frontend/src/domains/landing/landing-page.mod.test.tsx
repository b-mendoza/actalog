import { screen, within } from "@testing-library/react";
import { renderToReadableStream } from "react-dom/server";
import { expect, test } from "vitest";

import { LandingPage } from "#/domains/landing/landing-page.mod";
import { renderComponent } from "#/tests/utils/renderers/renderers.mod";

const PRIMARY_CTA_LINK_COUNT = 2;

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
  expect(container).toHaveTextContent("Rubrik Agent Rewind");
  expect(container).toHaveTextContent("Keycard");
  expect(container).toHaveTextContent(
    "A database restore can lose data and cause downtime.",
  );
  expect(container).toHaveTextContent(
    "Planned: held for approval, then logged. Not undone.",
  );
});

test.each(["https://cal.com/actalog/intro", "mailto:owner@actalog.test"])(
  "the page renders both forms and the contact links for %s",
  async (contactUrl) => {
    renderComponent(
      <LandingPage
        contactUrl={contactUrl}
        privacyContactEmail="owner@actalog.test"
      />,
    );
    const ctas = screen.getAllByRole("link", {
      name: "Talk about your last incident",
    });
    expect(ctas).toHaveLength(PRIMARY_CTA_LINK_COUNT);
    for (const cta of ctas) {
      expect(cta).toHaveAttribute("href", contactUrl);
    }
    const partner = await screen.findByRole("form", { name: "Help shape it" });
    const waitlist = await screen.findByRole("form", {
      name: "Get notified when it works with your stack",
    });
    expect(
      within(partner).getByRole("link", { name: "owner@actalog.test" }),
    ).toHaveAttribute("href", "mailto:owner@actalog.test");
    expect(
      within(waitlist).getByRole("link", { name: "owner@actalog.test" }),
    ).toHaveAttribute("href", "mailto:owner@actalog.test");
    expect(partner).toHaveTextContent(
      "Write to owner@actalog.test to be removed.",
    );
    expect(waitlist).toHaveTextContent(
      "Write to owner@actalog.test to be removed.",
    );
  },
);
