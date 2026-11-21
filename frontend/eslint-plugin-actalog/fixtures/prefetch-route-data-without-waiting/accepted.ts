import { queryOptions } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";
import { createRootRouteWithContext as rootWithContext } from "@tanstack/react-router";

const options = queryOptions({ queryKey: ["fixture"], queryFn: () => "ready" });

export const Route = rootWithContext<{ queryClient: QueryClient }>()({
  async loader({ context }) {
    const { queryClient: cache } = context;
    await cache.invalidateQueries();
  },
  async beforeLoad({ context }) {
    return context.queryClient.query(options);
  },
});

const laterOptions = (required: string) =>
  queryOptions({ queryKey: ["later", required], queryFn: () => required });

export const DependentQuery = rootWithContext<{ queryClient: QueryClient }>()({
  async loader({ context }) {
    const { queryClient } = context;
    const required = await queryClient.ensureQueryData(options);
    void queryClient.query(laterOptions(required)).catch(() => null);
  },
});

export const ShadowedClient = rootWithContext<{ queryClient: QueryClient }>()({
  async loader() {
    const queryClient = { query: () => Promise.resolve("unrelated") };
    await queryClient.query();
  },
});

export function localFactory(
  rootWithContext: () => (config: {
    loader(input: { context: { queryClient: QueryClient } }): Promise<string>;
  }) => unknown,
) {
  return rootWithContext()({
    loader: async ({ context }) => context.queryClient.query(options),
  });
}

export function notARoute(queryClient: QueryClient) {
  return {
    async loader() {
      return queryClient.query(options);
    },
  };
}
