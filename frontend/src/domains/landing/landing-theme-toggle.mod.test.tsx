import { screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";

import { THEME_LABEL } from "#/domains/landing/landing-labels.mod";
import {
  THEME_STORAGE_KEY,
  writeTheme,
} from "#/domains/landing/landing-theme.mod";
import { LandingThemeToggle } from "#/domains/landing/landing-theme-toggle.mod";
import { renderComponent } from "#/tests/utils/renderers/renderers.mod";

afterEach(() => {
  localStorage.removeItem(THEME_STORAGE_KEY);
  delete document.documentElement.dataset["theme"];
});

test("the theme toggle writes the opposite stored theme", async () => {
  writeTheme("light");
  const { user } = renderComponent(<LandingThemeToggle />);

  await user.click(screen.getByRole("button", { name: THEME_LABEL }));

  expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");
  expect(document.documentElement.dataset["theme"]).toBe("dark");
  expect(screen.getByRole("button", { name: THEME_LABEL })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(screen.getByRole("button", { name: THEME_LABEL })).toHaveTextContent(
    THEME_LABEL,
  );
});
