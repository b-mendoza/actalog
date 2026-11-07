import { ResultAsync } from "neverthrow";

import type { EarlyAccessResult } from "#/domains/landing/early-access.mod";
import { earlyAccessInputSchema } from "#/domains/landing/early-access-form.mod";

const STORE_TIMEOUT_MS = 5000;

export async function saveEarlyAccess(
  data: unknown,
  endpoint: string,
): Promise<EarlyAccessResult> {
  const parsed = earlyAccessInputSchema.safeParse(data);
  if (!parsed.success) {
    return { reason: "invalid", stored: false };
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
      headers: {
        "content-type": "application/json",
      },
      method: "POST",
      signal: AbortSignal.timeout(STORE_TIMEOUT_MS),
    }),
    (cause: unknown) => cause,
  );
  if (responseResult.isErr()) {
    return { reason: "network", stored: false };
  }
  const isStored = responseResult.value.ok;
  const releaseResult = await ResultAsync.fromPromise(
    Promise.resolve(responseResult.value.body?.cancel()),
    (cause: unknown) => cause,
  );
  if (releaseResult.isErr()) {
    // Releasing the body cannot change whether the sink stored the row.
    return isStored ? { stored: true } : { reason: "server", stored: false };
  }
  if (!isStored) {
    return { reason: "server", stored: false };
  }
  return { stored: true };
}
