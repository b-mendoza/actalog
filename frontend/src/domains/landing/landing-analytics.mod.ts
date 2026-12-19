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
  "timelines",
  "how_it_works",
  "incident",
  "security",
] as const;
export const LANDING_CTA_IDS = [
  "primary_design_partner",
  "secondary_waitlist",
] as const;
export const LANDING_CTA_LOCATIONS = ["header", "hero"] as const;

export type LandingSectionId = (typeof LANDING_SECTION_IDS)[number];
type LandingCtaId = (typeof LANDING_CTA_IDS)[number];
type LandingCtaLocation = (typeof LANDING_CTA_LOCATIONS)[number];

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
const TIMELINE_STEP_TASK = 1;
const TIMELINE_STEP_PROPOSAL = 2;
const TIMELINE_STEP_ACTION = 3;
const TIMELINE_STEP_OUTCOME = 4;

type LandingScenario = "git" | "production" | "staging" | "tests";
type LandingStep =
  | typeof TIMELINE_STEP_TASK
  | typeof TIMELINE_STEP_PROPOSAL
  | typeof TIMELINE_STEP_ACTION
  | typeof TIMELINE_STEP_OUTCOME;
type HeroVariant = "control" | "layers";

export interface LandingEventProperties {
  section_viewed: { section: LandingSectionId };
  scroll_depth: { depth: LandingScrollDepth };
  cta_clicked: { cta: LandingCtaId; location: LandingCtaLocation };
  form_started: { form: LandingFormId };
  form_submitted: { form: LandingFormId; framework: LandingFormFramework };
  form_error: { error_type: LandingFormErrorType; form: LandingFormId };
  theme_changed: { theme: "dark" | "light" };
  scenario_tab_changed: { scenario: LandingScenario };
  timeline_control_used: {
    action: "back" | "forward" | "pause" | "run" | "scrub";
    scenario: LandingScenario;
    step: LandingStep;
  };
  planned_log_opened: { scenario: LandingScenario };
  hero_graphic_exposed: {
    "$feature/landing-hero-graphic-v1": HeroVariant;
  };
}

export function trackLandingEvent<Name extends keyof LandingEventProperties>(
  name: Name,
  properties: LandingEventProperties[Name],
): void {
  posthog.capture(name, properties);
}
