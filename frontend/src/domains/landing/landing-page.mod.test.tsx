import { screen, within } from "@testing-library/react";
import { renderToReadableStream } from "react-dom/server";
import { expect, test } from "vitest";

import { LandingPage } from "#/domains/landing/landing-page.mod";
import type { LandingPostHogConfig } from "#/domains/landing/landing-page-data.mod.server";
import { renderComponent } from "#/tests/utils/renderers/renderers.mod";

const HEADING_ONE_COUNT = 1;
const PRIMARY_CTA_LINK_COUNT = 2;
const SECONDARY_CTA_LINK_COUNT = 2;
const IN_DESIGN_MAX_COUNT = 2;
const TEAMS_SHIP_MAX_COUNT = 2;
const IN_DESIGN_PATTERN = /in design/giv;
const TEAMS_SHIP_PATTERN =
  /teams that ship AI coding agents with write access/gv;

function previewConfig(): LandingPostHogConfig {
  return {
    apiKey: "test_project_token",
    authorizedHost: "actalog.com",
    debug: false,
    siteEnvironment: "development",
  };
}

test("server rendering includes both lazy forms before browser JavaScript runs", async () => {
  const view = await renderToReadableStream(
    <LandingPage
      analytics={previewConfig()}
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

test("the landing page names Actalog once and keeps one primary CTA", async () => {
  const { container } = renderComponent(
    <LandingPage
      analytics={previewConfig()}
      contactUrl="https://cal.com/actalog/intro"
      privacyContactEmail="owner@actalog.test"
    />,
  );

  expect(
    screen.getByRole("heading", { level: 1, name: "Undo for your AI agents." }),
  ).toBeVisible();
  expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(
    HEADING_ONE_COUNT,
  );
  expect(
    screen.getAllByRole("link", { name: "Talk about your last incident" }),
  ).toHaveLength(PRIMARY_CTA_LINK_COUNT);
  expect(
    screen.getAllByRole("link", { name: "Join the waitlist" }),
  ).toHaveLength(SECONDARY_CTA_LINK_COUNT);
  expect(
    screen.getByText(
      "Early stage: the undo layer is in design. We are looking for design partners.",
    ),
  ).toBeVisible();
  expect(
    screen.getByRole("heading", { name: "You may already have part of this" }),
  ).toBeVisible();
  expect(
    await screen.findByRole("form", { name: "Help shape it" }),
  ).toBeVisible();
  expect(screen.getByRole("link", { name: "Bryan on X" })).toBeVisible();
  expect(screen.getByRole("link", { name: "Bryan on LinkedIn" })).toBeVisible();
  expect(container).toHaveTextContent("Actalog");
  expect(container).toHaveTextContent("Bryan Mendoza");
  expect(container).toHaveTextContent("teams already run");
  expect(screen.getByText("Aren't there other tools for this?")).toBeVisible();
  expect(container).not.toHaveTextContent("small teams");
  expect(container).not.toHaveTextContent("signed record");
  expect(container).not.toHaveTextContent("identity and access");
  expect(container).toHaveTextContent("identity and permissions layer");
  expect(container).toHaveTextContent("for your approval");
  expect(container).toHaveTextContent("early stage");
  expect(container).not.toHaveTextContent("early alpha");
  expect(container).not.toHaveTextContent("Bedrock");
  expect(container).not.toHaveTextContent("not confirmed");
  expect(container).not.toHaveTextContent("reviewers can check");
  expect(container).not.toHaveTextContent("02:14");
  expect(container).not.toHaveTextContent("host later added rollback");
  expect(container).not.toHaveTextContent("nobody does undo");
  expect(container).not.toHaveTextContent("those builders");
  expect(container).not.toHaveTextContent("1,204 rows");
  expect(container).not.toHaveTextContent("install the current build");
  expect(container).not.toHaveTextContent("This preview cannot store");
  const pageText = container.textContent;
  expect(pageText.match(IN_DESIGN_PATTERN) ?? []).toHaveLength(
    IN_DESIGN_MAX_COUNT,
  );
  expect((pageText.match(TEAMS_SHIP_PATTERN) ?? []).length).toBeLessThanOrEqual(
    TEAMS_SHIP_MAX_COUNT,
  );
});

test.each(["https://cal.com/actalog/intro", "mailto:owner@actalog.test"])(
  "the page renders both forms and the contact links for %s",
  async (contactUrl) => {
    renderComponent(
      <LandingPage
        analytics={previewConfig()}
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

test("the page renders both forms when analytics is off", async () => {
  renderComponent(
    <LandingPage
      analytics={null}
      contactUrl="https://cal.com/actalog/intro"
      privacyContactEmail="owner@actalog.test"
    />,
  );

  expect(
    await screen.findByRole("form", { name: "Help shape it" }),
  ).toBeInTheDocument();
  expect(
    await screen.findByRole("form", {
      name: "Get notified when it works with your stack",
    }),
  ).toBeInTheDocument();
});
