import type { BeforeSendFn } from "posthog-js";

import {
  areLandingEventPropertiesSafe,
  configureLandingAnalytics,
} from "#/domains/landing/landing-analytics.mod";
import type { LandingPageData } from "#/domains/landing/landing-page-data.mod.server";

// The PostHog app host for the US Cloud /relay rewrites in vercel.json. A move
// to EU Cloud must change this constant and those rewrites together.
export const POSTHOG_UI_HOST = "https://us.posthog.com";

const IDLE_TIMEOUT_MS = 2000;
const NEXT_TASK_MS = 0;
const UTM_MAX_LENGTH = 64;
const UTM_TOKEN = /^[a-z0-9_.\-]+$/v;

export function startLandingPostHog(
  config: LandingPageData["analytics"],
): () => void {
  const start = (): void => {
    void initializeLandingPostHog(config);
  };
  if (typeof requestIdleCallback === "function") {
    const idleId = requestIdleCallback(start, { timeout: IDLE_TIMEOUT_MS });
    return () => {
      cancelIdleCallback(idleId);
    };
  }
  const timeoutId = setTimeout(start, NEXT_TASK_MS);
  return () => {
    clearTimeout(timeoutId);
  };
}

async function initializeLandingPostHog(
  config: LandingPageData["analytics"],
): Promise<void> {
  if (
    config.siteEnvironment !== "production" ||
    location.hostname !== config.authorizedHost
  ) {
    disableLandingPostHog(config.debug);
    return;
  }

  try {
    await import("posthog-js/dist/web-vitals");
    const { default: posthog } = await import("posthog-js");
    posthog.init(config.apiKey, {
      advanced_disable_flags: true,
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
      save_campaign_params: false,
      ui_host: POSTHOG_UI_HOST,
    });
    posthog.register({
      hero_variant: "control",
      site_env: config.siteEnvironment,
    });
    configureLandingAnalytics({
      capture(eventName, properties) {
        try {
          posthog.capture(eventName, properties);
          // eslint-disable-next-line preserve-caught-error -- Analytics failures must never break the page.
        } catch {
          // Analytics failures must never break the page.
        }
      },
      debug: config.debug,
    });
    // eslint-disable-next-line preserve-caught-error -- A failed SDK start disables landing analytics.
  } catch {
    disableLandingPostHog(config.debug);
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
    return value.startsWith("https://") || value.startsWith("http://")
      ? stripUrlQuery(value)
      : value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeUnknownValue(item));
  }
  if (isPropertyRecord(value)) {
    return buildSanitizedProperties(value);
  }
  return value;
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

export function readLandingAttribution(
  search: string,
  referrer: string,
): {
  referrer_host: string | null;
  utm_campaign: string | null;
  utm_content: string | null;
  utm_medium: string | null;
  utm_source: string | null;
} {
  const parameters = new URLSearchParams(search);
  return {
    referrer_host: readReferrerHost(referrer),
    utm_campaign: readUtmValue(parameters.get("utm_campaign")),
    utm_content: readUtmValue(parameters.get("utm_content")),
    utm_medium: readUtmValue(parameters.get("utm_medium")),
    utm_source: readUtmValue(parameters.get("utm_source")),
  };
}

function readUtmValue(value: string | null): string | null {
  if (value == null || value.trim() === "") {
    return null;
  }
  const normalized = value.trim().toLowerCase();
  if (normalized.length > UTM_MAX_LENGTH || !UTM_TOKEN.test(normalized)) {
    return null;
  }
  return normalized;
}

function readReferrerHost(referrer: string): string | null {
  if (referrer === "") {
    return null;
  }
  try {
    return new URL(referrer).hostname;
  } catch (error: unknown) {
    if (error instanceof TypeError) {
      return null;
    }
    return null;
  }
}
