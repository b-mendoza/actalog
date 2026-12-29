import { initTRPC } from "@trpc/server";
import { parse, stringify } from "devalue";

interface TRPCRequestContext {
  signal: AbortSignal;
}

export const createTRPCRequestContext = (
  request: Request,
): TRPCRequestContext => ({
  signal: request.signal,
});

const t = initTRPC.context<TRPCRequestContext>().create({
  transformer: {
    deserialize: parse,
    serialize: stringify,
  },
});

export const {
  router: createTRPCRouter,

  // Server callers use the router directly rather than the browser transport.
  createCallerFactory,
} = t;

export const publicProcedure = t.procedure;
