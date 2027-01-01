import { createRouter } from "@tanstack/solid-router";
import { setupRouterSsrQueryIntegration } from "@tanstack/solid-router-ssr-query";

import { routeTree } from "#/routeTree.gen";
import {
  createRouterTRPCClient,
  getRouterContext,
} from "#/shared/libs/trpc/client/client-runtime.mod";

export const getRouter = () => {
  const trpcClient = createRouterTRPCClient();

  const routerContext = getRouterContext(trpcClient);

  const router = createRouter({
    context: routerContext,
    defaultPreload: "viewport",
    routeTree,
    scrollRestoration: true,
  });

  setupRouterSsrQueryIntegration({
    queryClient: routerContext.queryClient,
    router,
  });

  return router;
};
