import { ResultAsync } from "neverthrow";

import type { EarlyAccessResult } from "#/domains/landing/early-access.mod";
import { getAppBindings } from "#/shared/middlewares/app-bindings/app-bindings.mod";

export interface EarlyAccessRecord {
  email: string;
  form: "design_partner" | "waitlist";
  framework: string;
  incident: string;
}

const STORE_TIMEOUT_MS = 5000;

export async function storeEarlyAccessRecord(
  record: EarlyAccessRecord,
): Promise<EarlyAccessResult> {
  const { earlyAccessEndpoint } = getAppBindings();
  if (earlyAccessEndpoint === "") {
    return { reason: "unavailable", stored: false };
  }
  const responseResult = await ResultAsync.fromPromise(
    fetch(earlyAccessEndpoint, {
      body: JSON.stringify({
        email: record.email,
        form: record.form,
        framework: record.framework,
        incident: record.incident,
      }),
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
  if (!responseResult.value.ok) {
    return { reason: "server", stored: false };
  }
  return { stored: true };
}
