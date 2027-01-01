import { ResultAsync } from "neverthrow";

import type { EarlyAccessServerResult } from "#/domains/landing/early-access.mod";
import { earlyAccessInputSchema } from "#/domains/landing/early-access-form.mod";

export const STORE_TIMEOUT_MS = 5000;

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
const JSON_REQUEST_HEADERS = { "content-type": "application/json" };

export async function saveEarlyAccess(
  data: unknown,
  endpoint: string,
): Promise<EarlyAccessServerResult> {
  const parsed = earlyAccessInputSchema.safeParse(data);
  if (!parsed.success) {
    return INVALID_RESULT;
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
    return NETWORK_RESULT;
  }
  const saveResult = responseResult.value.ok ? STORED_RESULT : SERVER_RESULT;
  // Releasing the body cannot change whether the sink stored the row.
  await Promise.allSettled([responseResult.value.body?.cancel()]);
  return saveResult;
}
