import * as z from "zod";

import type { EarlyAccessRecord } from "#/domains/landing/early-access-store.mod.server";

const EMAIL_MAX_LENGTH = 254;
const FRAMEWORK_MAX_LENGTH = 120;
const HONEYPOT_MAX_LENGTH = 200;
const INCIDENT_MAX_LENGTH = 2000;

const earlyAccessInputSchema = z
  .object({
    email: z
      .email({
        error:
          "The email value must be a valid email address. Enter a work email such as name@company.com.",
      })
      .max(EMAIL_MAX_LENGTH, {
        error:
          "The email value must be 254 characters or fewer. Shorten the email and try again.",
      }),
    form: z.enum(["design_partner", "waitlist"], {
      error:
        "The form value must be design_partner or waitlist. Submit from the waitlist or design-partner form.",
    }),
    framework: z.string().trim().max(FRAMEWORK_MAX_LENGTH, {
      error:
        "The framework value must be 120 characters or fewer. Shorten the stack name and try again.",
    }),
    honeypot: z.string().trim().max(HONEYPOT_MAX_LENGTH, {
      error:
        "The company website field must be empty or 200 characters or fewer.",
    }),
    incident: z.string().trim().max(INCIDENT_MAX_LENGTH, {
      error:
        "The incident value must be 2000 characters or fewer. Shorten the description and try again.",
    }),
  })
  .refine((value) => value.honeypot === "", {
    error: "The company website field must stay empty.",
  });

export function parseEarlyAccessInput(data: unknown): EarlyAccessRecord | null {
  const parsed = earlyAccessInputSchema.safeParse(data);
  if (!parsed.success) {
    return null;
  }
  const { email, form, framework, incident } = parsed.data;
  return { email, form, framework, incident };
}
