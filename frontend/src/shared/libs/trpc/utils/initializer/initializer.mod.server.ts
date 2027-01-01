import { initTRPC } from "@trpc/server";
import { parse, stringify } from "devalue";

import type { RequestRuntime } from "#/shared/libs/effect/request-runtime.mod.server";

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
  transformer: {
    deserialize: parse,
    serialize: stringify,
  },
});

export const { createCallerFactory, router: createTRPCRouter } = t;

export const publicProcedure = t.procedure;
