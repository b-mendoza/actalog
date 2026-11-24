import type { PostHogConfig } from "posthog-js";

import { getAppBindings } from "#/shared/middlewares/app-bindings/app-bindings.mod";

export const POSTHOG_UI_HOST = "https://us.posthog.com";

const POSTHOG_BROWSER_OPTIONS = {
  defaults: "2026-08-30",
  api_host: "/relay",
  ui_host: POSTHOG_UI_HOST,
  capture_exceptions: true,
  capture_performance: { web_vitals: true },
  disable_session_recording: true,
  person_profiles: "identified_only",
} satisfies Partial<PostHogConfig>;

export const getPostHogBrowserConfig = () => {
  const { environment } = getAppBindings();
  if (environment.NODE_ENV === "development") {
    return null;
  }

  return {
    apiKey: environment.POSTHOG_PROJECT_TOKEN,
    options: structuredClone(POSTHOG_BROWSER_OPTIONS),
  };
};
