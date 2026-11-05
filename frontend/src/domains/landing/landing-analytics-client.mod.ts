import type { BeforeSendFn } from "posthog-js";

import {
  areLandingEventPropertiesSafe,
  configureLandingAnalytics,
} from "#/domains/landing/landing-analytics.mod";
import type { LandingPageData } from "#/domains/landing/landing-page-data.mod.server";
import { posthogBrowser } from "#/shared/config/posthog/posthog-browser-instance.mod";

// The PostHog app host for the US Cloud /relay rewrites in vercel.json. A move
// to EU Cloud must change this constant and those rewrites together.
export const POSTHOG_UI_HOST = "https://us.posthog.com";

export async function startLandingPostHog(
  config: LandingPageData["analytics"],
): Promise<void> {
  if (config.apiKey === "") {
    disableLandingPostHog(config.debug);
    return;
  }
  if (
    config.authorizedHost !== "" &&
    location.hostname !== config.authorizedHost
  ) {
    disableLandingPostHog(config.debug);
    return;
  }

  try {
    await import("posthog-js/dist/web-vitals");
    const { default: posthog } = await import("posthog-js");
    posthog.init(config.apiKey, {
      api_host: "/relay",
      autocapture: false,
      before_send: sanitizeLandingCapture,
      capture_exceptions: false,
      capture_pageleave: false,
      capture_pageview: false,
      capture_performance: { web_vitals: true, web_vitals_attribution: false },
      cookieless_mode: "always",
      custom_personal_data_properties: ["email"],
      debug: config.debug,
      defaults: "2026-08-30",
      disable_external_dependency_loading: true,
      disable_session_recording: true,
      mask_personal_data_properties: true,
      opt_out_useragent_filter: config.debug,
      person_profiles: "never",
      ui_host: POSTHOG_UI_HOST,
    });
    posthog.register({
      hero_variant: config.heroVariant,
      site_env: config.siteEnvironment,
    });
    posthogBrowser.instance = posthog;
    configureLandingAnalytics({
      capture(eventName, properties) {
        try {
          posthog.capture(eventName, properties);
        } catch (error: unknown) {
          if (error instanceof Error) {
            posthogBrowser.instance = posthog;
          }
        }
      },
      debug: config.debug,
    });
  } catch (error: unknown) {
    disableLandingPostHog(config.debug);
    if (error instanceof Error) {
      posthogBrowser.instance = null;
    }
  }
}

export const sanitizeLandingCapture: BeforeSendFn = (captureResult) => {
  if (!isPropertyRecord(captureResult.properties)) {
    return null;
  }
  const properties = buildSanitizedProperties(captureResult.properties);
  if (!areCapturePropertiesSafe(properties)) {
    return null;
  }
  return { ...captureResult, properties };
};

function disableLandingPostHog(isDebugEnabled: boolean): void {
  posthogBrowser.instance = null;
  configureLandingAnalytics({
    capture: null,
    debug: isDebugEnabled,
  });
}

function buildSanitizedProperties(
  properties: Record<string, unknown>,
): Record<string, unknown> {
  const next: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(properties)) {
    if (key === "$ip" || key === "email") {
      continue;
    }
    next[key] = sanitizeUnknownValue(value);
  }
  return next;
}

function sanitizeUnknownValue(value: unknown): unknown {
  if (typeof value === "string") {
    return sanitizeStringValue(value);
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeUnknownValue(item));
  }
  if (isPropertyRecord(value)) {
    return buildSanitizedProperties(value);
  }
  return value;
}

function sanitizeStringValue(value: string): string {
  if (!isAbsoluteHttpUrl(value)) {
    return value;
  }
  return stripUrlQuery(value);
}

function isAbsoluteHttpUrl(value: string): boolean {
  return value.startsWith("https://") || value.startsWith("http://");
}

function areCapturePropertiesSafe(
  properties: Record<string, unknown>,
): boolean {
  const checked: Record<string, boolean | number | string | null> = {};
  for (const [key, value] of Object.entries(properties)) {
    if (value != null && typeof value === "object") {
      continue;
    }
    if (
      typeof value === "boolean" ||
      typeof value === "number" ||
      typeof value === "string"
    ) {
      checked[key] = value;
    }
  }
  return areLandingEventPropertiesSafe(checked);
}

function isPropertyRecord(value: unknown): value is Record<string, unknown> {
  return value != null && typeof value === "object" && !Array.isArray(value);
}

function stripUrlQuery(value: string): string {
  try {
    const url = new URL(value);
    return `${url.origin}${url.pathname}`;
  } catch (error: unknown) {
    if (error instanceof TypeError) {
      return value;
    }
    return value;
  }
}
