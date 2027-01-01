import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as SchemaIssue from "effect/SchemaIssue";

import type { EarlyAccessServerResult } from "#/domains/landing/early-access.mod";
import { earlyAccessInputSchema } from "#/domains/landing/early-access-form.mod";
import type { RequestFailure } from "#/shared/libs/effect/failure.mod.server";
import { failure } from "#/shared/libs/effect/failure.mod.server";
import type { RequestRuntime } from "#/shared/libs/effect/request-runtime.mod.server";
import { postEarlyAccess } from "#/shared/libs/http/http-client.mod.server";

type EarlyAccessField = NonNullable<RequestFailure["field"]>;
type EarlyAccessFailureCode = Extract<
  RequestFailure["code"],
  `EARLY_ACCESS_${string}`
>;

const SAFE_ERROR_MESSAGE = "The request could not be completed.";

const INVALID_RESULT = {
  reason: "invalid",
  stored: false,
} satisfies EarlyAccessServerResult;

const NETWORK_RESULT = {
  reason: "network",
  stored: false,
} satisfies EarlyAccessServerResult;

const SERVER_RESULT = {
  reason: "server",
  stored: false,
} satisfies EarlyAccessServerResult;

const STORED_RESULT = { stored: true } satisfies EarlyAccessServerResult;

const KNOWN_FIELDS: ReadonlyMap<unknown, EarlyAccessField> = new Map([
  ["companyWebsite", "companyWebsite"],
  ["email", "email"],
  ["framework", "framework"],
  ["incident", "incident"],
]);

const FAILURE_RESULTS = {
  EARLY_ACCESS_INVALID: INVALID_RESULT,
  EARLY_ACCESS_STATUS: SERVER_RESULT,
  EARLY_ACCESS_TIMEOUT: NETWORK_RESULT,
  EARLY_ACCESS_TRANSPORT: NETWORK_RESULT,
} satisfies Record<EarlyAccessFailureCode, EarlyAccessServerResult>;

const FAILURE_RESULT_MAP: ReadonlyMap<string, EarlyAccessServerResult> =
  new Map(Object.entries(FAILURE_RESULTS));

const formatIssuePaths = SchemaIssue.makeFormatterStandardSchemaV1({
  checkHook: () => "",
  leafHook: () => "",
});

function mapInvalidInput(error: Schema.SchemaError): RequestFailure {
  const key = formatIssuePaths(error.issue).issues[0]?.path?.[0];
  const field = KNOWN_FIELDS.get(key) ?? "form";
  return failure("EARLY_ACCESS_INVALID", error, { field });
}

function mapFailureResult(error: RequestFailure): EarlyAccessServerResult {
  const result = FAILURE_RESULT_MAP.get(error.code);
  if (result == null) {
    throw new Error(SAFE_ERROR_MESSAGE);
  }
  return result;
}

const RUN_OPTIONS = { onFailure: mapFailureResult } as const;

export async function saveEarlyAccess(
  runtime: RequestRuntime,
  data: unknown,
): Promise<EarlyAccessServerResult> {
  return runtime.run<EarlyAccessServerResult>(
    "early_access.store",
    Effect.gen(function* () {
      const value = yield* Schema.decodeUnknownEffect(earlyAccessInputSchema)(
        data,
      ).pipe(Effect.mapError(mapInvalidInput));
      const { email, form, framework } = value;
      yield* postEarlyAccess({
        email,
        form,
        framework,
        incident: form === "waitlist" ? "" : value.incident,
      });
      return STORED_RESULT;
    }),
    RUN_OPTIONS,
  );
}
