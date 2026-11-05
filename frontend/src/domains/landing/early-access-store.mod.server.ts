import { ResultAsync } from "neverthrow";
import * as z from "zod";

import type { EarlyAccessResult } from "#/domains/landing/early-access.mod";
import {
  EMAIL_MAX_LENGTH,
  FRAMEWORK_MAX_LENGTH,
  INCIDENT_MAX_LENGTH,
} from "#/domains/landing/early-access-form.mod";
import {
  FRAMEWORK_EMPTY_ERROR,
  LAST_INCIDENT_EMPTY_ERROR,
} from "#/domains/landing/landing-labels.mod";
import { getAppBindings } from "#/shared/middlewares/app-bindings/app-bindings.mod";

const HONEYPOT_MAX_LENGTH = 200;
const REQUIRED_FIELD_MIN_LENGTH = 1;
const earlyAccessEmailSchema = z
  .email({
    error:
      "The email value must be a valid email address. Enter a work email such as name@company.com.",
  })
  .max(EMAIL_MAX_LENGTH, {
    error: `The email value must be ${EMAIL_MAX_LENGTH} characters or fewer. Shorten the email and try again.`,
  });
const earlyAccessFrameworkSchema = z
  .string()
  .trim()
  .max(FRAMEWORK_MAX_LENGTH, {
    error: `The framework value must be ${FRAMEWORK_MAX_LENGTH} characters or fewer. Shorten the stack name and try again.`,
  });
const earlyAccessIncidentSchema = z
  .string()
  .trim()
  .max(INCIDENT_MAX_LENGTH, {
    error: `The incident value must be ${INCIDENT_MAX_LENGTH} characters or fewer. Shorten the description and try again.`,
  });
const designPartnerFrameworkSchema = earlyAccessFrameworkSchema.min(
  REQUIRED_FIELD_MIN_LENGTH,
  { error: FRAMEWORK_EMPTY_ERROR },
);
const designPartnerIncidentSchema = earlyAccessIncidentSchema.min(
  REQUIRED_FIELD_MIN_LENGTH,
  { error: LAST_INCIDENT_EMPTY_ERROR },
);
const honeypotSchema = z.string().trim().max(HONEYPOT_MAX_LENGTH, {
  error: "The company website field must be empty or 200 characters or fewer.",
});

const earlyAccessInputSchema = z
  .discriminatedUnion(
    "form",
    [
      z.object({
        email: earlyAccessEmailSchema,
        form: z.literal("design_partner"),
        framework: designPartnerFrameworkSchema,
        honeypot: honeypotSchema,
        incident: designPartnerIncidentSchema,
      }),
      z.object({
        email: earlyAccessEmailSchema,
        form: z.literal("waitlist"),
        framework: earlyAccessFrameworkSchema,
        honeypot: honeypotSchema,
        incident: earlyAccessIncidentSchema,
      }),
    ],
    {
      error:
        "The form value must be design_partner or waitlist. Submit from the waitlist or design-partner form.",
    },
  )
  .refine((value) => value.honeypot === "", {
    error: "The company website field must stay empty.",
  });

export type EarlyAccessInput = z.input<typeof earlyAccessInputSchema>;

const STORE_TIMEOUT_MS = 5000;

export async function saveEarlyAccess(
  data: unknown,
): Promise<EarlyAccessResult> {
  const parsed = earlyAccessInputSchema.safeParse(data);
  if (!parsed.success) {
    return { reason: "invalid", stored: false };
  }
  const { email, form, framework, incident } = parsed.data;
  const record = { email, form, framework, incident };
  const { earlyAccessEndpoint } = getAppBindings();
  if (earlyAccessEndpoint === "") {
    return { reason: "unavailable", stored: false };
  }
  const responseResult = await ResultAsync.fromPromise(
    fetch(earlyAccessEndpoint, {
      body: JSON.stringify(record),
      headers: {
        "content-type": "application/json",
      },
      method: "POST",
      signal: AbortSignal.timeout(STORE_TIMEOUT_MS),
    }),
    (cause: unknown) => cause,
  );
  if (responseResult.isErr()) {
    return { reason: "network", stored: false };
  }
  if (!responseResult.value.ok) {
    return { reason: "server", stored: false };
  }
  return { stored: true };
}
