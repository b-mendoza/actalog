import { QueryClient } from "@tanstack/react-query";
import {
  createIsomorphicFn,
  getGlobalStartContext,
} from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import type { TRPCClient } from "@trpc/client";
import {
  createTRPCClient,
  httpBatchStreamLink,
  routerType,
} from "@trpc/client";
import {
  createTRPCContext,
  createTRPCOptionsProxy,
} from "@trpc/tanstack-react-query";
import { parse, stringify } from "devalue";
import posthog from "posthog-js";

import type { AppRouter } from "#/shared/libs/trpc/routers/routers.mod.server";
import { appRouter } from "#/shared/libs/trpc/routers/routers.mod.server";
import { createTRPCRequestContext } from "#/shared/libs/trpc/utils/initializer/initializer.mod.server";

export const trpcContext = createTRPCContext<AppRouter>();

export const ONE_MINUTE_STALE_TIME = 60_000;

const QUERY_CLIENT_OPTIONS = {
  defaultOptions: {
    queries: { staleTime: ONE_MINUTE_STALE_TIME },
  },
};

const createQueryClient = () => new QueryClient(QUERY_CLIENT_OPTIONS);

const browserQueryClient: { current: QueryClient | null } = { current: null };

// The server creates one QueryClient for each request.
// The browser reuses one QueryClient so an initial render that suspends
// does not create a new client.
const initializeQueryClient = createIsomorphicFn()
  .server(createQueryClient)
  .client(() => {
    browserQueryClient.current ??= createQueryClient();

    return browserQueryClient.current;
  });

const TRPC_PATH = "/api/trpc";
const MISSING_REQUEST_CONTEXT_ERROR = "Request context is unavailable.";

export const getBaseTRPCURL = createIsomorphicFn()
  .server(() => {
    const request = getRequest();

    const requestURL = new URL(request.url);

    return new URL(TRPC_PATH, requestURL.origin);
  })
  .client(() => new URL(TRPC_PATH, location.origin));

const TRPC_TRANSFORMER = { deserialize: parse, serialize: stringify };

export const initializeTRPCClient = (trpcURL: URL) => {
  return createTRPCClient({
    links: [
      httpBatchStreamLink({
        headers() {
          if (!posthog.__loaded) {
            return new Headers();
          }
          const distinctId = posthog.get_distinct_id();
          const sessionId = posthog.get_session_id();
          return new Headers({
            "X-POSTHOG-DISTINCT-ID": distinctId,
            "X-POSTHOG-SESSION-ID": sessionId,
          });
        },
        transformer: TRPC_TRANSFORMER,
        url: trpcURL,
      }),
    ],
    router: routerType<AppRouter>(),
  });
};

const initializeTRPCOptionsProxy = createIsomorphicFn()
  .client((queryClient: QueryClient, trpcClient: TRPCClient<AppRouter>) => {
    return createTRPCOptionsProxy({
      client: trpcClient,
      queryClient,
    });
  })
  .server((queryClient) => {
    const request = getRequest();

    return createTRPCOptionsProxy({
      ctx: () => {
        const runtime = getGlobalStartContext()?.runtime;
        if (runtime == null) {
          throw new Error(MISSING_REQUEST_CONTEXT_ERROR);
        }
        return createTRPCRequestContext(request, runtime);
      },
      queryClient,
      router: appRouter,
    });
  });

export function getRouterContext(trpcClient: TRPCClient<AppRouter>) {
  const queryClient = initializeQueryClient();

  return {
    queryClient,
    trpc: initializeTRPCOptionsProxy(queryClient, trpcClient),
  };
}
