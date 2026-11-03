import { screen } from "@testing-library/react";
import posthog from "posthog-js";
import { memo } from "react";
import { afterEach, expect, test, vi } from "vitest";

import { RootComponent, Route } from "#/routes/__root";
import type { LandingBrowserAnalyticsConfig } from "#/shared/config/posthog/landing-browser-analytics-config.mod";
import { renderComponent } from "#/tests/utils/renderers/renderers.mod";

vi.mock(import("@tanstack/react-router"), async (importOriginal) => {
  const original = await importOriginal();
  return {
    ...original,
    Outlet: memo(() => <h1>Actalog</h1>),
  };
});

afterEach(() => {
  vi.unstubAllEnvs();
});

function setupRoot() {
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
      ui_host: "https://us.i.posthog.com/",
    },
    siteEnvironment: "development",
  };
  vi.spyOn(Route, "useLoaderData").mockReturnValue(config);
  const init = vi.spyOn(posthog, "init").mockReturnValue(posthog);
  return { config, init };
}

test("a production build starts browser analytics with the loaded configuration", () => {
  vi.stubEnv("DEV", false);
  const { config, init } = setupRoot();

  renderComponent(<RootComponent />);

  expect(screen.getByRole("heading", { name: "Actalog" })).toBeVisible();
  expect(init).toHaveBeenCalledExactlyOnceWith(config.apiKey, config.options);
});

test("a development build renders the root without starting analytics", () => {
  vi.stubEnv("DEV", true);
  const { init } = setupRoot();

  renderComponent(<RootComponent />);

  expect(screen.getByRole("heading", { name: "Actalog" })).toBeVisible();
  expect(init).not.toHaveBeenCalled();
});
