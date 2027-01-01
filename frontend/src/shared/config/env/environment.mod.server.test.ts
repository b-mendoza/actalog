import * as Result from "effect/Result";
import * as Schema from "effect/Schema";
import { expect, test } from "vitest";

import {
  decodeEnvironment,
  environmentRepair,
  metadataSchema,
} from "#/shared/config/env/environment.mod.server";

const VALID_ENVIRONMENT = {
  BACKEND_URL: "https://backend.test/",
  CONTACT_URL: "https://cal.com/actalog/intro",
  EARLY_ACCESS_ENDPOINT: "https://lists.test/early-access",
  NODE_ENV: "test",
  POSTHOG_PROJECT_TOKEN: "test_project_token",
  PRIVACY_CONTACT_EMAIL: "owner@actalog.test",
  SITE_URL: "https://actalog.com/path?query=value#fragment",
};

const VALID_COMMIT_SHA = "0123456789abcdef0123456789abcdef01234567";
const VALID_RELEASE_SHA = "fedcba9876543210fedcba9876543210fedcba98";

const BACKEND_URL_REPAIR =
  "BACKEND_URL is missing or invalid. Set it to the HTTP or HTTPS URL of the backend service.";
const POSTHOG_PROJECT_TOKEN_REPAIR =
  "POSTHOG_PROJECT_TOKEN is missing or empty. Set it to the PostHog project token.";
const CONTACT_URL_REPAIR =
  "CONTACT_URL is missing or invalid. Set it to an HTTPS URL or a mailto link with a valid email address.";
const EARLY_ACCESS_ENDPOINT_REPAIR =
  "EARLY_ACCESS_ENDPOINT is missing or invalid. Set it to the early access storage URL with a full domain name, not localhost or an IP address.";
const SITE_URL_REPAIR =
  "SITE_URL is missing or invalid. Set it to the public site URL with a full domain name, not localhost or an IP address.";
const PRIVACY_CONTACT_EMAIL_REPAIR =
  "PRIVACY_CONTACT_EMAIL is missing or invalid. Set it to a valid email address for removal requests.";
const NODE_ENV_REPAIR =
  "NODE_ENV is missing or invalid. Set it to development, production, or test.";
const POSTHOG_SERVER_LOGS_REPAIR =
  "POSTHOG_SERVER_LOGS must be on or off. Set off to disable deployed server logs.";
const LOCAL_TRACES_REPAIR =
  "LOCAL_TRACES must be on or off. Set on to send development traces to Jaeger.";
const VERCEL_ENV_REPAIR =
  "VERCEL_ENV must be development, preview, or production. Check Vercel system variables.";
const VERCEL_GIT_COMMIT_SHA_REPAIR =
  "VERCEL_GIT_COMMIT_SHA must be a 40-character lowercase Git SHA. Check the deployment metadata.";
const RELEASE_SHA_REPAIR =
  "RELEASE_SHA must be a 40-character lowercase Git SHA. Supply the Docker source revision.";
const UNKNOWN_ENVIRONMENT_REPAIR =
  "Check the frontend environment against the required variables.";

function expectDecodeFailureRepair(
  input: unknown,
  expectedRepair: string,
  context: string,
): void {
  const result = decodeEnvironment(input);
  expect.assert(Result.isFailure(result), context);
  expect(environmentRepair(result.failure)).toBe(expectedRepair);
}

test.each([
  ["BACKEND_URL", "ftp://service.test/path", BACKEND_URL_REPAIR],
  ["CONTACT_URL", "http://contact.test/", CONTACT_URL_REPAIR],
  [
    "EARLY_ACCESS_ENDPOINT",
    "ftp://service.test/path",
    EARLY_ACCESS_ENDPOINT_REPAIR,
  ],
  ["PRIVACY_CONTACT_EMAIL", "not-valid", PRIVACY_CONTACT_EMAIL_REPAIR],
  ["SITE_URL", "ftp://service.test/path", SITE_URL_REPAIR],
] as const)(
  "%s is required in test and development and rejects invalid input",
  (variable, invalidValue, expectedRepair) => {
    const missingInTest = Object.fromEntries(
      Object.entries(VALID_ENVIRONMENT).filter(([key]) => key !== variable),
    );
    const missingInDevelopment = Object.fromEntries(
      Object.entries({ ...VALID_ENVIRONMENT, NODE_ENV: "development" }).filter(
        ([key]) => key !== variable,
      ),
    );

    expectDecodeFailureRepair(
      missingInTest,
      expectedRepair,
      "when missing in test",
    );
    expectDecodeFailureRepair(
      missingInDevelopment,
      expectedRepair,
      "when missing in development",
    );
    expectDecodeFailureRepair(
      { ...VALID_ENVIRONMENT, [variable]: "" },
      expectedRepair,
      "when empty in test",
    );
    expectDecodeFailureRepair(
      { ...VALID_ENVIRONMENT, [variable]: " \t\n " },
      expectedRepair,
      "when blank in test",
    );
    expectDecodeFailureRepair(
      { ...VALID_ENVIRONMENT, [variable]: invalidValue },
      expectedRepair,
      `when set to ${invalidValue} in test`,
    );
  },
);

test("POSTHOG_PROJECT_TOKEN must be nonblank in test and production even when server logs are off", () => {
  const { POSTHOG_PROJECT_TOKEN: _token, ...missingInTest } = VALID_ENVIRONMENT;

  expectDecodeFailureRepair(
    missingInTest,
    POSTHOG_PROJECT_TOKEN_REPAIR,
    "when missing in test",
  );
  expectDecodeFailureRepair(
    { ...VALID_ENVIRONMENT, POSTHOG_PROJECT_TOKEN: "" },
    POSTHOG_PROJECT_TOKEN_REPAIR,
    "when empty in test",
  );
  expectDecodeFailureRepair(
    { ...VALID_ENVIRONMENT, POSTHOG_PROJECT_TOKEN: " \t\n " },
    POSTHOG_PROJECT_TOKEN_REPAIR,
    "when blank in test",
  );
  expectDecodeFailureRepair(
    { ...missingInTest, NODE_ENV: "production" },
    POSTHOG_PROJECT_TOKEN_REPAIR,
    "when missing in production",
  );
  expectDecodeFailureRepair(
    { ...missingInTest, NODE_ENV: "production", POSTHOG_SERVER_LOGS: "off" },
    POSTHOG_PROJECT_TOKEN_REPAIR,
    "when missing in production with server logs off",
  );
});

test("all environment values are trimmed and SITE_URL keeps only its origin", () => {
  const decoded = decodeEnvironment(
    Object.fromEntries(
      Object.entries(VALID_ENVIRONMENT).map(([key, value]) => [
        key,
        key === "NODE_ENV" ? value : ` ${value} \t`,
      ]),
    ),
  );

  expect.assert(Result.isSuccess(decoded));
  expect(decoded.success).toStrictEqual({
    ...VALID_ENVIRONMENT,
    BACKEND_URL: new URL("https://backend.test/"),
    SITE_URL: "https://actalog.com",
  });
});

test("CONTACT_URL accepts mailto only with a valid recipient", () => {
  const decoded = decodeEnvironment({
    ...VALID_ENVIRONMENT,
    CONTACT_URL: "mailto:owner@actalog.test",
  });

  expect.assert(Result.isSuccess(decoded));
  expect(decoded.success.CONTACT_URL).toBe("mailto:owner@actalog.test");

  expectDecodeFailureRepair(
    { ...VALID_ENVIRONMENT, CONTACT_URL: "mailto:not-an-email" },
    CONTACT_URL_REPAIR,
    "when mailto recipient is malformed",
  );
  expectDecodeFailureRepair(
    { ...VALID_ENVIRONMENT, CONTACT_URL: "mailto:" },
    CONTACT_URL_REPAIR,
    "when mailto recipient is empty",
  );
});

test.each([
  ["javascript", "alert(1)"],
  ["ftp", "//contact.test/"],
])("CONTACT_URL rejects %s:%s with a fix", (scheme, destination) => {
  expectDecodeFailureRepair(
    {
      ...VALID_ENVIRONMENT,
      CONTACT_URL: `${scheme}:${destination}`,
    },
    CONTACT_URL_REPAIR,
    `when CONTACT_URL uses ${scheme}`,
  );
});

test("NODE_ENV rejects a missing, empty, or unknown value with a fix", () => {
  const { NODE_ENV: _nodeEnvironment, ...missing } = VALID_ENVIRONMENT;

  expectDecodeFailureRepair(missing, NODE_ENV_REPAIR, "when missing");
  expectDecodeFailureRepair(
    { ...VALID_ENVIRONMENT, NODE_ENV: "" },
    NODE_ENV_REPAIR,
    "when empty",
  );
  expectDecodeFailureRepair(
    { ...VALID_ENVIRONMENT, NODE_ENV: "staging" },
    NODE_ENV_REPAIR,
    "when set to staging",
  );
});

test("development permits an absent token and discards a supplied token", () => {
  const { POSTHOG_PROJECT_TOKEN: _token, ...developmentEnvironment } =
    VALID_ENVIRONMENT;

  const withoutToken = decodeEnvironment({
    ...developmentEnvironment,
    NODE_ENV: "development",
  });
  const withToken = decodeEnvironment({
    ...VALID_ENVIRONMENT,
    NODE_ENV: "development",
  });

  expect.assert(Result.isSuccess(withoutToken));
  expect.assert(Result.isSuccess(withToken));
  expect(withoutToken.success.NODE_ENV).toBe("development");
  expect(withoutToken.success).not.toHaveProperty("POSTHOG_PROJECT_TOKEN");
  expect(withToken.success.NODE_ENV).toBe("development");
  expect(withToken.success).not.toHaveProperty("POSTHOG_PROJECT_TOKEN");
});

test.each([
  "http://localhost:8080",
  // eslint-disable-next-line sonarjs/no-clear-text-protocols -- Plain HTTP single-label service URL is required BACKEND_URL behavior under test.
  "http://backend:8080",
  "http://127.0.0.1:8080",
  "https://[::1]",
])(
  "BACKEND_URL accepts %s while SITE_URL and EARLY_ACCESS_ENDPOINT reject it",
  (internalUrl) => {
    const backendDecoded = decodeEnvironment({
      ...VALID_ENVIRONMENT,
      BACKEND_URL: internalUrl,
    });
    expect.assert(Result.isSuccess(backendDecoded));
    expect(backendDecoded.success.BACKEND_URL).toStrictEqual(
      new URL(internalUrl),
    );

    expectDecodeFailureRepair(
      { ...VALID_ENVIRONMENT, SITE_URL: internalUrl },
      SITE_URL_REPAIR,
      `when SITE_URL is ${internalUrl}`,
    );
    expectDecodeFailureRepair(
      { ...VALID_ENVIRONMENT, EARLY_ACCESS_ENDPOINT: internalUrl },
      EARLY_ACCESS_ENDPOINT_REPAIR,
      `when EARLY_ACCESS_ENDPOINT is ${internalUrl}`,
    );
  },
);

test.each([
  "ftp://backend.test/path",
  "http://",
  // eslint-disable-next-line sonarjs/no-clear-text-protocols -- Plain HTTP malformed authority is the rejected BACKEND_URL input under test.
  "http://:8080",
  "https://[invalid",
  "http:backend.test",
  "https:backend.test",
])("BACKEND_URL rejects malformed or non-HTTP URL %s", (invalidBackendUrl) => {
  expectDecodeFailureRepair(
    { ...VALID_ENVIRONMENT, BACKEND_URL: invalidBackendUrl },
    BACKEND_URL_REPAIR,
    `when BACKEND_URL is ${invalidBackendUrl}`,
  );
});

test("EARLY_ACCESS_ENDPOINT preserves percent-encoded query strings unchanged", () => {
  const endpointWithPercentQuery =
    "https://lists.test/early-access?next=%2Fthanks&tag=a%20b%2B1";
  const decoded = decodeEnvironment({
    ...VALID_ENVIRONMENT,
    EARLY_ACCESS_ENDPOINT: `  ${endpointWithPercentQuery}  `,
  });

  expect.assert(Result.isSuccess(decoded));
  expect(decoded.success.EARLY_ACCESS_ENDPOINT).toBe(endpointWithPercentQuery);
});

test("optional flags accept absent, on, and off, and reject malformed values", () => {
  const { POSTHOG_PROJECT_TOKEN: _token, ...developmentEnvironment } =
    VALID_ENVIRONMENT;

  const developmentAbsent = decodeEnvironment({
    ...developmentEnvironment,
    NODE_ENV: "development",
  });
  expect.assert(Result.isSuccess(developmentAbsent));
  expect(developmentAbsent.success).not.toHaveProperty("LOCAL_TRACES");

  const developmentOn = decodeEnvironment({
    ...developmentEnvironment,
    LOCAL_TRACES: "on",
    NODE_ENV: "development",
  });
  expect.assert(Result.isSuccess(developmentOn));
  expect(developmentOn.success.NODE_ENV).toBe("development");
  expect(developmentOn.success).toMatchObject({ LOCAL_TRACES: "on" });

  const developmentOff = decodeEnvironment({
    ...developmentEnvironment,
    LOCAL_TRACES: "off",
    NODE_ENV: "development",
  });
  expect.assert(Result.isSuccess(developmentOff));
  expect(developmentOff.success).toMatchObject({ LOCAL_TRACES: "off" });

  expectDecodeFailureRepair(
    {
      ...developmentEnvironment,
      LOCAL_TRACES: "true",
      NODE_ENV: "development",
    },
    LOCAL_TRACES_REPAIR,
    "when LOCAL_TRACES is malformed",
  );

  const productionOn = decodeEnvironment({
    ...VALID_ENVIRONMENT,
    NODE_ENV: "production",
    POSTHOG_SERVER_LOGS: "on",
  });
  expect.assert(Result.isSuccess(productionOn));
  expect(productionOn.success).toMatchObject({ POSTHOG_SERVER_LOGS: "on" });

  const testOff = decodeEnvironment({
    ...VALID_ENVIRONMENT,
    NODE_ENV: "test",
    POSTHOG_SERVER_LOGS: "off",
  });
  expect.assert(Result.isSuccess(testOff));
  expect(testOff.success).toMatchObject({ POSTHOG_SERVER_LOGS: "off" });

  expectDecodeFailureRepair(
    { ...VALID_ENVIRONMENT, NODE_ENV: "production", POSTHOG_SERVER_LOGS: "1" },
    POSTHOG_SERVER_LOGS_REPAIR,
    "when POSTHOG_SERVER_LOGS is malformed",
  );
});

test("metadataSchema and environment accept preview and release metadata and reject malformed metadata", () => {
  const standaloneMetadata = Schema.decodeUnknownResult(metadataSchema)({
    NODE_ENV: "production",
    RELEASE_SHA: VALID_RELEASE_SHA,
    VERCEL_ENV: "preview",
    VERCEL_GIT_COMMIT_SHA: VALID_COMMIT_SHA,
  });
  expect.assert(Result.isSuccess(standaloneMetadata));
  expect(standaloneMetadata.success).toStrictEqual({
    NODE_ENV: "production",
    RELEASE_SHA: VALID_RELEASE_SHA,
    VERCEL_ENV: "preview",
    VERCEL_GIT_COMMIT_SHA: VALID_COMMIT_SHA,
  });

  const fullEnvironment = decodeEnvironment({
    ...VALID_ENVIRONMENT,
    NODE_ENV: "production",
    RELEASE_SHA: VALID_RELEASE_SHA,
    VERCEL_ENV: "preview",
    VERCEL_GIT_COMMIT_SHA: VALID_COMMIT_SHA,
  });
  expect.assert(Result.isSuccess(fullEnvironment));
  expect(fullEnvironment.success).toMatchObject({
    RELEASE_SHA: VALID_RELEASE_SHA,
    VERCEL_ENV: "preview",
    VERCEL_GIT_COMMIT_SHA: VALID_COMMIT_SHA,
  });

  expectDecodeFailureRepair(
    { ...VALID_ENVIRONMENT, VERCEL_ENV: "staging" },
    VERCEL_ENV_REPAIR,
    "when VERCEL_ENV is invalid",
  );
  expectDecodeFailureRepair(
    {
      ...VALID_ENVIRONMENT,
      VERCEL_GIT_COMMIT_SHA: VALID_COMMIT_SHA.toUpperCase(),
    },
    VERCEL_GIT_COMMIT_SHA_REPAIR,
    "when VERCEL_GIT_COMMIT_SHA is uppercase",
  );
  expectDecodeFailureRepair(
    { ...VALID_ENVIRONMENT, RELEASE_SHA: "short-sha" },
    RELEASE_SHA_REPAIR,
    "when RELEASE_SHA is not a 40-char lowercase SHA",
  );
});

test("failed decode and environmentRepair never expose raw values or unknown keys", () => {
  const secretValue = "super-secret-env-value-999";
  const failed = decodeEnvironment({
    ...VALID_ENVIRONMENT,
    BACKEND_URL: secretValue,
  });
  expect.assert(Result.isFailure(failed));
  expect(failed.failure).toBe("BACKEND_URL");
  expect(JSON.stringify(failed)).not.toContain(secretValue);
  expect(environmentRepair(failed.failure)).not.toContain(secretValue);

  const nonObjectFailed = decodeEnvironment(null);
  expect.assert(Result.isFailure(nonObjectFailed));
  expect(environmentRepair(nonObjectFailed.failure)).toBe(
    UNKNOWN_ENVIRONMENT_REPAIR,
  );
  expect(environmentRepair("UNRECOGNIZED_SECRET_KEY")).toBe(
    UNKNOWN_ENVIRONMENT_REPAIR,
  );
  const nonStringFieldKey = 123;
  expect(environmentRepair(undefined)).toBe(UNKNOWN_ENVIRONMENT_REPAIR);
  expect(environmentRepair(nonStringFieldKey)).toBe(UNKNOWN_ENVIRONMENT_REPAIR);
});
