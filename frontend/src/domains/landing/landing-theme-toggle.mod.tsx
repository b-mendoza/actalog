import { trackLandingEvent } from "#/domains/landing/landing-analytics.mod";

const THEME_CHOICES = [
  { theme: "light", label: "Light" },
  { theme: "dark", label: "Dark" },
] as const;

export function LandingThemeToggle() {
  return (
    <fieldset className="flex gap-2">
      <legend className="sr-only">Theme</legend>
      {THEME_CHOICES.map(({ theme, label }) => (
        <label
          key={theme}
          className="border-actalog-input-border inline-flex min-h-11 min-w-11 cursor-pointer items-center gap-2 rounded-[6px] border px-3 text-[length:0.875rem] leading-[1.43] font-medium"
        >
          <input
            className="theme-controller landing-focusable"
            name="theme"
            type="radio"
            value={theme}
            onChange={() => {
              trackLandingEvent("theme_changed", { theme });
            }}
          />
          {label}
        </label>
      ))}
    </fieldset>
  );
}
