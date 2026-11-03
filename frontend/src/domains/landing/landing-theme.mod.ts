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
  const stored = localStorage.getItem(THEME_STORAGE_KEY);
  if (isThemeName(stored)) {
    return stored;
  }
  return null;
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

function readServerTheme(): ThemeName {
  return "light";
}

export function writeTheme(theme: ThemeName): void {
  localStorage.setItem(THEME_STORAGE_KEY, theme);
  document.documentElement.dataset["theme"] = theme;
  dispatchEvent(new Event(THEME_CHANGE_EVENT));
}

function subscribeTheme(onStoreChange: () => void): () => void {
  const media = matchMedia("(prefers-color-scheme: dark)");
  media.addEventListener("change", onStoreChange);
  addEventListener(THEME_CHANGE_EVENT, onStoreChange);
  addEventListener("storage", onStoreChange);
  return () => {
    media.removeEventListener("change", onStoreChange);
    removeEventListener(THEME_CHANGE_EVENT, onStoreChange);
    removeEventListener("storage", onStoreChange);
  };
}

export function useThemePreference(): {
  onToggleTheme: () => void;
  theme: ThemeName;
} {
  const theme = useSyncExternalStore(
    subscribeTheme,
    readResolvedTheme,
    readServerTheme,
  );

  const onToggleTheme = (): void => {
    writeTheme(theme === "dark" ? "light" : "dark");
  };

  return { onToggleTheme, theme };
}
