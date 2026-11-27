import { createServerFn } from "@tanstack/react-start";

import type { EarlyAccessInput } from "#/domains/landing/early-access-form.mod";
import { getAppBindings } from "#/shared/middlewares/app-bindings/app-bindings.mod";

export type EarlyAccessResult =
  | { readonly stored: true }
  | {
      readonly stored: false;
      readonly reason: "invalid" | "network" | "server";
    };

const NETWORK_RESULT = Object.freeze({
  reason: "network",
  stored: false,
} satisfies EarlyAccessResult);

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
    // eslint-disable-next-line preserve-caught-error -- This adapter resolves transport failures to a network result without exposing their cause.
  } catch {
    return NETWORK_RESULT;
  }
}
