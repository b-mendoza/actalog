export const PRODUCT_NAME = "Actalog";
export const PRIMARY_CTA_LABEL = "I want my agent to own it";
export const PRIMARY_CTA_X_LABEL = "Tell us on X you want this";
export const SECONDARY_CTA_LABEL = "Join the waitlist";
export const WAITLIST_SUBMIT_LABEL = "Tell me when it is ready";
export const SKIP_TO_CONTENT_LABEL = "Skip to content";
export const PRIMARY_NAV_LABEL = "Primary";
export const HOME_LINK_LABEL = "Actalog home";
export const THEME_LABEL = "Dark mode";
export const HERO_HEADING = "Let your agent own the real work.";
export const HERO_LEAD =
  "We're building a practice world as real as yours for each agent and each job. Actalog builds that world, the checks, and the locked record on its own. It changes when the job changes. The agent pays the bill there. Sends the message there. Deletes the files there. Nobody writes rules. Nobody watches. Nobody clicks approve. Trust first. Then let it finish. If it still goes wrong, we take it back where we can and keep a locked record of why.";
export const HERO_STATUS =
  "Early stage. The practice world is in design. We are looking for people who already let an agent act for them.";
export const FOOTER_STATUS = "Actalog is early stage.";
export const PAGE_UPDATED_LABEL = "Last updated 3 November 2026";
export const PAGE_UPDATED_DATETIME = "2026-11-03";
export const COVERAGE_LINK_LABEL = "Read what we cannot take back";
export const COVERAGE_NAV_LABEL = "What we cover";
export const HOW_IT_WORKS_NAV_LABEL = "How it works";
export const MAIN_ELEMENT_ID = "main";
export const MAIN_TAB_INDEX = -1;
export const TABLE_TAB_INDEX = 0;
export const WAITLIST_HEADING = "Get notified when it works with your stack";
export const DESIGN_PARTNER_HEADING = "Help shape it";
export const EMAIL_FIELD_LABEL = "Email (required)";
export const FRAMEWORK_FIELD_LABEL = "Which agent or framework do you use?";
export const FRAMEWORK_FIELD_OPTIONAL_LABEL =
  "Which agent or framework do you use? (optional)";
export const LAST_INCIDENT_FIELD_LABEL =
  "What was the last agent mistake that cost you time? (required)";
export const WAITLIST_PRIVACY_NOTICE =
  "Early access list. We store your email and stack name only to tell you when Actalog is ready for that stack. We do not sell this. We keep it until you ask us to delete it.";
export const DESIGN_PARTNER_OFFER =
  "A 30-minute conversation about your last agent incident. No cost. Early access when a build exists.";
export const DESIGN_PARTNER_PRIVACY_NOTICE =
  "We store your email, stack, and the incident you describe only to run the design-partner program. We do not sell this. We keep it until you ask us to delete it.";
const PRIVACY_REMOVAL_SOCIAL = "Write to us on X or LinkedIn to be removed.";
export const EARLY_ACCESS_STORED_STATUS =
  "Thanks. We stored this on the early access list.";
export const EARLY_ACCESS_UNAVAILABLE_STATUS =
  "Early access is not open yet. Reach us on X or LinkedIn.";
export const EARLY_ACCESS_SAVE_FAILED_STATUS =
  "We could not save that. Try again, or reach us on X or LinkedIn.";
export const EARLY_ACCESS_SUBMITTING_STATUS = "Sending…";
export const HONEYPOT_FIELD_LABEL = "Company website";
export const HONEYPOT_FIELD_NAME = "company_website";
export const WAITLIST_EMAIL_HINT = "Work email is fine.";
export const DESIGN_PARTNER_EMAIL_HINT =
  "We use this only to run the design-partner program.";
export const EMAIL_EMPTY_ERROR = "Enter an email address.";
export const EMAIL_INVALID_ERROR =
  "That email looks off. Check it and try again. Example: name@company.com";
export const FRAMEWORK_EMPTY_ERROR = "Say which agent or framework you use.";
export const LAST_INCIDENT_EMPTY_ERROR =
  "Describe the last agent mistake that cost you time.";
export const TERMINAL_CAPTION = "A made-up example, not a real run.";
export const SECURITY_NAV_LABEL = "Where your data goes";
export const TERMINAL_TAB_LABEL = "Practice run";
export const RECORD_TAB_LABEL = "What happened";
export const COMPARISON_REGION_LABEL = "What people do today";
export const COVERAGE_REGION_LABEL = "What the agent should own";
export const FOUNDER_NAME = "Bryan Mendoza";
export const FOUNDER_X_HREF = "https://x.com/beMendoza_";
export const FOUNDER_LINKEDIN_HREF = "https://linkedin.com/in/bemendoza";
export const FOUNDER_X_LABEL = "Bryan on X";
export const FOUNDER_LINKEDIN_LABEL = "Bryan on LinkedIn";
export const HERO_VARIANT = "control";
export const NOT_FOUND_HEADING = "Page not found";

export function readPrivacyRemovalLine(privacyContactEmail: string): string {
  if (privacyContactEmail === "") {
    return PRIVACY_REMOVAL_SOCIAL;
  }
  return `Write to ${privacyContactEmail} to be removed.`;
}

export function readPrivacyMailtoHref(
  privacyContactEmail: string,
): string | null {
  if (privacyContactEmail === "") {
    return null;
  }
  return `mailto:${privacyContactEmail}`;
}

export function readPrimaryCtaHref(contactUrl: string): string {
  if (contactUrl === "") {
    return FOUNDER_X_HREF;
  }
  return contactUrl;
}

export function readPrimaryCtaLabel(contactUrl: string): string {
  if (contactUrl === "") {
    return PRIMARY_CTA_X_LABEL;
  }
  return PRIMARY_CTA_LABEL;
}
