import { expect, test } from "vitest";

import { environmentSchema } from "#/shared/config/env/environment.mod.server";

const VALID_ENVIRONMENT = {
  BACKEND_URL: "https://backend.test/",
  POSTHOG_DEBUG: "false",
  POSTHOG_HOST: "https://us.i.posthog.com",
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

test("a missing PostHog host and debug flag keep a safe default", () => {
  const parsed = environmentSchema.parse({
    BACKEND_URL: "https://backend.test/",
    POSTHOG_PROJECT_TOKEN: "",
  });

  expect(parsed.POSTHOG_HOST.href).toBe("https://us.i.posthog.com/");
  expect(parsed.POSTHOG_DEBUG).toBe(false);
  expect(parsed.POSTHOG_CAPTURE_NON_PRODUCTION).toBe(false);
  expect(parsed.VERCEL_ENV).toBe("development");
});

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
