import * as Effect from "effect/Effect";
import type { PostHogConfig } from "posthog-js";

import { EnvironmentService } from "#/shared/config/env/environment.mod.server";
import type { RequestRuntime } from "#/shared/libs/effect/request-runtime.mod.server";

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

export async function getPostHogBrowserConfig(runtime: RequestRuntime) {
  return runtime.run(
    "analytics.config",
    Effect.map(EnvironmentService, (environment) =>
      environment.NODE_ENV === "development"
        ? null
        : {
            apiKey: environment.POSTHOG_PROJECT_TOKEN,
            options: POSTHOG_BROWSER_OPTIONS,
          },
    ),
  );
}
