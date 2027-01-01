import * as Context from "effect/Context";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";
import * as SchemaGetter from "effect/SchemaGetter";
import * as SchemaIssue from "effect/SchemaIssue";

import { EMAIL_PATTERN } from "#/domains/landing/early-access-form.mod";

const REQUIRED_LENGTH = 1;
const FIRST_ISSUE_INDEX = 0;
const FIRST_PATH_SEGMENT_INDEX = 0;
const MAILTO_PREFIX = "mailto:";
const HTTPS_PROTOCOL = "https:";

const PUBLIC_HOSTNAME_PATTERN =
  /^(?=.{1,253}$)(?:[a-zA-Z0-9](?:[a-zA-Z0-9\-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,63}$/v;
const HTTP_SCHEME_PATTERN = /^https?:\/\//iv;
const GIT_SHA_PATTERN = /^[0-9a-f]{40}$/v;
const CONTROL_WHITESPACE_PATTERN = /[\t\n\r]/gv;

const BACKEND_URL_ERROR =
  "BACKEND_URL is missing or invalid. Set it to the HTTP or HTTPS URL of the backend service.";
const POSTHOG_PROJECT_TOKEN_ERROR =
  "POSTHOG_PROJECT_TOKEN is missing or empty. Set it to the PostHog project token.";
const CONTACT_URL_ERROR =
  "CONTACT_URL is missing or invalid. Set it to an HTTPS URL or a mailto link with a valid email address.";
const EARLY_ACCESS_ENDPOINT_ERROR =
  "EARLY_ACCESS_ENDPOINT is missing or invalid. Set it to the early access storage URL with a full domain name, not localhost or an IP address.";
const SITE_URL_ERROR =
  "SITE_URL is missing or invalid. Set it to the public site URL with a full domain name, not localhost or an IP address.";
const PRIVACY_CONTACT_EMAIL_ERROR =
  "PRIVACY_CONTACT_EMAIL is missing or invalid. Set it to a valid email address for removal requests.";
const NODE_ENV_ERROR =
  "NODE_ENV is missing or invalid. Set it to development, production, or test.";
const POSTHOG_SERVER_LOGS_ERROR =
  "POSTHOG_SERVER_LOGS must be on or off. Set off to disable deployed server logs.";
const LOCAL_TRACES_ERROR =
  "LOCAL_TRACES must be on or off. Set on to send development traces to Jaeger.";
const VERCEL_ENV_ERROR =
  "VERCEL_ENV must be development, preview, or production. Check Vercel system variables.";
const VERCEL_GIT_COMMIT_SHA_ERROR =
  "VERCEL_GIT_COMMIT_SHA must be a 40-character lowercase Git SHA. Check the deployment metadata.";
const RELEASE_SHA_ERROR =
  "RELEASE_SHA must be a 40-character lowercase Git SHA. Supply the Docker source revision.";
const UNKNOWN_ENVIRONMENT_ERROR =
  "Check the frontend environment against the required variables.";

const ENVIRONMENT_REPAIR_MESSAGES: ReadonlyMap<string, string> = new Map([
  ["BACKEND_URL", BACKEND_URL_ERROR],
  ["CONTACT_URL", CONTACT_URL_ERROR],
  ["EARLY_ACCESS_ENDPOINT", EARLY_ACCESS_ENDPOINT_ERROR],
  ["LOCAL_TRACES", LOCAL_TRACES_ERROR],
  ["NODE_ENV", NODE_ENV_ERROR],
  ["POSTHOG_PROJECT_TOKEN", POSTHOG_PROJECT_TOKEN_ERROR],
  ["POSTHOG_SERVER_LOGS", POSTHOG_SERVER_LOGS_ERROR],
  ["PRIVACY_CONTACT_EMAIL", PRIVACY_CONTACT_EMAIL_ERROR],
  ["RELEASE_SHA", RELEASE_SHA_ERROR],
  ["SITE_URL", SITE_URL_ERROR],
  ["VERCEL_ENV", VERCEL_ENV_ERROR],
  ["VERCEL_GIT_COMMIT_SHA", VERCEL_GIT_COMMIT_SHA_ERROR],
]);

const webUrlSchema = Schema.Trim.check(
  Schema.isPattern(HTTP_SCHEME_PATTERN),
).pipe(Schema.decodeTo(Schema.URLFromString));

const publicUrlSchema = webUrlSchema.check(
  Schema.makeFilter((url: URL) => PUBLIC_HOSTNAME_PATTERN.test(url.hostname)),
);

const isPublicUrl = Schema.is(publicUrlSchema);

const siteOriginSchema = publicUrlSchema.pipe(
  Schema.decodeTo(Schema.String, {
    decode: SchemaGetter.transform((url: URL) => url.origin),
    encode: SchemaGetter.transform((origin: string) => new URL(origin)),
  }),
);

const cleanedUrlStringSchema = Schema.Trim.pipe(
  Schema.decodeTo(Schema.String, {
    decode: SchemaGetter.transform((value: string) =>
      value.replaceAll(CONTROL_WHITESPACE_PATTERN, ""),
    ),
    encode: SchemaGetter.transform((value: string) => value),
  }),
);

function isPublicHttpUrlString(value: string): boolean {
  return isPublicUrl(URL.parse(value)) && HTTP_SCHEME_PATTERN.test(value);
}

function isContactUrlString(value: string): boolean {
  return value.startsWith(MAILTO_PREFIX)
    ? EMAIL_PATTERN.test(value.slice(MAILTO_PREFIX.length))
    : URL.parse(value)?.protocol === HTTPS_PROTOCOL;
}

const earlyAccessEndpointSchema = Schema.Trim.check(
  Schema.makeFilter(isPublicHttpUrlString),
).pipe(Schema.decodeTo(cleanedUrlStringSchema));

const contactUrlSchema = Schema.Trim.check(
  Schema.makeFilter(isContactUrlString),
).pipe(Schema.decodeTo(cleanedUrlStringSchema));

const sharedEnvironmentFields = {
  BACKEND_URL: webUrlSchema,
  CONTACT_URL: contactUrlSchema,
  EARLY_ACCESS_ENDPOINT: earlyAccessEndpointSchema,
  PRIVACY_CONTACT_EMAIL: Schema.Trim.check(Schema.isPattern(EMAIL_PATTERN)),
  SITE_URL: siteOriginSchema,
};

const optionalToggleSchema = Schema.optionalKey(Schema.Literals(["on", "off"]));
const gitShaSchema = Schema.String.check(Schema.isPattern(GIT_SHA_PATTERN));
const optionalGitShaSchema = Schema.optionalKey(gitShaSchema);

export const metadataSchema = Schema.Struct({
  NODE_ENV: Schema.Literals(["development", "test", "production"]),
  RELEASE_SHA: optionalGitShaSchema,
  VERCEL_ENV: Schema.optionalKey(
    Schema.Literals(["development", "preview", "production"]),
  ),
  VERCEL_GIT_COMMIT_SHA: optionalGitShaSchema,
});

// Local development sends no analytics, so its object has no PostHog values.
const developmentEnvironmentSchema = Schema.Struct({
  ...metadataSchema.fields,
  ...sharedEnvironmentFields,
  LOCAL_TRACES: optionalToggleSchema,
  NODE_ENV: Schema.Literal("development"),
});

// Deployed builds and tests send analytics, so they need the PostHog values.
const deployedEnvironmentSchema = Schema.Struct({
  ...metadataSchema.fields,
  ...sharedEnvironmentFields,
  NODE_ENV: Schema.Literals(["production", "test"]),
  POSTHOG_PROJECT_TOKEN: Schema.Trim.check(Schema.isMinLength(REQUIRED_LENGTH)),
  POSTHOG_SERVER_LOGS: optionalToggleSchema,
});

export const environmentSchema = Schema.Union([
  developmentEnvironmentSchema,
  deployedEnvironmentSchema,
]);

export type Environment = typeof environmentSchema.Type;

export const EnvironmentService = Context.Service<Environment>(
  "frontend/Environment",
);

const formatIssuePaths = SchemaIssue.makeFormatterStandardSchemaV1({
  checkHook: () => "",
  leafHook: () => "",
});

export const decodeEnvironment = (raw: unknown) =>
  Result.mapError(
    Schema.decodeUnknownResult(environmentSchema)(raw),
    (error) =>
      formatIssuePaths(error.issue).issues[FIRST_ISSUE_INDEX]?.path?.[
        FIRST_PATH_SEGMENT_INDEX
      ],
  );

export function environmentRepair(field: unknown): string {
  return typeof field === "string"
    ? (ENVIRONMENT_REPAIR_MESSAGES.get(field) ?? UNKNOWN_ENVIRONMENT_ERROR)
    : UNKNOWN_ENVIRONMENT_ERROR;
}
