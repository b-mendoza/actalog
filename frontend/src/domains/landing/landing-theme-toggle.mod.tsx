import { For } from "solid-js";

import { trackLandingEvent } from "#/domains/landing/landing-analytics.mod";

const THEME_CHOICES = [
  { theme: "light", label: "Light" },
  { theme: "dark", label: "Dark" },
] as const;

export function LandingThemeToggle() {
  return (
    <fieldset class="flex gap-2">
      <legend class="sr-only">Theme</legend>
      <For each={THEME_CHOICES}>
        {(choice) => (
          <label class="border-actalog-input-border inline-flex min-h-11 min-w-11 cursor-pointer items-center gap-2 rounded-[6px] border px-3 text-[length:0.875rem] leading-[1.43] font-medium">
            <input
              class="theme-controller landing-focusable"
              name="theme"
              type="radio"
              value={choice.theme}
              onChange={() => {
                trackLandingEvent("theme_changed", { theme: choice.theme });
              }}
            />
            {choice.label}
          </label>
        )}
      </For>
    </fieldset>
  );
}
