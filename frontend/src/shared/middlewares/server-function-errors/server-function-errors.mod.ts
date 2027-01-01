import { isNotFound } from "@tanstack/react-router";
import { createMiddleware, getGlobalStartContext } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";

import type { RequestRuntime } from "#/shared/libs/effect/request-runtime.mod.server";

const SAFE_ERROR_MESSAGE = "The request could not be completed.";

function isPassthroughFailure(
  reason: unknown,
  runtime: RequestRuntime | undefined,
  signal: AbortSignal,
): boolean {
  return (
    reason instanceof Response ||
    isNotFound(reason) ||
    runtime?.hasReported(reason) === true ||
    signal.aborted
  );
}

export const serverFunctionErrorsMiddleware = createMiddleware({
  type: "function",
}).server(async ({ next }) => {
  const pending = next();
  const [settled] = await Promise.allSettled([pending]);
  if (settled.status === "fulfilled") {
    return settled.value;
  }
  const reason: unknown = settled.reason;
  const runtime = getGlobalStartContext()?.runtime;
  if (isPassthroughFailure(reason, runtime, getRequest().signal)) {
    return pending;
  }
  runtime?.report("server.function", reason);
  throw new Error(SAFE_ERROR_MESSAGE, { cause: reason });
});
