import { TRPCError } from "@trpc/server";
import * as Schema from "effect/Schema";

import { getHealth } from "#/shared/libs/http/http-client.mod.server";
import {
  createTRPCRouter,
  publicProcedure,
} from "#/shared/libs/trpc/utils/initializer/initializer.mod.server";

export const BACKEND_HEALTH_CHECK_FAILURE_MESSAGE =
  "The backend health check failed. Try again later.";

const messageResponseSchema = Schema.Struct({
  status: Schema.Literal("reachable"),
});

export type MessageResponse = typeof messageResponseSchema.Type;

function createBadGatewayError(cause: unknown): TRPCError {
  return new TRPCError({
    cause,
    code: "BAD_GATEWAY",
    message: BACKEND_HEALTH_CHECK_FAILURE_MESSAGE,
  });
}

export const productsRouter = createTRPCRouter({
  getMessage: publicProcedure.query(async ({ ctx, signal }) =>
    ctx.runtime.run("products.getMessage", getHealth(messageResponseSchema), {
      signal,
      toRejection: createBadGatewayError,
    }),
  ),
});
