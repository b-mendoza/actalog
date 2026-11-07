import { screen, within } from "@testing-library/react";
import posthog from "posthog-js";
import { expect, test, vi } from "vitest";

import { LandingThemeToggle } from "#/domains/landing/landing-theme-toggle.mod";
import { renderComponent } from "#/tests/utils/renderers/renderers.mod";

test("theme choices start unchecked and each selection emits its theme change", async () => {
  const capture = vi
    .spyOn(posthog, "capture")
    .mockImplementation(vi.fn<typeof posthog.capture>());
  const { user } = renderComponent(<LandingThemeToggle />);
  const group = screen.getByRole("group", { name: "Theme" });
  const light = within(group).getByRole("radio", { name: "Light" });
  const dark = within(group).getByRole("radio", { name: "Dark" });
  expect(light).not.toBeChecked();
  expect(dark).not.toBeChecked();

  await user.click(dark);

  expect(dark).toBeChecked();
  expect(light).not.toBeChecked();
  expect(capture).toHaveBeenCalledExactlyOnceWith("theme_changed", {
    theme: "dark",
  });

  await user.click(light);

  expect(light).toBeChecked();
  expect(dark).not.toBeChecked();
  expect(capture.mock.calls).toStrictEqual([
    ["theme_changed", { theme: "dark" }],
    ["theme_changed", { theme: "light" }],
  ]);
});
