import { createServerFn } from "@tanstack/react-start";

import type { EarlyAccessInput } from "#/domains/landing/early-access-form.mod";
import { getAppBindings } from "#/shared/middlewares/app-bindings/app-bindings.mod";

export type EarlyAccessResult =
  | { stored: true }
  | { stored: false; reason: "invalid" | "network" | "server" };

const NETWORK_RESULT = {
  reason: "network",
  stored: false,
} satisfies EarlyAccessResult;

const submitEarlyAccess = createServerFn({ method: "POST" })
  .validator((data: EarlyAccessInput) => data)
  .handler(async ({ data }) => {
    const store =
      await import("#/domains/landing/early-access-store.mod.server");
    return store.saveEarlyAccess(
      data,
      getAppBindings().environment.EARLY_ACCESS_ENDPOINT,
    );
  });

export async function requestEarlyAccess(
  input: EarlyAccessInput,
): Promise<EarlyAccessResult> {
  try {
    return await submitEarlyAccess({ data: input });
  } catch {
    return NETWORK_RESULT;
  }
}
