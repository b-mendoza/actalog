import posthog from "posthog-js";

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

export function trackLandingEvent(event: LandingEvent): void {
  posthog.capture(event.name, event.properties);
}
