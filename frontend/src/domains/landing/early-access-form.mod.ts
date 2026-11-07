import * as z from "zod";

import type { LandingFormFramework } from "#/domains/landing/landing-analytics.mod";

export const EMAIL_MAX_LENGTH = 254;
export const FRAMEWORK_MAX_LENGTH = 120;
export const INCIDENT_MAX_LENGTH = 2000;

const REQUIRED_FIELD_MIN_LENGTH = 1;
const emailSchema = z
  .email({
    error:
      "That email looks off. Check it and try again. Example: name@company.com",
  })
  .or(z.literal(""))
  .check(
    z.minLength(REQUIRED_FIELD_MIN_LENGTH, {
      error: "Enter an email address.",
    }),
    z.maxLength(EMAIL_MAX_LENGTH, {
      error: `Use an email address with ${EMAIL_MAX_LENGTH} characters or fewer.`,
    }),
  );
const frameworkSchema = z
  .string()
  .trim()
  .max(FRAMEWORK_MAX_LENGTH, {
    error: `Use a framework name with ${FRAMEWORK_MAX_LENGTH} characters or fewer.`,
  });
const incidentSchema = z
  .string()
  .trim()
  .max(INCIDENT_MAX_LENGTH, {
    error: `Use an incident description with ${INCIDENT_MAX_LENGTH} characters or fewer.`,
  });

export const designPartnerFormSchema = z.object({
  email: emailSchema,
  form: z.literal("design_partner"),
  framework: frameworkSchema.min(REQUIRED_FIELD_MIN_LENGTH, {
    error: "Say which agent or framework you use.",
  }),
  companyWebsite: z.string().trim(),
  incident: incidentSchema.min(REQUIRED_FIELD_MIN_LENGTH, {
    error: "Describe the last agent mistake that cost you time.",
  }),
});

export const waitlistFormSchema = z.object({
  email: emailSchema,
  form: z.literal("waitlist"),
  framework: frameworkSchema,
  companyWebsite: z.string().trim(),
});

const COMPANY_WEBSITE_MAX_LENGTH = 0;
const companyWebsiteSchema = z.string().trim().max(COMPANY_WEBSITE_MAX_LENGTH, {
  error: "The company website field must stay empty.",
});
export const earlyAccessInputSchema = z.discriminatedUnion("form", [
  designPartnerFormSchema.extend({ companyWebsite: companyWebsiteSchema }),
  waitlistFormSchema.extend({ companyWebsite: companyWebsiteSchema }),
]);

export type EarlyAccessInput = z.input<typeof earlyAccessInputSchema>;

export function toFrameworkProperty(value: string): LandingFormFramework {
  const normalized = value.toLowerCase();
  if (normalized === "") {
    return "none";
  }
  if (normalized === "claude code") {
    return "claude_code";
  }
  if (normalized === "cursor") {
    return "cursor";
  }
  if (normalized === "codex") {
    return "codex";
  }
  if (normalized === "langgraph") {
    return "langgraph";
  }
  return "other";
}
