import * as Schema from "effect/Schema";

import type { LandingFormFramework } from "#/domains/landing/landing-analytics.mod";

export const EMAIL_MAX_LENGTH = 254;
export const FRAMEWORK_MAX_LENGTH = 120;
export const INCIDENT_MAX_LENGTH = 2000;
export const EMAIL_PATTERN =
  /^(?:[A-Za-z0-9_'+\-]+\.)*[A-Za-z0-9_'+\-]*[A-Za-z0-9_+\-]@(?:[A-Za-z0-9][A-Za-z0-9\-]*\.)+[A-Za-z]{2,}$/v;

const REQUIRED_FIELD_MIN_LENGTH = 1;
const COMPANY_WEBSITE_MAX_LENGTH = 0;

const emailSchema = Schema.String.check(
  Schema.isMinLength(REQUIRED_FIELD_MIN_LENGTH, {
    message: "Enter an email address.",
  }),
  Schema.isPattern(EMAIL_PATTERN, {
    message:
      "That email looks off. Check it and try again. Example: name@company.com",
  }),
  Schema.isMaxLength(EMAIL_MAX_LENGTH, {
    message: `Use an email address with ${EMAIL_MAX_LENGTH} characters or fewer.`,
  }),
);

const frameworkSchema = Schema.Trim.check(
  Schema.isMaxLength(FRAMEWORK_MAX_LENGTH, {
    message: `Use a framework name with ${FRAMEWORK_MAX_LENGTH} characters or fewer.`,
  }),
);

const incidentSchema = Schema.Trim.check(
  Schema.isMaxLength(INCIDENT_MAX_LENGTH, {
    message: `Use an incident description with ${INCIDENT_MAX_LENGTH} characters or fewer.`,
  }),
  Schema.isMinLength(REQUIRED_FIELD_MIN_LENGTH, {
    message: "Describe the last agent mistake that cost you time.",
  }),
);

export const designPartnerFormSchema = Schema.Struct({
  companyWebsite: Schema.Trim,
  email: emailSchema,
  form: Schema.Literal("design_partner"),
  framework: frameworkSchema.check(
    Schema.isMinLength(REQUIRED_FIELD_MIN_LENGTH, {
      message: "Say which agent or framework you use.",
    }),
  ),
  incident: incidentSchema,
});

export const waitlistFormSchema = Schema.Struct({
  companyWebsite: Schema.Trim,
  email: emailSchema,
  form: Schema.Literal("waitlist"),
  framework: frameworkSchema,
});

const companyWebsiteSchema = Schema.Trim.check(
  Schema.isMaxLength(COMPANY_WEBSITE_MAX_LENGTH, {
    message: "The company website field must stay empty.",
  }),
);

export const earlyAccessInputSchema = Schema.Union([
  Schema.Struct({
    ...designPartnerFormSchema.fields,
    companyWebsite: companyWebsiteSchema,
  }),
  Schema.Struct({
    ...waitlistFormSchema.fields,
    companyWebsite: companyWebsiteSchema,
  }),
]);

export type EarlyAccessInput = typeof earlyAccessInputSchema.Encoded;

const FRAMEWORK_PROPERTIES: ReadonlyMap<string, LandingFormFramework> = new Map(
  [
    ["", "none"],
    ["claude code", "claude_code"],
    ["cursor", "cursor"],
    ["codex", "codex"],
    ["langgraph", "langgraph"],
  ],
);

export function toFrameworkProperty(value: string): LandingFormFramework {
  return FRAMEWORK_PROPERTIES.get(value.toLowerCase()) ?? "other";
}
