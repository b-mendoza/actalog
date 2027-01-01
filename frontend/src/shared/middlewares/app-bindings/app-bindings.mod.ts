import { createMiddleware } from "@tanstack/react-start";

import { INTERNAL_SERVER_ERROR_STATUS_CODE } from "#/shared/constants/http/status-codes/status-codes.mod";
import { openRequest } from "#/shared/libs/effect/request-runtime.mod.server";

const CLIENT_CLOSED_REQUEST_STATUS_CODE = 499;
const SAFE_ERROR_MESSAGE = "The request could not be completed.";
const INTERNAL_SERVER_ERROR_INIT = {
  status: INTERNAL_SERVER_ERROR_STATUS_CODE,
} as const;

type RequestLifecycle = Exclude<ReturnType<typeof openRequest>, Response>;

function isPassthroughFailure(reason: unknown, signal: AbortSignal): boolean {
  return reason instanceof Response || signal.aborted;
}

function finishPassthroughFailure(
  finish: RequestLifecycle["finish"],
  reason: unknown,
): void {
  finish(
    reason instanceof Response
      ? reason.status
      : CLIENT_CLOSED_REQUEST_STATUS_CODE,
  );
}

export const appBindingsMiddleware = createMiddleware({
  type: "request",
}).server(async ({ next, request }) => {
  const lifecycle = openRequest(request, process.env);
  if (lifecycle instanceof Response) {
    return lifecycle;
  }
  const { finish, runtime } = lifecycle;
  const invokeNext = async () => next({ context: { runtime } });
  const pending = invokeNext();
  const [settled] = await Promise.allSettled([pending]);
  if (settled.status === "rejected") {
    const reason: unknown = settled.reason;
    if (isPassthroughFailure(reason, request.signal)) {
      finishPassthroughFailure(finish, reason);
      return pending;
    }
    runtime.report("request", reason);
    finish(INTERNAL_SERVER_ERROR_STATUS_CODE);
    return new Response(SAFE_ERROR_MESSAGE, INTERNAL_SERVER_ERROR_INIT);
  }
  finish(settled.value.response.status);
  return settled.value;
});
