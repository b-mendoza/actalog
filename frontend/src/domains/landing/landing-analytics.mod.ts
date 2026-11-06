export const SCROLL_DEPTH_QUARTER = 25;
export const SCROLL_DEPTH_HALF = 50;
export const SCROLL_DEPTH_THREE_QUARTERS = 75;
export const SCROLL_DEPTH_END = 100;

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
export const LANDING_CTA_LOCATIONS = ["header", "hero"] as const;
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
  "faq",
  "founder",
  "incident",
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

type LandingEventName = LandingEvent["name"];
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

export interface LandingEventProperties {
  landing_viewed: {
    hero_variant: "control";
    referrer_host: string | null;
    site_env: string;
    utm_campaign: string | null;
    utm_content: string | null;
    utm_medium: string | null;
    utm_source: string | null;
  };
  section_viewed: { section: LandingSectionId };
  scroll_depth: { depth: LandingScrollDepth };
  cta_clicked: { cta: LandingCtaId; location: LandingCtaLocation };
  form_started: { form: LandingFormId };
  form_submitted: { form: LandingFormId; framework: LandingFormFramework };
  form_error: { error_type: LandingFormErrorType; form: LandingFormId };
  terminal_tab_changed: { tab: LandingTerminalPanel };
  faq_opened: { question_id: LandingFaqId };
  theme_changed: { theme: "dark" | "light" };
  outbound_link_clicked: {
    destination_host: string;
    link_id: LandingOutboundId;
    location: LandingOutboundLocation;
  };
}

export type LandingEvent = {
  [Name in keyof LandingEventProperties]: {
    name: Name;
    properties: LandingEventProperties[Name];
  };
}[keyof LandingEventProperties];

export interface LandingAnalyticsConfig {
  capture:
    | ((
        eventName: LandingEventName,
        properties: Record<string, boolean | number | string | null>,
      ) => void)
    | null;
  debug: boolean;
}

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
  capture: null as LandingAnalyticsConfig["capture"],
  debug: false,
  pendingEvents: null as LandingEvent[] | null,
};

export function resetLandingAnalytics(): void {
  landingAnalytics.capture = null;
  landingAnalytics.debug = false;
  landingAnalytics.pendingEvents = null;
}

export function beginLandingAnalytics(): void {
  landingAnalytics.pendingEvents = [];
}

export function configureLandingAnalytics(
  config: LandingAnalyticsConfig,
): void {
  const queued = landingAnalytics.pendingEvents ?? [];
  landingAnalytics.pendingEvents = null;
  landingAnalytics.debug = config.debug;
  landingAnalytics.capture = config.capture;
  for (const event of queued) {
    sendLandingEvent(event);
  }
}

export function trackLandingEvent(event: LandingEvent): void {
  if (landingAnalytics.pendingEvents != null) {
    landingAnalytics.pendingEvents.push(event);
    return;
  }
  sendLandingEvent(event);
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
  const { name, properties } = event;
  if (landingAnalytics.debug) {
    // eslint-disable-next-line no-console -- POSTHOG_DEBUG=true is the local analytics log switch.
    console.debug(DEBUG_PREFIX, name, properties);
  }
  if (
    landingAnalytics.capture != null &&
    areLandingEventPropertiesSafe(properties)
  ) {
    landingAnalytics.capture(name, properties);
  }
}

function hasEmailAddress(value: string): boolean {
  const atIndex = value.indexOf(AT_SIGN);
  if (atIndex < EMAIL_LOCAL_MIN_INDEX) {
    return false;
  }
  const dotIndex = value.indexOf(DOT, atIndex + EMAIL_LOCAL_MIN_INDEX);
  return dotIndex > atIndex && dotIndex < value.length - EMAIL_LOCAL_MIN_INDEX;
}
