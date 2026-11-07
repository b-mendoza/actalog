import { screen } from "@testing-library/react";
import posthog from "posthog-js";
import { memo } from "react";
import { expect, test, vi } from "vitest";

import { RootComponent, Route } from "#/routes/__root";
import type { getPostHogBrowserConfig } from "#/shared/config/posthog/posthog-browser-config.mod.server";
import { renderComponent } from "#/tests/utils/renderers/renderers.mod";

vi.mock(import("@tanstack/react-router"), async (importOriginal) => {
  const original = await importOriginal();
  return {
    ...original,
    Outlet: memo(() => <h1>Actalog</h1>),
  };
});

test("the root starts browser analytics with the loaded configuration", () => {
  const config: NonNullable<ReturnType<typeof getPostHogBrowserConfig>> = {
    apiKey: "phc_test_public_token",
    options: {
      defaults: "2026-08-30",
      api_host: "/relay",
      ui_host: "https://us.posthog.com",
      capture_exceptions: true,
      capture_performance: { web_vitals: true },
      disable_session_recording: true,
      person_profiles: "identified_only",
    },
  };
  vi.spyOn(Route, "useLoaderData").mockReturnValue(config);
  const init = vi.spyOn(posthog, "init").mockReturnValue(posthog);

  renderComponent(<RootComponent />);

  expect(screen.getByRole("heading", { name: "Actalog" })).toBeVisible();
  expect(init).toHaveBeenCalledExactlyOnceWith(config.apiKey, config.options);
});

test("the root renders without analytics when the loader has no configuration", () => {
  vi.spyOn(Route, "useLoaderData").mockReturnValue(null);
  const init = vi.spyOn(posthog, "init").mockReturnValue(posthog);

  renderComponent(<RootComponent />);

  expect(screen.getByRole("heading", { name: "Actalog" })).toBeVisible();
  expect(init).not.toHaveBeenCalled();
});
