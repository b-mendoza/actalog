import { screen } from "@testing-library/react";
import { memo, use } from "react";
import { expect, test, vi } from "vitest";

import { LandingAnalyticsConfigContext } from "#/domains/landing/landing-analytics-config.mod";
import { RootComponent, Route } from "#/routes/__root";
import type { LandingBrowserAnalyticsConfig } from "#/shared/config/posthog/landing-browser-analytics-config.mod";
import { renderComponent } from "#/tests/utils/renderers/renderers.mod";

vi.mock(import("@tanstack/react-router"), async (importOriginal) => {
  const original = await importOriginal();
  return {
    ...original,
    Outlet: memo(() => {
      const config = use(LandingAnalyticsConfigContext);
      return <h1>{config?.apiKey ?? "no analytics config"}</h1>;
    }),
  };
});

test("the root gives its loader analytics config to the routes below it", () => {
  const config: LandingBrowserAnalyticsConfig = {
    apiKey: "phc_test_public_token",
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
  vi.spyOn(Route, "useLoaderData").mockReturnValue(config);

  renderComponent(<RootComponent />);

  expect(
    screen.getByRole("heading", { name: "phc_test_public_token" }),
  ).toBeVisible();
});
