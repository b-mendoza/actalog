import * as z from "zod";

import { DEFAULT_POSTHOG_HOST } from "#/domains/landing/landing-site-environment.mod";

const HTTP_PROTOCOL = /^https?$/v;
const HTTPS_PROTOCOL = /^https$/v;

const earlyAccessHttpsUrlSchema = z.url({
  error:
    "The EARLY_ACCESS_ENDPOINT value must be empty or an absolute https URL. Leave EARLY_ACCESS_ENDPOINT empty when this preview cannot store rows. Set it to the list sink URL when storage is on.",
  protocol: HTTPS_PROTOCOL,
});

const siteUrlHttpsSchema = z.url({
  error:
    "The SITE_URL value must be empty or an absolute https URL. Leave SITE_URL empty until the public domain exists. Set it to that origin when the domain is live.",
  protocol: HTTPS_PROTOCOL,
});

const privacyEmailSchema = z.email({
  error:
    "The PRIVACY_CONTACT_EMAIL value must be empty or a valid email address. Leave PRIVACY_CONTACT_EMAIL empty to use the founder X and LinkedIn links. Do not invent an address.",
});

const contactHttpsUrlSchema = z.url({
  error:
    "The CONTACT_URL value must be empty, an absolute https URL, or a mailto address. Leave CONTACT_URL empty to send the primary CTA to the founder X profile. Set it to a Cal.com https URL or a mailto address when a contact destination exists.",
  protocol: HTTPS_PROTOCOL,
});
const MAILTO_PREFIX = "mailto:";

const posthogHostHttpsSchema = z.url({
  error:
    "The POSTHOG_HOST value must be empty or an absolute https URL for the PostHog region, such as https://us.i.posthog.com or https://eu.i.posthog.com. Leave POSTHOG_HOST empty to use https://us.i.posthog.com.",
  protocol: HTTPS_PROTOCOL,
});

export const environmentSchema = z
  .object({
    // On Vercel this is injected by the service binding to the backend
    // container; locally it comes from docker-compose/pnpm. Accept both http
    // (local) and https (Vercel's internal binding URL).
    BACKEND_URL: z
      .url({
        error:
          "The BACKEND_URL value must be an absolute http or https URL. Set BACKEND_URL to the backend service base URL including its http or https scheme.",
        protocol: HTTP_PROTOCOL,
      })
      .transform((url) => new URL(url)),
    // Empty disables landing analytics. The phc_ prefix marks a public project
    // token and rejects a secret personal API key (phx_).
    POSTHOG_PROJECT_TOKEN: z
      .string({
        error:
          "The POSTHOG_PROJECT_TOKEN value must be empty or a PostHog project token that starts with phc_. Leave POSTHOG_PROJECT_TOKEN empty to disable landing analytics. Set it to the project token from the PostHog project settings when tracking is on. Do not add spaces before or after the token.",
      })
      .refine((value) => value === value.trim(), {
        error:
          "The POSTHOG_PROJECT_TOKEN value must be empty or a PostHog project token that starts with phc_. Leave POSTHOG_PROJECT_TOKEN empty to disable landing analytics. Set it to the project token from the PostHog project settings when tracking is on. Do not add spaces before or after the token.",
      })
      .trim()
      .optional()
      .transform((value) => value ?? "")
      .refine((value) => value === "" || value.startsWith("phc_"), {
        error:
          "The POSTHOG_PROJECT_TOKEN value must be empty or a PostHog project token that starts with phc_. Leave POSTHOG_PROJECT_TOKEN empty to disable landing analytics. Set it to the project token from the PostHog project settings when tracking is on. Do not add spaces before or after the token.",
      }),
    POSTHOG_HOST: z
      .string({
        error:
          "The POSTHOG_HOST value must be empty or an absolute https URL for the PostHog region, such as https://us.i.posthog.com or https://eu.i.posthog.com. Leave POSTHOG_HOST empty to use https://us.i.posthog.com.",
      })
      .refine((value) => value === value.trim(), {
        error:
          "The POSTHOG_HOST value must be empty or an absolute https URL for the PostHog region, such as https://us.i.posthog.com or https://eu.i.posthog.com. Leave POSTHOG_HOST empty to use https://us.i.posthog.com.",
      })
      .trim()
      .optional()
      .transform((value) => value ?? "")
      .refine(
        (value) => value === "" || posthogHostHttpsSchema.validate(value),
        {
          error:
            "The POSTHOG_HOST value must be empty or an absolute https URL for the PostHog region, such as https://us.i.posthog.com or https://eu.i.posthog.com. Leave POSTHOG_HOST empty to use https://us.i.posthog.com.",
        },
      )
      .transform((value) => {
        if (value === "") {
          return new URL(DEFAULT_POSTHOG_HOST);
        }
        return new URL(value);
      }),
    POSTHOG_DEBUG: z
      .enum(["true", "false"], {
        error:
          "The POSTHOG_DEBUG value must be empty, true, or false. Leave POSTHOG_DEBUG empty to keep debug logs off.",
      })
      .optional()
      .transform((value) => value === "true"),
    POSTHOG_CAPTURE_NON_PRODUCTION: z
      .enum(["true", "false"], {
        error:
          "The POSTHOG_CAPTURE_NON_PRODUCTION value must be empty, true, or false. Leave it empty so preview and local builds do not send events.",
      })
      .optional()
      .transform((value) => value === "true"),
    VERCEL_ENV: z
      .enum(["development", "preview", "production"], {
        error:
          "The VERCEL_ENV value must be empty, production, preview, or development. Leave VERCEL_ENV empty for local development.",
      })
      .optional()
      .transform((value) => value ?? "development"),
    CONTACT_URL: z
      .string({
        error:
          "The CONTACT_URL value must be empty, an absolute https URL, or a mailto address. Leave CONTACT_URL empty to send the primary CTA to the founder X profile. Set it to a Cal.com https URL or a mailto address when a contact destination exists.",
      })
      .refine((value) => value === value.trim(), {
        error:
          "The CONTACT_URL value must be empty, an absolute https URL, or a mailto address. Leave CONTACT_URL empty to send the primary CTA to the founder X profile. Set it to a Cal.com https URL or a mailto address when a contact destination exists.",
      })
      .trim()
      .optional()
      .transform((value) => value ?? "")
      .refine((value) => value === "" || isContactUrl(value), {
        error:
          "The CONTACT_URL value must be empty, an absolute https URL, or a mailto address. Leave CONTACT_URL empty to send the primary CTA to the founder X profile. Set it to a Cal.com https URL or a mailto address when a contact destination exists.",
      }),
    EARLY_ACCESS_ENDPOINT: z
      .string({
        error:
          "The EARLY_ACCESS_ENDPOINT value must be empty or an absolute https URL. Leave EARLY_ACCESS_ENDPOINT empty when this preview cannot store rows. Set it to the list sink URL when storage is on.",
      })
      .refine((value) => value === value.trim(), {
        error:
          "The EARLY_ACCESS_ENDPOINT value must be empty or an absolute https URL. Leave EARLY_ACCESS_ENDPOINT empty when this preview cannot store rows. Set it to the list sink URL when storage is on.",
      })
      .trim()
      .optional()
      .transform((value) => value ?? "")
      .refine(
        (value) => value === "" || earlyAccessHttpsUrlSchema.validate(value),
        {
          error:
            "The EARLY_ACCESS_ENDPOINT value must be empty or an absolute https URL. Leave EARLY_ACCESS_ENDPOINT empty when this preview cannot store rows. Set it to the list sink URL when storage is on.",
        },
      ),
    SITE_URL: z
      .string({
        error:
          "The SITE_URL value must be empty or an absolute https URL. Leave SITE_URL empty until the public domain exists. Set it to that origin when the domain is live.",
      })
      .refine((value) => value === value.trim(), {
        error:
          "The SITE_URL value must be empty or an absolute https URL. Leave SITE_URL empty until the public domain exists. Set it to that origin when the domain is live.",
      })
      .trim()
      .optional()
      .transform((value) => value ?? "")
      .refine((value) => value === "" || siteUrlHttpsSchema.validate(value), {
        error:
          "The SITE_URL value must be empty or an absolute https URL. Leave SITE_URL empty until the public domain exists. Set it to that origin when the domain is live.",
      })
      .transform((value) => {
        if (value === "") {
          return "";
        }
        return new URL(value).origin;
      })
      .refine(
        (value) =>
          value === "" || new URL(value).hostname !== "actalog.example",
        {
          error:
            "The SITE_URL value must be empty or a public https origin. Do not set SITE_URL to the placeholder host actalog.example. Leave SITE_URL empty until the public domain exists.",
        },
      ),
    PRIVACY_CONTACT_EMAIL: z
      .string({
        error:
          "The PRIVACY_CONTACT_EMAIL value must be empty or a valid email address. Leave PRIVACY_CONTACT_EMAIL empty to use the founder X and LinkedIn links. Do not invent an address.",
      })
      .refine((value) => value === value.trim(), {
        error:
          "The PRIVACY_CONTACT_EMAIL value must be empty or a valid email address. Leave PRIVACY_CONTACT_EMAIL empty to use the founder X and LinkedIn links. Do not invent an address.",
      })
      .trim()
      .optional()
      .transform((value) => value ?? "")
      .refine((value) => value === "" || privacyEmailSchema.validate(value), {
        error:
          "The PRIVACY_CONTACT_EMAIL value must be empty or a valid email address. Leave PRIVACY_CONTACT_EMAIL empty to use the founder X and LinkedIn links. Do not invent an address.",
      }),
    ALLOW_NOINDEX_BUILD: z
      .enum(["true", "false"], {
        error:
          "The ALLOW_NOINDEX_BUILD value must be empty, true, or false. Set ALLOW_NOINDEX_BUILD=true only to ship a production build that stays noindex.",
      })
      .optional()
      .transform((value) => value === "true"),
  })
  .refine(
    (value) =>
      value.VERCEL_ENV !== "production" ||
      value.SITE_URL !== "" ||
      value.ALLOW_NOINDEX_BUILD,
    {
      error:
        "The SITE_URL value must be a public https origin for a production build. Set SITE_URL to the live origin, or set ALLOW_NOINDEX_BUILD=true to ship a production build that stays noindex.",
    },
  );

function isContactUrl(value: string): boolean {
  if (value.startsWith(MAILTO_PREFIX)) {
    return privacyEmailSchema.validate(value.slice(MAILTO_PREFIX.length));
  }
  return contactHttpsUrlSchema.validate(value);
}
