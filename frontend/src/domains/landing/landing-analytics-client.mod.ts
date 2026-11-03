import type { BeforeSendFn, CaptureResult, PostHog } from "posthog-js";

import type { LandingAnalyticsSink } from "#/domains/landing/landing-analytics.mod";
import {
  areLandingEventPropertiesSafe,
  configureLandingAnalytics,
  writeLandingAnalyticsDebug,
} from "#/domains/landing/landing-analytics.mod";
import { isAuthorizedLandingPageUrl } from "#/domains/landing/landing-site-environment.mod";
import type { LandingBrowserAnalyticsConfig } from "#/shared/config/posthog/landing-browser-analytics-config.mod";
import { setPostHogBrowserInstance } from "#/shared/config/posthog/posthog-browser-instance.mod";

const captureGuard = {
  authorizedHost: "",
};

export function resetLandingCaptureGuard(): void {
  captureGuard.authorizedHost = "";
}

export async function startLandingPostHog(
  config: LandingBrowserAnalyticsConfig,
): Promise<void> {
  captureGuard.authorizedHost = config.authorizedHost;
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
      ...config.options,
      before_send: sanitizeLandingCapture,
    });
    posthog.register({
      hero_variant: config.heroVariant,
      site_env: config.siteEnvironment,
    });
    setPostHogBrowserInstance(posthog);
    configureLandingAnalytics({
      debug: config.debug,
      debugWrite: config.debug ? writeLandingAnalyticsDebug : null,
      projectToken: config.apiKey,
      sink: createPostHogSink(posthog),
    });
  } catch (error: unknown) {
    disableLandingPostHog(config.debug);
    if (error instanceof Error) {
      setPostHogBrowserInstance(null);
    }
  }
}

export const sanitizeLandingCapture: BeforeSendFn = (captureResult) => {
  return sanitizeOneCapture(captureResult);
};

function disableLandingPostHog(isDebugEnabled: boolean): void {
  setPostHogBrowserInstance(null);
  configureLandingAnalytics({
    debug: isDebugEnabled,
    debugWrite: isDebugEnabled ? writeLandingAnalyticsDebug : null,
    projectToken: "",
    sink: null,
  });
}

function createPostHogSink(posthog: PostHog): LandingAnalyticsSink {
  return {
    capture(eventName, properties) {
      try {
        posthog.capture(eventName, properties);
      } catch (error: unknown) {
        if (error instanceof Error) {
          setPostHogBrowserInstance(posthog);
        }
      }
    },
  };
}

function sanitizeOneCapture(
  captureResult: CaptureResult,
): CaptureResult | null {
  if (!isPropertyRecord(captureResult.properties)) {
    return null;
  }
  const properties = buildSanitizedProperties(captureResult.properties);
  return readAuthorizedCapture({ ...captureResult, properties }, properties);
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

function readAuthorizedCapture(
  captureResult: CaptureResult,
  properties: Record<string, unknown>,
): CaptureResult | null {
  const currentUrl = properties["$current_url"];
  if (
    typeof currentUrl === "string" &&
    !isAuthorizedLandingPageUrl(currentUrl, captureGuard.authorizedHost)
  ) {
    return null;
  }
  if (!areCapturePropertiesSafe(properties)) {
    return null;
  }
  return captureResult;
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
