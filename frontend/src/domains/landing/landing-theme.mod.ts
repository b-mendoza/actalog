import { useSyncExternalStore } from "react";

export const THEME_STORAGE_KEY = "actalog-theme";
const THEME_CHANGE_EVENT = "actalog-theme-change";

export type ThemeName = "dark" | "light";

export const THEME_BOOTSTRAP_SCRIPT = `(() => {
  const key = "actalog-theme";
  let theme = "light";
  try {
    const stored = localStorage.getItem(key);
    if (stored === "light" || stored === "dark") {
      theme = stored;
    } else if (window.matchMedia("(prefers-color-scheme: dark)").matches) {
      theme = "dark";
    }
  } catch {
    theme = "light";
  }
  document.documentElement.setAttribute("data-theme", theme);
})();`;

function isThemeName(value: string | null): value is ThemeName {
  return value === "light" || value === "dark";
}

export function readStoredTheme(): ThemeName | null {
  // Blocked site data makes storage access throw a SecurityError
  // DOMException, as the bootstrap script expects.
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    if (isThemeName(stored)) {
      return stored;
    }
    return null;
  } catch (error: unknown) {
    if (error instanceof DOMException) {
      return null;
    }
    throw error;
  }
}

function readSystemTheme(): ThemeName {
  if (matchMedia("(prefers-color-scheme: dark)").matches) {
    return "dark";
  }
  return "light";
}

export function readResolvedTheme(): ThemeName {
  const stored = readStoredTheme();
  if (stored == null) {
    return readSystemTheme();
  }
  return stored;
}

// The rendered data-theme attribute is the snapshot, so the toggle state
// always matches the theme on screen.
function readRenderedTheme(): ThemeName {
  const rendered = document.documentElement.dataset["theme"] ?? null;
  if (isThemeName(rendered)) {
    return rendered;
  }
  return readResolvedTheme();
}

function readServerTheme(): ThemeName {
  return "light";
}

export function writeTheme(theme: ThemeName): void {
  document.documentElement.dataset["theme"] = theme;
  // Blocked or full storage throws a DOMException. The choice then lasts
  // for this page only.
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch (error: unknown) {
    if (!(error instanceof DOMException)) {
      throw error;
    }
  }
  dispatchEvent(new Event(THEME_CHANGE_EVENT));
}

function subscribeTheme(onStoreChange: () => void): () => void {
  const media = matchMedia("(prefers-color-scheme: dark)");
  // A system or cross-tab change updates the rendered theme first.
  const onThemeSourceChange = (): void => {
    document.documentElement.dataset["theme"] = readResolvedTheme();
    onStoreChange();
  };
  media.addEventListener("change", onThemeSourceChange);
  addEventListener(THEME_CHANGE_EVENT, onStoreChange);
  addEventListener("storage", onThemeSourceChange);
  return () => {
    media.removeEventListener("change", onThemeSourceChange);
    removeEventListener(THEME_CHANGE_EVENT, onStoreChange);
    removeEventListener("storage", onThemeSourceChange);
  };
}

export function useThemePreference(): {
  onToggleTheme: () => void;
  theme: ThemeName;
} {
  const theme = useSyncExternalStore(
    subscribeTheme,
    readRenderedTheme,
    readServerTheme,
  );

  const onToggleTheme = (): void => {
    writeTheme(theme === "dark" ? "light" : "dark");
  };

  return { onToggleTheme, theme };
}
