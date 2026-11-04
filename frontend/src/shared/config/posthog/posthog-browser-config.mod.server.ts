import type { PostHogConfig } from "posthog-js";

import { HERO_VARIANT } from "#/domains/landing/landing-labels.mod";
import {
  readAuthorizedLandingHost,
  shouldCaptureLandingAnalytics,
} from "#/domains/landing/landing-site-environment.mod";
import { getAppBindings } from "#/shared/middlewares/app-bindings/app-bindings.mod";

export type LandingBrowserAnalyticsConfig = ReturnType<
  typeof getPostHogBrowserConfig
>;

// The PostHog app host for the US Cloud /relay rewrites in vercel.json. A move
// to EU Cloud must change this constant and those rewrites together.
export const POSTHOG_UI_HOST = "https://us.posthog.com";

export function getPostHogBrowserConfig() {
  const {
    captureNonProduction,
    posthogDebug,
    posthogProjectToken,
    siteEnvironment,
    siteUrl,
  } = getAppBindings();
  const shouldCapture = shouldCaptureLandingAnalytics({
    captureNonProduction,
    projectToken: posthogProjectToken,
    siteEnvironment,
  });

  return {
    apiKey: shouldCapture ? posthogProjectToken : "",
    authorizedHost: readAuthorizedLandingHost(siteUrl),
    debug: posthogDebug,
    heroVariant: HERO_VARIANT,
    options: {
      api_host: "/relay",
      autocapture: false,
      capture_exceptions: false,
      capture_pageleave: false,
      capture_pageview: false,
      capture_performance: { web_vitals: true, web_vitals_attribution: false },
      cookieless_mode: "always",
      custom_personal_data_properties: ["email"],
      debug: posthogDebug,
      defaults: "2026-08-30",
      disable_external_dependency_loading: true,
      disable_session_recording: true,
      mask_personal_data_properties: true,
      opt_out_useragent_filter: posthogDebug,
      person_profiles: "never",
      ui_host: POSTHOG_UI_HOST,
    } satisfies Partial<PostHogConfig>,
    siteEnvironment,
  };
}
