import { readFileSync } from "node:fs";
import path from "node:path";

import { expect, test } from "vitest";
import * as z from "zod";

import { environmentSchema } from "#/shared/config/env/environment.mod.server";
import { POSTHOG_UI_HOST } from "#/shared/config/posthog/posthog-browser-config.mod.server";

const VALID_ENVIRONMENT = {
  BACKEND_URL: "https://backend.test/",
  CONTACT_URL: "https://cal.com/actalog/intro",
  EARLY_ACCESS_ENDPOINT: "https://lists.test/early-access",
  NODE_ENV: "test",
  POSTHOG_DEBUG: "false",
  POSTHOG_PROJECT_TOKEN: "test_project_token",
  PRIVACY_CONTACT_EMAIL: "owner@actalog.test",
  SITE_URL: "https://actalog.com/path?query=value#fragment",
  VERCEL_ENV: "custom-environment",
};

test.each([
  [
    "BACKEND_URL",
    "BACKEND_URL is required. Set it to the backend service URL.",
  ],
  [
    "CONTACT_URL",
    "CONTACT_URL is required. Set it to an HTTPS URL or a mailto link with a valid email address.",
  ],
  [
    "EARLY_ACCESS_ENDPOINT",
    "EARLY_ACCESS_ENDPOINT is required. Set it to the early access storage URL.",
  ],
  ["POSTHOG_DEBUG", "POSTHOG_DEBUG is required. Set it to true or false."],
  [
    "POSTHOG_PROJECT_TOKEN",
    "POSTHOG_PROJECT_TOKEN is required. Set it to the PostHog project token.",
  ],
  [
    "PRIVACY_CONTACT_EMAIL",
    "PRIVACY_CONTACT_EMAIL is required. Set it to a valid email address for removal requests.",
  ],
  ["SITE_URL", "SITE_URL is required. Set it to the public site URL."],
  [
    "VERCEL_ENV",
    "VERCEL_ENV is required. Set it to the deployment environment name.",
  ],
] as const)(
  "%s rejects missing, empty, and blank values with a fix",
  (variable, message) => {
    const missing = Object.fromEntries(
      Object.entries(VALID_ENVIRONMENT).filter(([key]) => key !== variable),
    );

    expect(() => environmentSchema.parse(missing)).toThrow(message);
    expect(() =>
      environmentSchema.parse({ ...VALID_ENVIRONMENT, [variable]: "" }),
    ).toThrow(message);
    expect(() =>
      environmentSchema.parse({ ...VALID_ENVIRONMENT, [variable]: " \t\n " }),
    ).toThrow(message);
  },
);

test("all environment values are trimmed and SITE_URL keeps only its origin", () => {
  const parsed = environmentSchema.parse(
    Object.fromEntries(
      Object.entries(VALID_ENVIRONMENT).map(([key, value]) => [
        key,
        key === "NODE_ENV" ? value : ` ${value} \t`,
      ]),
    ),
  );

  expect(parsed).toStrictEqual({
    ...VALID_ENVIRONMENT,
    BACKEND_URL: new URL("https://backend.test/"),
    POSTHOG_DEBUG: false,
    SITE_URL: "https://actalog.com",
  });
});

test.each([
  "BACKEND_URL",
  "CONTACT_URL",
  "EARLY_ACCESS_ENDPOINT",
  "SITE_URL",
  "PRIVACY_CONTACT_EMAIL",
  "POSTHOG_DEBUG",
] as const)(
  "%s rejects a value that does not match its required format",
  (variable) => {
    expect(() =>
      environmentSchema.parse({
        ...VALID_ENVIRONMENT,
        [variable]: "not-valid",
      }),
    ).toThrow(variable);
  },
);

test.each(["https://cal.com/actalog/intro", "mailto:owner@actalog.test"])(
  "CONTACT_URL accepts %s for direct contact",
  (contactUrl) => {
    const parsed = environmentSchema.parse({
      ...VALID_ENVIRONMENT,
      CONTACT_URL: contactUrl,
    });

    expect(parsed.CONTACT_URL).toBe(contactUrl);
  },
);

test.each([
  ["javascript", "alert(1)"],
  ["ftp", "//contact.test/"],
  ["http", "//contact.test/"],
  ["mailto", "not-an-email"],
  ["mailto", ""],
])("CONTACT_URL rejects %s:%s with a fix", (scheme, destination) => {
  expect(() =>
    environmentSchema.parse({
      ...VALID_ENVIRONMENT,
      CONTACT_URL: `${scheme}:${destination}`,
    }),
  ).toThrow(
    "CONTACT_URL is required. Set it to an HTTPS URL or a mailto link with a valid email address.",
  );
});

test("POSTHOG_DEBUG parses true as a boolean", () => {
  const parsed = environmentSchema.parse({
    ...VALID_ENVIRONMENT,
    POSTHOG_DEBUG: " true ",
  });

  expect.assert(parsed.NODE_ENV !== "development");
  expect(parsed.POSTHOG_DEBUG).toBe(true);
});

const NODE_ENV_ERROR =
  "NODE_ENV is required. Set it to development, production, or test.";

test("NODE_ENV rejects a missing, empty, or unknown value with a fix", () => {
  const { NODE_ENV: _nodeEnvironment, ...missing } = VALID_ENVIRONMENT;

  expect(() => environmentSchema.parse(missing)).toThrow(NODE_ENV_ERROR);
  expect(() =>
    environmentSchema.parse({ ...VALID_ENVIRONMENT, NODE_ENV: "" }),
  ).toThrow(NODE_ENV_ERROR);
  expect(() =>
    environmentSchema.parse({ ...VALID_ENVIRONMENT, NODE_ENV: "staging" }),
  ).toThrow(NODE_ENV_ERROR);
});

test.each(["POSTHOG_PROJECT_TOKEN", "POSTHOG_DEBUG"] as const)(
  "production rejects a missing %s",
  (variable) => {
    const missing = Object.fromEntries(
      Object.entries({ ...VALID_ENVIRONMENT, NODE_ENV: "production" }).filter(
        ([key]) => key !== variable,
      ),
    );

    expect(() => environmentSchema.parse(missing)).toThrow(
      `${variable} is required.`,
    );
  },
);

test("development parses an environment object without PostHog values", () => {
  const {
    POSTHOG_DEBUG: _debug,
    POSTHOG_PROJECT_TOKEN: _token,
    ...developmentEnvironment
  } = VALID_ENVIRONMENT;

  const parsed = environmentSchema.parse({
    ...developmentEnvironment,
    NODE_ENV: "development",
  });

  expect(parsed).toStrictEqual({
    ...developmentEnvironment,
    BACKEND_URL: new URL("https://backend.test/"),
    NODE_ENV: "development",
    SITE_URL: "https://actalog.com",
  });
});

test("development leaves PostHog values out of its environment object", () => {
  const parsed = environmentSchema.parse({
    ...VALID_ENVIRONMENT,
    NODE_ENV: "development",
  });

  expect(parsed).not.toHaveProperty("POSTHOG_PROJECT_TOKEN");
  expect(parsed).not.toHaveProperty("POSTHOG_DEBUG");
});

test.each([
  ["BACKEND_URL", "BACKEND_URL is required."],
  ["CONTACT_URL", "CONTACT_URL is required."],
  ["EARLY_ACCESS_ENDPOINT", "EARLY_ACCESS_ENDPOINT is required."],
  ["PRIVACY_CONTACT_EMAIL", "PRIVACY_CONTACT_EMAIL is required."],
  ["SITE_URL", "SITE_URL is required."],
  ["VERCEL_ENV", "VERCEL_ENV is required."],
] as const)("development rejects a missing %s", (variable, message) => {
  const missing = Object.fromEntries(
    Object.entries({ ...VALID_ENVIRONMENT, NODE_ENV: "development" }).filter(
      ([key]) => key !== variable,
    ),
  );

  expect(() => environmentSchema.parse(missing)).toThrow(message);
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
