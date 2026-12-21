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
  POSTHOG_PROJECT_TOKEN: "test_project_token",
  PRIVACY_CONTACT_EMAIL: "owner@actalog.test",
  SITE_URL: "https://actalog.com/path?query=value#fragment",
};

const POSTHOG_PROJECT_TOKEN_FIX =
  /POSTHOG_PROJECT_TOKEN.*Set it to.*project token/v;
const CONTACT_URL_FIX = /CONTACT_URL.*Set it to.*HTTPS.*mailto/v;
const NODE_ENV_FIX = /NODE_ENV.*Set it to.*development.*production.*test/v;

test.each([
  [
    "BACKEND_URL",
    "ftp://service.test/path",
    /BACKEND_URL.*Set it to.*service URL/v,
  ],
  ["CONTACT_URL", "http://contact.test/", CONTACT_URL_FIX],
  [
    "EARLY_ACCESS_ENDPOINT",
    "ftp://service.test/path",
    /EARLY_ACCESS_ENDPOINT.*Set it to.*storage URL/v,
  ],
  [
    "PRIVACY_CONTACT_EMAIL",
    "not-valid",
    /PRIVACY_CONTACT_EMAIL.*Set it to.*valid email/v,
  ],
  [
    "SITE_URL",
    "ftp://service.test/path",
    /SITE_URL.*Set it to.*public site URL/v,
  ],
] as const)(
  "%s is required in test and development and rejects invalid input",
  (variable, invalidValue, fixPattern) => {
    const missingInTest = Object.fromEntries(
      Object.entries(VALID_ENVIRONMENT).filter(([key]) => key !== variable),
    );
    const missingInDevelopment = Object.fromEntries(
      Object.entries({ ...VALID_ENVIRONMENT, NODE_ENV: "development" }).filter(
        ([key]) => key !== variable,
      ),
    );

    expect(
      () => environmentSchema.parse(missingInTest),
      "when missing in test",
    ).toThrow(fixPattern);
    expect(
      () => environmentSchema.parse(missingInDevelopment),
      "when missing in development",
    ).toThrow(fixPattern);
    expect(
      () => environmentSchema.parse({ ...VALID_ENVIRONMENT, [variable]: "" }),
      "when empty in test",
    ).toThrow(fixPattern);
    expect(
      () =>
        environmentSchema.parse({ ...VALID_ENVIRONMENT, [variable]: " \t\n " }),
      "when blank in test",
    ).toThrow(fixPattern);
    expect(
      () =>
        environmentSchema.parse({
          ...VALID_ENVIRONMENT,
          [variable]: invalidValue,
        }),
      `when set to ${invalidValue} in test`,
    ).toThrow(fixPattern);
  },
);

test("POSTHOG_PROJECT_TOKEN must be nonblank in test and production", () => {
  const { POSTHOG_PROJECT_TOKEN: _token, ...missingInTest } = VALID_ENVIRONMENT;

  expect(
    () => environmentSchema.parse(missingInTest),
    "when missing in test",
  ).toThrow(POSTHOG_PROJECT_TOKEN_FIX);
  expect(
    () =>
      environmentSchema.parse({
        ...VALID_ENVIRONMENT,
        POSTHOG_PROJECT_TOKEN: "",
      }),
    "when empty in test",
  ).toThrow(POSTHOG_PROJECT_TOKEN_FIX);
  expect(
    () =>
      environmentSchema.parse({
        ...VALID_ENVIRONMENT,
        POSTHOG_PROJECT_TOKEN: " \t\n ",
      }),
    "when blank in test",
  ).toThrow(POSTHOG_PROJECT_TOKEN_FIX);
  expect(
    () =>
      environmentSchema.parse({
        ...missingInTest,
        NODE_ENV: "production",
      }),
    "when missing in production",
  ).toThrow(POSTHOG_PROJECT_TOKEN_FIX);
});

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
    LANDING_HERO_EXPERIMENT_ARMED: false,
    SITE_URL: "https://actalog.com",
  });
});

test("CONTACT_URL accepts mailto only with a valid recipient", () => {
  const parsed = environmentSchema.parse({
    ...VALID_ENVIRONMENT,
    CONTACT_URL: "mailto:owner@actalog.test",
  });

  expect(parsed.CONTACT_URL).toBe("mailto:owner@actalog.test");
  expect(
    () =>
      environmentSchema.parse({
        ...VALID_ENVIRONMENT,
        CONTACT_URL: "mailto:not-an-email",
      }),
    "when mailto recipient is malformed",
  ).toThrow(CONTACT_URL_FIX);
  expect(
    () =>
      environmentSchema.parse({
        ...VALID_ENVIRONMENT,
        CONTACT_URL: "mailto:",
      }),
    "when mailto recipient is empty",
  ).toThrow(CONTACT_URL_FIX);
});

test.each([
  ["javascript", "alert(1)"],
  ["ftp", "//contact.test/"],
])("CONTACT_URL rejects %s:%s with a fix", (scheme, destination) => {
  expect(() =>
    environmentSchema.parse({
      ...VALID_ENVIRONMENT,
      CONTACT_URL: `${scheme}:${destination}`,
    }),
  ).toThrow(CONTACT_URL_FIX);
});

test("NODE_ENV rejects a missing, empty, or unknown value with a fix", () => {
  const { NODE_ENV: _nodeEnvironment, ...missing } = VALID_ENVIRONMENT;

  expect(() => environmentSchema.parse(missing), "when missing").toThrow(
    NODE_ENV_FIX,
  );
  expect(
    () => environmentSchema.parse({ ...VALID_ENVIRONMENT, NODE_ENV: "" }),
    "when empty",
  ).toThrow(NODE_ENV_FIX);
  expect(
    () =>
      environmentSchema.parse({ ...VALID_ENVIRONMENT, NODE_ENV: "staging" }),
    "when set to staging",
  ).toThrow(NODE_ENV_FIX);
});

test("development permits an absent token and discards a supplied token", () => {
  const { POSTHOG_PROJECT_TOKEN: _token, ...developmentEnvironment } =
    VALID_ENVIRONMENT;

  const withoutToken = environmentSchema.parse({
    ...developmentEnvironment,
    NODE_ENV: "development",
  });
  const withToken = environmentSchema.parse({
    ...VALID_ENVIRONMENT,
    LANDING_HERO_EXPERIMENT_ARMED: "true",
    NODE_ENV: "development",
  });

  expect(withoutToken.NODE_ENV).toBe("development");
  expect(withoutToken).not.toHaveProperty("POSTHOG_PROJECT_TOKEN");
  expect(withToken.NODE_ENV).toBe("development");
  expect(withToken).not.toHaveProperty("POSTHOG_PROJECT_TOKEN");
  expect(withToken).not.toHaveProperty("LANDING_HERO_EXPERIMENT_ARMED");
});

const HERO_EXPERIMENT_ERROR =
  "LANDING_HERO_EXPERIMENT_ARMED must be true or false. Omit it to keep the experiment off.";

test.each(["production", "test"] as const)(
  "%s parses LANDING_HERO_EXPERIMENT_ARMED when absent or trimmed true/false",
  (nodeEnvironment) => {
    const base = { ...VALID_ENVIRONMENT, NODE_ENV: nodeEnvironment };
    const absent = environmentSchema.parse(base);
    expect.assert(absent.NODE_ENV !== "development");
    expect(absent.LANDING_HERO_EXPERIMENT_ARMED).toBe(false);

    const armed = environmentSchema.parse({
      ...base,
      LANDING_HERO_EXPERIMENT_ARMED: " true \t",
    });
    expect.assert(armed.NODE_ENV !== "development");
    expect(armed.LANDING_HERO_EXPERIMENT_ARMED).toBe(true);

    const disarmed = environmentSchema.parse({
      ...base,
      LANDING_HERO_EXPERIMENT_ARMED: " false \n",
    });
    expect.assert(disarmed.NODE_ENV !== "development");
    expect(disarmed.LANDING_HERO_EXPERIMENT_ARMED).toBe(false);
  },
);

test.each(["production", "test"] as const)(
  "%s rejects malformed LANDING_HERO_EXPERIMENT_ARMED values",
  (nodeEnvironment) => {
    const invalidValues: readonly unknown[] = [
      "",
      " \t ",
      "TRUE",
      "False",
      "1",
      "0",
      "yes",
      true,
      false,
      1,
    ];
    for (const invalidValue of invalidValues) {
      expect(() =>
        environmentSchema.parse({
          ...VALID_ENVIRONMENT,
          LANDING_HERO_EXPERIMENT_ARMED: invalidValue,
          NODE_ENV: nodeEnvironment,
        }),
      ).toThrow(HERO_EXPERIMENT_ERROR);
    }
  },
);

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
