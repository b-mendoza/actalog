import { ResultAsync } from "neverthrow";

import type { EarlyAccessResult } from "#/domains/landing/early-access.mod";
import { earlyAccessInputSchema } from "#/domains/landing/early-access-form.mod";

const STORE_TIMEOUT_MS = 5000;

const INVALID_RESULT = {
  reason: "invalid",
  stored: false,
} satisfies EarlyAccessResult;
const NETWORK_RESULT = {
  reason: "network",
  stored: false,
} satisfies EarlyAccessResult;
const STORED_RESULT = { stored: true } satisfies EarlyAccessResult;
const SERVER_RESULT = {
  reason: "server",
  stored: false,
} satisfies EarlyAccessResult;
const JSON_REQUEST_HEADERS = { "content-type": "application/json" };

export async function saveEarlyAccess(
  data: unknown,
  endpoint: string,
): Promise<EarlyAccessResult> {
  const parsed = earlyAccessInputSchema.safeParse(data);
  if (!parsed.success) {
    return structuredClone(INVALID_RESULT);
  }
  const { email, form, framework } = parsed.data;
  const record = {
    email,
    form,
    framework,
    incident: parsed.data.form === "waitlist" ? "" : parsed.data.incident,
  };
  const responseResult = await ResultAsync.fromPromise(
    fetch(endpoint, {
      body: JSON.stringify(record),
      headers: JSON_REQUEST_HEADERS,
      method: "POST",
      signal: AbortSignal.timeout(STORE_TIMEOUT_MS),
    }),
    (cause: unknown) => cause,
  );
  if (responseResult.isErr()) {
    return structuredClone(NETWORK_RESULT);
  }
  const isStored = responseResult.value.ok;
  // Releasing the body cannot change whether the sink stored the row.
  await ResultAsync.fromPromise(
    Promise.resolve(responseResult.value.body?.cancel()),
    (cause: unknown) => cause,
  ).unwrapOr(null);
  return isStored
    ? structuredClone(STORED_RESULT)
    : structuredClone(SERVER_RESULT);
}
