import { QueryClient } from "@tanstack/react-query";
import { createIsomorphicFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import type { TRPCClient } from "@trpc/client";
import {
  createTRPCClient,
  httpBatchStreamLink,
  localLink,
  routerType,
} from "@trpc/client";
import { parse, stringify } from "devalue";
import posthog from "posthog-js";

import type { AppRouter } from "#/shared/libs/trpc/routers/routers.mod.server";
import { appRouter } from "#/shared/libs/trpc/routers/routers.mod.server";
import { createTRPCRequestContext } from "#/shared/libs/trpc/utils/initializer/initializer.mod.server";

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

export function getRouterContext(trpcClient: TRPCClient<AppRouter>) {
  const queryClient = initializeQueryClient();

  return {
    queryClient,
    trpc: trpcClient,
  };
}

export const createRouterTRPCClient = createIsomorphicFn()
  .server(() => {
    const request = getRequest();
    return createTRPCClient({
      links: [
        localLink({
          // oxlint-disable-next-line typescript/require-await -- localLink requires a promise but this request context is synchronous.
          createContext: async () => createTRPCRequestContext(request),
          router: appRouter,
          transformer: TRPC_TRANSFORMER,
        }),
      ],
      router: routerType<AppRouter>(),
    });
  })
  .client(() => initializeTRPCClient(new URL(TRPC_PATH, location.origin)));
