import { afterEach, expect, test } from "vitest";

import {
  readResolvedTheme,
  readStoredTheme,
  THEME_BOOTSTRAP_SCRIPT,
  THEME_STORAGE_KEY,
  writeTheme,
} from "#/domains/landing/landing-theme.mod";

afterEach(() => {
  localStorage.removeItem(THEME_STORAGE_KEY);
  delete document.documentElement.dataset["theme"];
});

test("a stored theme wins over the system preference", () => {
  localStorage.setItem(THEME_STORAGE_KEY, "light");
  expect(readStoredTheme()).toBe("light");
  expect(readResolvedTheme()).toBe("light");
});

test("writeTheme stores the choice and marks the document", () => {
  writeTheme("dark");
  expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");
  expect(document.documentElement.dataset["theme"]).toBe("dark");
});

test("the bootstrap script follows a stored theme or the system setting", () => {
  expect(THEME_BOOTSTRAP_SCRIPT).toContain(THEME_STORAGE_KEY);
  expect(THEME_BOOTSTRAP_SCRIPT).toContain("prefers-color-scheme: dark");
});
