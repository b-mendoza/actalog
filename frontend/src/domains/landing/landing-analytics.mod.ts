export const SCROLL_DEPTH_QUARTER = 25;
export const SCROLL_DEPTH_HALF = 50;
export const SCROLL_DEPTH_THREE_QUARTERS = 75;
export const SCROLL_DEPTH_END = 100;

export const LANDING_EVENT_NAMES = [
  "landing_viewed",
  "section_viewed",
  "scroll_depth",
  "cta_clicked",
  "form_started",
  "form_submitted",
  "form_error",
  "form_unavailable",
  "terminal_tab_changed",
  "faq_opened",
  "theme_changed",
  "outbound_link_clicked",
] as const;

export type LandingEventName = (typeof LANDING_EVENT_NAMES)[number];

export const LANDING_SECTION_IDS = [
  "audience",
  "comparison",
  "coverage",
  "cta",
  "faq",
  "founder",
  "hero",
  "how_it_works",
  "incident",
  "security",
] as const;
export const LANDING_CTA_IDS = [
  "primary_design_partner",
  "secondary_waitlist",
] as const;
export const LANDING_CTA_LOCATIONS = [
  "design_partner",
  "header",
  "hero",
] as const;
export const LANDING_OUTBOUND_IDS = [
  "claude_checkpoints",
  "founder_linkedin",
  "founder_x",
  "git",
  "keycard",
  "postgres_pitr",
  "register_replit",
  "replit_response",
  "rubrik_agent_cloud",
  "rubrik_agent_rewind",
  "rubrik_agent_rewind_announced",
] as const;
export const LANDING_OUTBOUND_LOCATIONS = [
  "audience",
  "comparison",
  "cta",
  "design_partner",
  "faq",
  "founder",
  "incident",
  "waitlist",
] as const;
export const LANDING_FAQ_IDS = [
  "agent_overhead",
  "framework_checkpoints",
  "git_enough",
  "one_person",
  "other_tools",
  "sent_email",
  "snapshot_location",
] as const;

export type LandingSectionId = (typeof LANDING_SECTION_IDS)[number];
type LandingCtaId = (typeof LANDING_CTA_IDS)[number];
type LandingCtaLocation = (typeof LANDING_CTA_LOCATIONS)[number];
type LandingFaqId = (typeof LANDING_FAQ_IDS)[number];
type LandingOutboundId = (typeof LANDING_OUTBOUND_IDS)[number];
type LandingOutboundLocation = (typeof LANDING_OUTBOUND_LOCATIONS)[number];

export type LandingScrollDepth =
  | typeof SCROLL_DEPTH_QUARTER
  | typeof SCROLL_DEPTH_HALF
  | typeof SCROLL_DEPTH_THREE_QUARTERS
  | typeof SCROLL_DEPTH_END;

type LandingFormId = "design_partner" | "waitlist";
export type LandingFormFramework =
  | "claude_code"
  | "codex"
  | "cursor"
  | "langgraph"
  | "none"
  | "other";
type LandingFormErrorType =
  | "empty_email"
  | "empty_framework"
  | "empty_incident"
  | "invalid_email"
  | "network"
  | "server"
  | "validation";
type LandingTerminalPanel = "record" | "terminal";

export type LandingEvent =
  | {
      name: "landing_viewed";
      properties: {
        hero_variant: string;
        referrer_host: string | null;
        site_env: string;
        utm_campaign: string | null;
        utm_content: string | null;
        utm_medium: string | null;
        utm_source: string | null;
      };
    }
  | {
      name: "section_viewed";
      properties: { section: LandingSectionId };
    }
  | {
      name: "scroll_depth";
      properties: { depth: LandingScrollDepth };
    }
  | {
      name: "cta_clicked";
      properties: { cta: LandingCtaId; location: LandingCtaLocation };
    }
  | {
      name: "form_started";
      properties: { form: LandingFormId };
    }
  | {
      name: "form_submitted";
      properties: { form: LandingFormId; framework: LandingFormFramework };
    }
  | {
      name: "form_error";
      properties: { error_type: LandingFormErrorType; form: LandingFormId };
    }
  | {
      name: "form_unavailable";
      properties: { form: LandingFormId };
    }
  | {
      name: "terminal_tab_changed";
      properties: { tab: LandingTerminalPanel };
    }
  | {
      name: "faq_opened";
      properties: { question_id: LandingFaqId };
    }
  | {
      name: "theme_changed";
      properties: { theme: "dark" | "light" };
    }
  | {
      name: "outbound_link_clicked";
      properties: {
        destination_host: string;
        link_id: LandingOutboundId;
        location: LandingOutboundLocation;
      };
    };

export interface LandingAnalyticsSink {
  capture: (
    eventName: LandingEventName,
    properties: Record<string, boolean | number | string | null>,
  ) => void;
}

export interface LandingAnalyticsConfig {
  debug: boolean;
  debugWrite:
    | ((
        eventName: LandingEventName,
        properties: LandingEvent["properties"],
      ) => void)
    | null;
  projectToken: string;
  sink: LandingAnalyticsSink | null;
}

const UTM_MAX_LENGTH = 64;
const AT_SIGN = "@";
const DOT = ".";
const EMAIL_LOCAL_MIN_INDEX = 1;
const BLOCKED_PROPERTY_KEYS = new Set([
  "email",
  "href",
  "message",
  "name",
  "question",
  "url",
  "value",
]);
const DEBUG_PREFIX = "[actalog-analytics]";

const landingAnalytics = {
  debug: false,
  debugWrite: null as LandingAnalyticsConfig["debugWrite"],
  phase: "off" as "off" | "pending" | "ready",
  pendingEvents: [] as LandingEvent[],
  projectToken: "",
  sink: null as LandingAnalyticsSink | null,
};

export function resetLandingAnalytics(): void {
  landingAnalytics.debug = false;
  landingAnalytics.debugWrite = null;
  landingAnalytics.phase = "off";
  landingAnalytics.pendingEvents.length = 0;
  landingAnalytics.projectToken = "";
  landingAnalytics.sink = null;
}

export function beginLandingAnalytics(): void {
  landingAnalytics.phase = "pending";
}

export function configureLandingAnalytics(
  config: LandingAnalyticsConfig,
): void {
  landingAnalytics.debug = config.debug;
  landingAnalytics.debugWrite = config.debugWrite;
  landingAnalytics.projectToken = config.projectToken;
  landingAnalytics.sink = config.sink;
  landingAnalytics.phase = "ready";
  const queued = [...landingAnalytics.pendingEvents];
  landingAnalytics.pendingEvents.length = 0;
  for (const event of queued) {
    sendLandingEvent(event);
  }
}

export function trackLandingEvent(event: LandingEvent): void {
  if (landingAnalytics.phase === "off") {
    return;
  }
  if (landingAnalytics.phase === "pending") {
    landingAnalytics.pendingEvents.push(event);
    return;
  }
  sendLandingEvent(event);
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

export function writeLandingAnalyticsDebug(
  eventName: LandingEventName,
  properties: LandingEvent["properties"],
): void {
  // eslint-disable-next-line no-console -- POSTHOG_DEBUG=true is the local analytics log switch.
  console.debug(DEBUG_PREFIX, eventName, properties);
}

export function areLandingEventPropertiesSafe(
  properties: Record<string, boolean | number | string | null>,
): boolean {
  for (const [key, value] of Object.entries(properties)) {
    if (BLOCKED_PROPERTY_KEYS.has(key)) {
      return false;
    }
    if (typeof value === "string" && hasEmailAddress(value)) {
      return false;
    }
  }
  return true;
}

function sendLandingEvent(event: LandingEvent): void {
  const { properties } = event;
  writeConfiguredDebug(event.name, properties);
  if (
    landingAnalytics.projectToken === "" ||
    landingAnalytics.sink == null ||
    !isKnownLandingEventName(event.name) ||
    !areLandingEventPropertiesSafe(properties)
  ) {
    return;
  }
  landingAnalytics.sink.capture(event.name, properties);
}

function isKnownLandingEventName(
  eventName: string,
): eventName is LandingEventName {
  for (const name of LANDING_EVENT_NAMES) {
    if (name === eventName) {
      return true;
    }
  }
  return false;
}

function writeConfiguredDebug(
  eventName: LandingEventName,
  properties: LandingEvent["properties"],
): void {
  if (!landingAnalytics.debug || landingAnalytics.debugWrite == null) {
    return;
  }
  landingAnalytics.debugWrite(eventName, properties);
}

function readUtmValue(value: string | null): string | null {
  if (value == null || value.trim() === "") {
    return null;
  }
  const normalized = value.trim().toLowerCase();
  if (
    normalized.length > UTM_MAX_LENGTH ||
    !isUtmToken(normalized) ||
    hasEmailAddress(normalized)
  ) {
    return null;
  }
  return normalized;
}

function hasEmailAddress(value: string): boolean {
  const atIndex = value.indexOf(AT_SIGN);
  if (atIndex < EMAIL_LOCAL_MIN_INDEX) {
    return false;
  }
  const dotIndex = value.indexOf(DOT, atIndex + EMAIL_LOCAL_MIN_INDEX);
  return dotIndex > atIndex && dotIndex < value.length - EMAIL_LOCAL_MIN_INDEX;
}

function isUtmToken(value: string): boolean {
  for (const character of value) {
    if (isUtmCharacter(character)) {
      continue;
    }
    return false;
  }
  return value !== "";
}

function isUtmCharacter(character: string): boolean {
  return (
    (character >= "a" && character <= "z") ||
    (character >= "0" && character <= "9") ||
    character === DOT ||
    character === "_" ||
    character === "-"
  );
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
