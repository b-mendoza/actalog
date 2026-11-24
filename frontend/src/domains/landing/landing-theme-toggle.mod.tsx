import { trackLandingEvent } from "#/domains/landing/landing-analytics.mod";

const LIGHT_THEME_PROPERTIES = { theme: "light" } as const;
const DARK_THEME_PROPERTIES = { theme: "dark" } as const;

export function LandingThemeToggle() {
  return (
    <fieldset className="flex gap-2">
      <legend className="sr-only">Theme</legend>
      <label className="border-actalog-input-border inline-flex min-h-11 min-w-11 cursor-pointer items-center gap-2 rounded-[6px] border px-3 text-[length:0.875rem] leading-[1.43] font-medium">
        <input
          className="theme-controller landing-focusable"
          name="theme"
          type="radio"
          value="light"
          onChange={() => {
            trackLandingEvent("theme_changed", LIGHT_THEME_PROPERTIES);
          }}
        />
        Light
      </label>
      <label className="border-actalog-input-border inline-flex min-h-11 min-w-11 cursor-pointer items-center gap-2 rounded-[6px] border px-3 text-[length:0.875rem] leading-[1.43] font-medium">
        <input
          className="theme-controller landing-focusable"
          name="theme"
          type="radio"
          value="dark"
          onChange={() => {
            trackLandingEvent("theme_changed", DARK_THEME_PROPERTIES);
          }}
        />
        Dark
      </label>
    </fieldset>
  );
}
