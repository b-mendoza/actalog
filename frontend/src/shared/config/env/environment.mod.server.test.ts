import { readFileSync } from "node:fs";
import path from "node:path";

import { expect, test } from "vitest";
import * as z from "zod";

import { POSTHOG_UI_HOST } from "#/domains/landing/landing-analytics-client.mod";
import { environmentSchema } from "#/shared/config/env/environment.mod.server";

const VALID_ENVIRONMENT = {
  BACKEND_URL: "https://backend.test/",
  POSTHOG_DEBUG: "false",
  POSTHOG_PROJECT_TOKEN: "",
};

test("an empty SITE_URL is accepted and stays empty", () => {
  const parsed = environmentSchema.parse(VALID_ENVIRONMENT);

  expect(parsed.SITE_URL).toBe("");
});

test("a live SITE_URL keeps the origin and drops the path", () => {
  const parsed = environmentSchema.parse({
    ...VALID_ENVIRONMENT,
    SITE_URL: "https://actalog.com/app",
  });

  expect(parsed.SITE_URL).toBe("https://actalog.com");
});

test("a missing PostHog debug flag keeps a safe default", () => {
  const parsed = environmentSchema.parse({
    BACKEND_URL: "https://backend.test/",
    POSTHOG_PROJECT_TOKEN: "",
  });

  expect(parsed.POSTHOG_DEBUG).toBe(false);
  expect(parsed.POSTHOG_CAPTURE_NON_PRODUCTION).toBe(false);
  expect(parsed.VERCEL_ENV).toBe("development");
});

test.each([
  {
    variable: "POSTHOG_DEBUG",
    message:
      "The POSTHOG_DEBUG value must be true or false. Empty values are not accepted. Omit POSTHOG_DEBUG to keep debug logs off.",
  },
  {
    variable: "POSTHOG_CAPTURE_NON_PRODUCTION",
    message:
      "The POSTHOG_CAPTURE_NON_PRODUCTION value must be true or false. Empty values are not accepted. Omit POSTHOG_CAPTURE_NON_PRODUCTION so preview and local builds do not send events.",
  },
  {
    variable: "VERCEL_ENV",
    message:
      "The VERCEL_ENV value must be development, preview, or production. Empty values are not accepted. Omit VERCEL_ENV for local development.",
  },
  {
    variable: "ALLOW_NOINDEX_BUILD",
    message:
      "The ALLOW_NOINDEX_BUILD value must be true or false. Empty values are not accepted. Omit ALLOW_NOINDEX_BUILD to require SITE_URL in production. Set ALLOW_NOINDEX_BUILD=true only to ship a production build that stays noindex.",
  },
])(
  "$variable rejects an empty value and explains how to fix it",
  ({ variable, message }) => {
    expect(() =>
      environmentSchema.parse({
        ...VALID_ENVIRONMENT,
        [variable]: "",
      }),
    ).toThrow(message);
  },
);

test("SITE_URL rejects the placeholder host", () => {
  expect(() =>
    environmentSchema.parse({
      ...VALID_ENVIRONMENT,
      SITE_URL: "https://actalog.example",
    }),
  ).toThrow("placeholder host actalog.example");
});

test("a production build without SITE_URL fails unless ALLOW_NOINDEX_BUILD is set", () => {
  expect(() =>
    environmentSchema.parse({
      ...VALID_ENVIRONMENT,
      VERCEL_ENV: "production",
    }),
  ).toThrow("ALLOW_NOINDEX_BUILD");

  const allowed = environmentSchema.parse({
    ...VALID_ENVIRONMENT,
    ALLOW_NOINDEX_BUILD: "true",
    VERCEL_ENV: "production",
  });
  expect(allowed.SITE_URL).toBe("");
  expect(allowed.ALLOW_NOINDEX_BUILD).toBe(true);
});

test("an empty privacy email stays empty", () => {
  const parsed = environmentSchema.parse(VALID_ENVIRONMENT);
  expect(parsed.PRIVACY_CONTACT_EMAIL).toBe("");
});

test("CONTACT_URL accepts an empty value, https, or mailto", () => {
  expect(environmentSchema.parse(VALID_ENVIRONMENT).CONTACT_URL).toBe("");
  expect(
    environmentSchema.parse({
      ...VALID_ENVIRONMENT,
      CONTACT_URL: "https://cal.com/actalog/intro",
    }).CONTACT_URL,
  ).toBe("https://cal.com/actalog/intro");
  expect(
    environmentSchema.parse({
      ...VALID_ENVIRONMENT,
      CONTACT_URL: "mailto:owner@actalog.test",
    }).CONTACT_URL,
  ).toBe("mailto:owner@actalog.test");
});

test("CONTACT_URL rejects a value that is not https or mailto", () => {
  expect(() =>
    environmentSchema.parse({
      ...VALID_ENVIRONMENT,
      CONTACT_URL: "cal.com/actalog/intro",
    }),
  ).toThrow("CONTACT_URL");
});

const RELAY_REWRITE_SOURCE = "/relay/:path(.*)";

const vercelRewriteDestinationSchema = z.union([
  z.string().trim(),
  z.object({}),
]);

const vercelRewriteSchema = z.object({
  destination: vercelRewriteDestinationSchema,
  source: z.string().trim(),
});

const vercelRewritesSchema = z.object({
  rewrites: z.array(vercelRewriteSchema),
});

test("ui_host names the PostHog app in the same region as the /relay rewrite", () => {
  const vercelJsonPath = path.join(process.cwd(), "..", "vercel.json");
  const vercelJsonValue: unknown = JSON.parse(
    readFileSync(vercelJsonPath, "utf-8"),
  );
  const parsed = vercelRewritesSchema.safeParse(vercelJsonValue);
  expect.assert(parsed.success);
  const relayRewrite = parsed.data.rewrites.find(
    (rewrite) => rewrite.source === RELAY_REWRITE_SOURCE,
  );
  expect.assert(typeof relayRewrite?.destination === "string");

  const ingestHost = new URL(relayRewrite.destination).hostname;
  const appHost = new URL(POSTHOG_UI_HOST).hostname;

  expect(ingestHost.replace(".i.posthog.com", ".posthog.com")).toBe(appHost);
});
