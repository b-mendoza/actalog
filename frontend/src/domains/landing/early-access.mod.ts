import { createServerFn } from "@tanstack/react-start";
import * as Schema from "effect/Schema";

import type { EarlyAccessInput } from "#/domains/landing/early-access-form.mod";
import { getAppBindings } from "#/shared/middlewares/app-bindings/app-bindings.mod";

const earlyAccessServerResultSchema = Schema.Union([
  Schema.Struct({
    stored: Schema.Literal(true),
  }),
  Schema.Struct({
    reason: Schema.Literals(["invalid", "network", "server"]),
    stored: Schema.Literal(false),
  }),
]);

export type EarlyAccessServerResult = typeof earlyAccessServerResultSchema.Type;

type EarlyAccessFailureResult = Extract<
  EarlyAccessServerResult,
  { readonly stored: false }
>;

export type EarlyAccessResult =
  | Extract<EarlyAccessServerResult, { readonly stored: true }>
  | (EarlyAccessFailureResult & { readonly reference?: string });

const REQUEST_ID_HEADER = "X-Request-ID";
const REQUEST_ID_PATTERN = /^[0-9a-f]{32}$/v;
const REFERENCE_LENGTH = 16;

const NETWORK_RESULT = {
  reason: "network",
  stored: false,
} satisfies EarlyAccessFailureResult;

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

function parseReference(response: Response): string | undefined {
  const requestId = response.headers.get(REQUEST_ID_HEADER);
  return requestId != null && REQUEST_ID_PATTERN.test(requestId)
    ? requestId.slice(0, REFERENCE_LENGTH)
    : undefined;
}

function createResponseTracker() {
  let isOk = false;
  let reference: string | undefined = undefined;
  return {
    isOk: () => isOk,
    readReference: () => reference,
    record: (response: Response): void => {
      const { ok } = response;
      isOk = ok;
      reference = parseReference(response);
    },
  };
}

function decodeServerResult(raw: unknown): EarlyAccessServerResult | undefined {
  const decoded = Schema.decodeUnknownResult(earlyAccessServerResultSchema)(
    raw,
  );
  return decoded._tag === "Success" ? decoded.success : undefined;
}

function withReference(
  result: EarlyAccessFailureResult,
  reference: string | undefined,
): EarlyAccessResult {
  return reference == null ? result : { ...result, reference };
}

export async function requestEarlyAccess(
  input: EarlyAccessInput,
): Promise<EarlyAccessResult> {
  const tracker = createResponseTracker();
  const transport = async (
    url: Parameters<typeof fetch>[0],
    init?: Parameters<typeof fetch>[1],
  ): Promise<Response> => {
    const response = await fetch(url, init);
    tracker.record(response);
    return response;
  };
  try {
    const reply: unknown = await submitEarlyAccess({
      data: input,
      fetch: transport,
    });
    const result = tracker.isOk() ? decodeServerResult(reply) : undefined;
    if (result == null) {
      return withReference(NETWORK_RESULT, tracker.readReference());
    }
    return result.stored
      ? result
      : withReference(result, tracker.readReference());
  } catch {
    return withReference(NETWORK_RESULT, tracker.readReference());
  }
}
