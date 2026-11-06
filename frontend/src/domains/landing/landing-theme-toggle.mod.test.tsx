import { screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";

import type { LandingAnalyticsConfig } from "#/domains/landing/landing-analytics.mod";
import {
  configureLandingAnalytics,
  resetLandingAnalytics,
} from "#/domains/landing/landing-analytics.mod";
import { LandingThemeToggle } from "#/domains/landing/landing-theme-toggle.mod";
import { renderComponent } from "#/tests/utils/renderers/renderers.mod";

afterEach(() => {
  resetLandingAnalytics();
});

test("the Theme group starts with neither theme selected", () => {
  renderComponent(<LandingThemeToggle />);

  const group = screen.getByRole("group", { name: "Theme" });
  const light = within(group).getByRole("radio", { name: "Light" });
  const dark = within(group).getByRole("radio", { name: "Dark" });
  expect(light).toHaveAttribute("name", "theme");
  expect(light).toHaveAttribute("value", "light");
  expect(light).toHaveClass("theme-controller");
  expect(light).not.toBeChecked();
  expect(dark).toHaveAttribute("name", "theme");
  expect(dark).toHaveAttribute("value", "dark");
  expect(dark).toHaveClass("theme-controller");
  expect(dark).not.toBeChecked();
});

test("choosing Dark emits its theme change", async () => {
  const capture = vi.fn<NonNullable<LandingAnalyticsConfig["capture"]>>();
  configureLandingAnalytics({ capture, debug: false });
  const { user } = renderComponent(<LandingThemeToggle />);

  await user.click(screen.getByRole("radio", { name: "Dark" }));

  expect(screen.getByRole("radio", { name: "Dark" })).toBeChecked();
  expect(screen.getByRole("radio", { name: "Light" })).not.toBeChecked();
  expect(capture).toHaveBeenCalledExactlyOnceWith("theme_changed", {
    theme: "dark",
  });
});

test("choosing Light emits its theme change", async () => {
  const capture = vi.fn<NonNullable<LandingAnalyticsConfig["capture"]>>();
  configureLandingAnalytics({ capture, debug: false });
  const { user } = renderComponent(<LandingThemeToggle />);

  await user.click(screen.getByRole("radio", { name: "Light" }));

  expect(screen.getByRole("radio", { name: "Light" })).toBeChecked();
  expect(screen.getByRole("radio", { name: "Dark" })).not.toBeChecked();
  expect(capture).toHaveBeenCalledExactlyOnceWith("theme_changed", {
    theme: "light",
  });
});
