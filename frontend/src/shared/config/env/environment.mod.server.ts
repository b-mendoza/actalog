import * as z from "zod";

const REQUIRED_LENGTH = 1;
const BACKEND_URL_ERROR =
  "BACKEND_URL is required. Set it to the backend service URL.";
const POSTHOG_PROJECT_TOKEN_ERROR =
  "POSTHOG_PROJECT_TOKEN is required. Set it to the PostHog project token.";
const POSTHOG_DEBUG_ERROR =
  "POSTHOG_DEBUG is required. Set it to true or false.";
const VERCEL_ENV_ERROR =
  "VERCEL_ENV is required. Set it to the deployment environment name.";
const CONTACT_URL_ERROR =
  "CONTACT_URL is required. Set it to an HTTPS URL or a mailto link with a valid email address.";
const EARLY_ACCESS_ENDPOINT_ERROR =
  "EARLY_ACCESS_ENDPOINT is required. Set it to the early access storage URL.";
const SITE_URL_ERROR = "SITE_URL is required. Set it to the public site URL.";
const PRIVACY_CONTACT_EMAIL_ERROR =
  "PRIVACY_CONTACT_EMAIL is required. Set it to a valid email address for removal requests.";
const NODE_ENV_ERROR =
  "NODE_ENV is required. Set it to development, production, or test.";

const contactUrlSchema = z.union(
  [
    z.url({ protocol: /^https$/v, error: CONTACT_URL_ERROR }),
    z.templateLiteral(["mailto:", z.email()], { error: CONTACT_URL_ERROR }),
  ],
  { error: CONTACT_URL_ERROR },
);

const posthogProjectTokenSchema = z
  .string({ error: POSTHOG_PROJECT_TOKEN_ERROR })
  .trim()
  .min(REQUIRED_LENGTH, { error: POSTHOG_PROJECT_TOKEN_ERROR });

const posthogDebugSchema = z
  .string({ error: POSTHOG_DEBUG_ERROR })
  .trim()
  .pipe(z.enum(["true", "false"], { error: POSTHOG_DEBUG_ERROR }))
  .transform((value) => value === "true");

const sharedEnvironmentShape = {
  BACKEND_URL: z
    .string({ error: BACKEND_URL_ERROR })
    .trim()
    .pipe(z.httpUrl({ error: BACKEND_URL_ERROR }))
    .transform((url) => new URL(url)),
  VERCEL_ENV: z
    .string({ error: VERCEL_ENV_ERROR })
    .trim()
    .min(REQUIRED_LENGTH, { error: VERCEL_ENV_ERROR }),
  CONTACT_URL: z
    .string({ error: CONTACT_URL_ERROR })
    .trim()
    .pipe(contactUrlSchema),
  EARLY_ACCESS_ENDPOINT: z
    .string({ error: EARLY_ACCESS_ENDPOINT_ERROR })
    .trim()
    .pipe(z.httpUrl({ error: EARLY_ACCESS_ENDPOINT_ERROR })),
  SITE_URL: z
    .string({ error: SITE_URL_ERROR })
    .trim()
    .pipe(z.httpUrl({ error: SITE_URL_ERROR }))
    .transform((value) => new URL(value).origin),
  PRIVACY_CONTACT_EMAIL: z
    .string({ error: PRIVACY_CONTACT_EMAIL_ERROR })
    .trim()
    .pipe(z.email({ error: PRIVACY_CONTACT_EMAIL_ERROR })),
};

// Deployed builds and tests send analytics, so they need the PostHog values.
const deployedEnvironmentSchema = z.object({
  ...sharedEnvironmentShape,
  NODE_ENV: z.enum(["production", "test"], { error: NODE_ENV_ERROR }),
  POSTHOG_PROJECT_TOKEN: posthogProjectTokenSchema,
  POSTHOG_DEBUG: posthogDebugSchema,
});

// Local development sends no analytics, so its object has no PostHog values.
const developmentEnvironmentSchema = z.object({
  ...sharedEnvironmentShape,
  NODE_ENV: z.literal("development", { error: NODE_ENV_ERROR }),
});

export const environmentSchema = z.discriminatedUnion(
  "NODE_ENV",
  [deployedEnvironmentSchema, developmentEnvironmentSchema],
  { error: NODE_ENV_ERROR },
);
