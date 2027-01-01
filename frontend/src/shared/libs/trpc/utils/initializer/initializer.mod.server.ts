import { initTRPC, TRPCError } from "@trpc/server";
import { parse, stringify } from "devalue";

import type { RequestRuntime } from "#/shared/libs/effect/request-runtime.mod.server";

const SAFE_INTERNAL_ERROR_MESSAGE = "The request could not be completed.";
const TRPC_TRANSFORMER = {
  deserialize: parse,
  serialize: stringify,
};

interface TRPCRequestContext {
  readonly runtime: RequestRuntime;
  readonly signal: AbortSignal;
}

export const createTRPCRequestContext = (
  request: Request,
  runtime: RequestRuntime,
): TRPCRequestContext => ({
  runtime,
  signal: request.signal,
});

const t = initTRPC.context<TRPCRequestContext>().create({
  errorFormatter({ error, shape }) {
    const data = { ...shape.data };
    delete data.stack;
    const message =
      error.code === "INTERNAL_SERVER_ERROR"
        ? SAFE_INTERNAL_ERROR_MESSAGE
        : shape.message;
    return { ...shape, data, message };
  },
  transformer: TRPC_TRANSFORMER,
});

const reportUnexpectedProcedureError = t.middleware(async ({ ctx, next }) => {
  const result = await next();
  if (!result.ok && result.error.code === "INTERNAL_SERVER_ERROR") {
    const { error } = result;
    if (!ctx.signal.aborted) {
      ctx.runtime.report("trpc", error.cause ?? error);
    }
    throw new TRPCError({
      cause: error,
      code: "INTERNAL_SERVER_ERROR",
      message: SAFE_INTERNAL_ERROR_MESSAGE,
    });
  }
  return result;
});

export const { createCallerFactory, router: createTRPCRouter } = t;

export const publicProcedure = t.procedure.use(reportUnexpectedProcedureError);
