import { trackLandingEvent } from "#/domains/landing/landing-analytics.mod";

const THEME_CHOICES = [
  {
    icon: (
      <svg
        aria-hidden="true"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={1.6}
        viewBox="0 0 24 24"
      >
        <circle cx={12} cy={12} r={4} />
        <path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5" />
      </svg>
    ),
    label: "Light",
    theme: "light",
  },
  {
    icon: (
      <svg
        aria-hidden="true"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={1.6}
        viewBox="0 0 24 24"
      >
        <path d="M20.4 14.2A9 9 0 0 1 9.8 3.6a9 9 0 1 0 10.6 10.6Z" />
      </svg>
    ),
    label: "Dark",
    theme: "dark",
  },
] as const;

export function LandingThemeToggle() {
  return (
    <fieldset data-layout="theme">
      <legend className="sr-only">Theme</legend>
      {THEME_CHOICES.map(({ icon, label, theme }) => (
        <label key={theme} title={label}>
          <input
            name="theme"
            type="radio"
            value={theme}
            onChange={() => {
              trackLandingEvent("theme_changed", { theme });
            }}
          />
          {icon}
          <span className="sr-only">{label}</span>
        </label>
      ))}
    </fieldset>
  );
}
