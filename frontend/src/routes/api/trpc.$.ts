import { createFileRoute } from "@tanstack/react-router";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";

import type { RequestRuntime } from "#/shared/libs/effect/request-runtime.mod.server";
import { appRouter } from "#/shared/libs/trpc/routers/routers.mod.server";
import { createTRPCRequestContext } from "#/shared/libs/trpc/utils/initializer/initializer.mod.server";

const TRPC_ENDPOINT = "/api/trpc";

export const Route = createFileRoute("/api/trpc/$")({
  server: {
    handlers: {
      async GET(context) {
        return trpcRequestHandler(context.request, context.context.runtime);
      },
      async POST(context) {
        return trpcRequestHandler(context.request, context.context.runtime);
      },
    },
  },
});

async function trpcRequestHandler(request: Request, runtime: RequestRuntime) {
  return fetchRequestHandler({
    createContext: () => createTRPCRequestContext(request, runtime),
    endpoint: TRPC_ENDPOINT,
    req: request,
    router: appRouter,
  });
}
