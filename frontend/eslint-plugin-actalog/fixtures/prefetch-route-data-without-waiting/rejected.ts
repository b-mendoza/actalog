import { QueryClient, queryOptions } from "@tanstack/react-query";
import {
  createFileRoute as fileRoute,
  createRootRoute as rootRoute,
  createRootRouteWithContext as rootWithContext,
} from "@tanstack/react-router";

const options = queryOptions({ queryKey: ["fixture"], queryFn: () => "ready" });

export const Root = rootWithContext<{ queryClient: QueryClient }>()({
  async loader({ context }) {
    const { queryClient: cache } = context;
    // eslint-disable-next-line actalog/prefetch-route-data-without-waiting -- wait `cache.query(options)`
    await cache.query(options).catch(() => null);
    // eslint-disable-next-line actalog/prefetch-route-data-without-waiting -- wait `cache.prefetchQuery(options)`
    return cache.prefetchQuery(options);
  },
});

export const File = fileRoute("/prefetch-negative")({
  loader(input) {
    const { context: routeContext } = input;
    const { queryClient: cache } = routeContext;
    // eslint-disable-next-line actalog/prefetch-route-data-without-waiting -- uncaught `cache.query(options)`
    void cache.query(options);
  },
});

export const Returned = rootRoute({
  beforeLoad: () => ({ queryClient: new QueryClient() }),
  // eslint-disable-next-line actalog/prefetch-route-data-without-waiting -- wait `context.queryClient.query(options)`
  loader: ({ context }) => context.queryClient.query(options),
});

export const Chained = rootWithContext<{ queryClient: QueryClient }>()({
  async loader({ context }) {
    const { queryClient } = context;
    // eslint-disable-next-line actalog/prefetch-route-data-without-waiting -- uncaught `queryClient.query(options)`
    void queryClient.query(options).catch();
    // eslint-disable-next-line actalog/prefetch-route-data-without-waiting -- uncaught `queryClient.query(options)`
    void queryClient.query(options).catch(null);
    // eslint-disable-next-line actalog/prefetch-route-data-without-waiting -- uncaught `queryClient.query(options)`
    void queryClient.query(options).catch(undefined);
    // eslint-disable-next-line actalog/prefetch-route-data-without-waiting -- wait `queryClient["fetchQuery"](options)`
    return await queryClient["fetchQuery"](options);
  },
});

const laterOptions = (required: string) =>
  queryOptions({ queryKey: ["later", required], queryFn: () => required });

export const WaitedDependency = rootWithContext<{ queryClient: QueryClient }>()(
  {
    async loader({ context: { queryClient: cache } }) {
      const required = await cache.ensureQueryData(options);
      // eslint-disable-next-line actalog/prefetch-route-data-without-waiting -- wait `cache.query(laterOptions(required))`
      await cache.query(laterOptions(required));
    },
  },
);

export const OutsideQuery = rootWithContext<{ queryClient: QueryClient }>()({
  async loader({ context: { queryClient: cache } }) {
    // eslint-disable-next-line actalog/prefetch-route-data-without-waiting -- wait `cache.ensureQueryData(options)`
    const required = await cache.ensureQueryData(options);
    return laterOptions(required);
  },
});

export const UncaughtDependency = rootWithContext<{
  queryClient: QueryClient;
}>()({
  async loader({ context: { queryClient: cache } }) {
    const required = await cache.ensureQueryData(options);
    // eslint-disable-next-line actalog/prefetch-route-data-without-waiting -- uncaught `cache.query(laterOptions(required))`
    void cache.query(laterOptions(required));
  },
});

export const ShadowedResult = rootWithContext<{ queryClient: QueryClient }>()({
  async loader({ context: { queryClient: cache } }) {
    // eslint-disable-next-line actalog/prefetch-route-data-without-waiting -- wait `cache.ensureQueryData(options)`
    const required = await cache.ensureQueryData(options);
    {
      const required = "unrelated";
      void cache.query(laterOptions(required)).catch(() => null);
    }
    return required;
  },
});

export const NonConstResults = rootWithContext<{ queryClient: QueryClient }>()({
  async loader({ context: { queryClient: cache } }) {
    // eslint-disable-next-line actalog/prefetch-route-data-without-waiting -- wait `cache.ensureQueryData(options)`
    let mutable = await cache.ensureQueryData(options);
    void cache.query(laterOptions(mutable)).catch(() => null);
    // eslint-disable-next-line actalog/prefetch-route-data-without-waiting -- wait `cache.ensureQueryData(options)`
    const { length } = await cache.ensureQueryData(options);
    void cache.query(laterOptions(String(length))).catch(() => null);
  },
});

export const WrappedAwait = rootWithContext<{ queryClient: QueryClient }>()({
  async loader({ context: { queryClient: cache } }) {
    // eslint-disable-next-line actalog/prefetch-route-data-without-waiting -- wait `cache.ensureQueryData(options)`
    const required = String(await cache.ensureQueryData(options));
    void cache.query(laterOptions(required)).catch(() => null);
  },
});

declare module "@tanstack/react-router" {
  interface FileRoutesByPath {
    "/prefetch-negative": {
      id: "/prefetch-negative";
      path: "/prefetch-negative";
      fullPath: "/prefetch-negative";
      parentRoute: typeof Root;
      preLoaderRoute: typeof Root;
    };
  }
}

export const SeparateLoaders = rootWithContext<{ queryClient: QueryClient }>()({
  async loader({ context: { queryClient } }) {
    // eslint-disable-next-line actalog/prefetch-route-data-without-waiting -- wait `queryClient.ensureQueryData(options)`
    const required = await queryClient.ensureQueryData(options);
    return rootWithContext<{ queryClient: QueryClient }>()({
      loader({ context: { queryClient } }) {
        void queryClient.query(laterOptions(required)).catch(() => null);
      },
    });
  },
});
