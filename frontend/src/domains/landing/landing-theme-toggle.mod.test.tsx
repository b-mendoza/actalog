import { act, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";

import { THEME_LABEL } from "#/domains/landing/landing-labels.mod";
import {
  THEME_STORAGE_KEY,
  writeTheme,
} from "#/domains/landing/landing-theme.mod";
import { LandingThemeToggle } from "#/domains/landing/landing-theme-toggle.mod";
import { renderComponent } from "#/tests/utils/renderers/renderers.mod";

afterEach(() => {
  vi.unstubAllGlobals();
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

test("a theme change in another tab updates the page and the toggle", () => {
  writeTheme("light");
  renderComponent(<LandingThemeToggle />);

  act(() => {
    localStorage.setItem(THEME_STORAGE_KEY, "dark");
    dispatchEvent(new StorageEvent("storage", { key: THEME_STORAGE_KEY }));
  });

  expect(document.documentElement.dataset["theme"]).toBe("dark");
  expect(screen.getByRole("button", { name: THEME_LABEL })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

test("a system theme change updates the page and the toggle", () => {
  const systemTheme = Object.assign(new EventTarget(), { matches: false });
  vi.stubGlobal("matchMedia", () => systemTheme);
  document.documentElement.dataset["theme"] = "light";
  renderComponent(<LandingThemeToggle />);

  act(() => {
    systemTheme.matches = true;
    systemTheme.dispatchEvent(new Event("change"));
  });

  expect(document.documentElement.dataset["theme"]).toBe("dark");
  expect(screen.getByRole("button", { name: THEME_LABEL })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

test("a system theme change keeps a stored choice", () => {
  const systemTheme = Object.assign(new EventTarget(), { matches: false });
  vi.stubGlobal("matchMedia", () => systemTheme);
  writeTheme("light");
  renderComponent(<LandingThemeToggle />);

  act(() => {
    systemTheme.matches = true;
    systemTheme.dispatchEvent(new Event("change"));
  });

  expect(document.documentElement.dataset["theme"]).toBe("light");
  expect(screen.getByRole("button", { name: THEME_LABEL })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
});
