import { afterEach, expect, test, vi } from "vitest";

import {
  readResolvedTheme,
  readStoredTheme,
  THEME_STORAGE_KEY,
  writeTheme,
} from "#/domains/landing/landing-theme.mod";

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.removeItem(THEME_STORAGE_KEY);
  delete document.documentElement.dataset["theme"];
});

test("a stored theme wins over the system preference", () => {
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  localStorage.setItem(THEME_STORAGE_KEY, "light");
  expect(readStoredTheme()).toBe("light");
  expect(readResolvedTheme()).toBe("light");
});

test("writeTheme stores the choice and marks the document", () => {
  writeTheme("dark");
  expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");
  expect(document.documentElement.dataset["theme"]).toBe("dark");
});

test("blocked storage reads as no stored theme", () => {
  vi.stubGlobal("localStorage", {
    getItem() {
      throw new DOMException("The operation is insecure.", "SecurityError");
    },
  });

  expect(readStoredTheme()).toBeNull();
});

test("blocked storage still marks the document and announces the change", () => {
  vi.stubGlobal("localStorage", {
    setItem() {
      throw new DOMException("The operation is insecure.", "SecurityError");
    },
  });
  const onThemeChange = vi.fn<() => void>();
  addEventListener("actalog-theme-change", onThemeChange);

  writeTheme("dark");

  removeEventListener("actalog-theme-change", onThemeChange);
  expect(document.documentElement.dataset["theme"]).toBe("dark");
  expect(onThemeChange).toHaveBeenCalledOnce();
});
