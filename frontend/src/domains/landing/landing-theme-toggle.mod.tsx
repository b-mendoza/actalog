import { trackLandingEvent } from "#/domains/landing/landing-analytics.mod";
import {
  useThemePreference,
  writeTheme,
} from "#/domains/landing/landing-theme.mod";

const THEME_LABEL = "Dark mode";

export function LandingThemeToggle() {
  const theme = useThemePreference();
  const nextTheme = theme === "dark" ? "light" : "dark";
  const isDark = theme === "dark";

  const onClick = (): void => {
    writeTheme(nextTheme);
    trackLandingEvent({
      name: "theme_changed",
      properties: { theme: nextTheme },
    });
  };

  return (
    <button
      aria-label={THEME_LABEL}
      aria-pressed={isDark}
      className="landing-focusable border-actalog-input-border inline-flex min-h-11 min-w-11 items-center justify-center rounded-[6px] border px-3 text-[length:0.875rem] leading-[1.43] font-medium"
      suppressHydrationWarning
      type="button"
      onClick={onClick}
    >
      {THEME_LABEL}
    </button>
  );
}
