import { createServerFn } from "@tanstack/react-start";

export interface EarlyAccessInput {
  email: string;
  form: "design_partner" | "waitlist";
  framework: string;
  honeypot: string;
  incident: string;
}

export type EarlyAccessResult =
  | { stored: true }
  | { stored: false; reason: "invalid" | "network" | "server" | "unavailable" };

const submitEarlyAccess = createServerFn({ method: "POST" })
  .validator((data: EarlyAccessInput) => data)
  .handler(async ({ data }) => {
    const input =
      await import("#/domains/landing/early-access-input.mod.server");
    const parsed = input.parseEarlyAccessInput(data);
    if (parsed == null) {
      return { reason: "invalid", stored: false } as const;
    }
    const store =
      await import("#/domains/landing/early-access-store.mod.server");
    return store.storeEarlyAccessRecord({
      email: parsed.email,
      form: parsed.form,
      framework: parsed.framework,
      incident: parsed.incident,
    });
  });

export async function requestEarlyAccess(
  input: EarlyAccessInput,
): Promise<EarlyAccessResult> {
  try {
    return await submitEarlyAccess({ data: input });
  } catch (error: unknown) {
    if (error instanceof Error) {
      return { reason: "network", stored: false };
    }
    return { reason: "network", stored: false };
  }
}
