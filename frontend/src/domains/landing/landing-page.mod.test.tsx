import { screen } from "@testing-library/react";
import { expect, test } from "vitest";

import {
  FOUNDER_LINKEDIN_LABEL,
  FOUNDER_NAME,
  FOUNDER_X_LABEL,
  HERO_HEADING,
  HERO_STATUS,
  PRIMARY_CTA_X_LABEL,
  PRODUCT_NAME,
  SECONDARY_CTA_LABEL,
} from "#/domains/landing/landing-labels.mod";
import { LandingPage } from "#/domains/landing/landing-page.mod";
import type { LandingBrowserAnalyticsConfig } from "#/shared/config/posthog/posthog-browser-config.mod.server";
import { renderComponent } from "#/tests/utils/renderers/renderers.mod";

const HEADING_ONE_COUNT = 1;
const PRIMARY_CTA_LINK_COUNT = 2;
const SECONDARY_CTA_LINK_COUNT = 2;
const UNAVAILABLE_PRIMARY_CTA_LINK_COUNT = 3;
const IN_DESIGN_MAX_COUNT = 3;
const TEAMS_SHIP_MAX_COUNT = 2;
const EMPTY_COUNT = 0;
const IN_DESIGN_PATTERN = /in design/giv;
const TEAMS_SHIP_PATTERN =
  /teams that ship AI coding agents with write access/gv;

function disabledConfig(): LandingBrowserAnalyticsConfig {
  return {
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
}

test("the landing page names Actalog once and keeps one primary CTA", () => {
  const { container } = renderComponent(
    <LandingPage
      analytics={disabledConfig()}
      contactUrl=""
      isEarlyAccessAvailable
      privacyContactEmail=""
    />,
  );

  expect(
    screen.getByRole("heading", { level: 1, name: HERO_HEADING }),
  ).toBeVisible();
  expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(
    HEADING_ONE_COUNT,
  );
  expect(
    screen.getAllByRole("link", { name: PRIMARY_CTA_X_LABEL }),
  ).toHaveLength(PRIMARY_CTA_LINK_COUNT);
  expect(
    screen.getAllByRole("link", { name: SECONDARY_CTA_LABEL }),
  ).toHaveLength(SECONDARY_CTA_LINK_COUNT);
  expect(screen.getByText(HERO_STATUS)).toBeVisible();
  expect(
    screen.getByRole("heading", { name: "You may already have part of this" }),
  ).toBeVisible();
  expect(screen.getByRole("form", { name: "Help shape it" })).toBeVisible();
  expect(screen.getByRole("link", { name: FOUNDER_X_LABEL })).toBeVisible();
  expect(
    screen.getByRole("link", { name: FOUNDER_LINKEDIN_LABEL }),
  ).toBeVisible();
  expect(container).toHaveTextContent(PRODUCT_NAME);
  expect(container).toHaveTextContent(FOUNDER_NAME);
  expect(container).toHaveTextContent("teams already run");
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

test("the landing hides forms when the list sink is off", () => {
  renderComponent(
    <LandingPage
      analytics={disabledConfig()}
      contactUrl=""
      isEarlyAccessAvailable={false}
      privacyContactEmail=""
    />,
  );

  expect(screen.queryByRole("form", { name: "Help shape it" })).toBeNull();
  expect(
    screen.getAllByText(
      "Early access is not open yet. Reach us on X or LinkedIn.",
    ),
  ).not.toHaveLength(EMPTY_COUNT);
  expect(
    screen.getAllByRole("link", { name: PRIMARY_CTA_X_LABEL }),
  ).toHaveLength(UNAVAILABLE_PRIMARY_CTA_LINK_COUNT);
});
