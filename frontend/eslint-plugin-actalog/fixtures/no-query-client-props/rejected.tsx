import { useQueryClient as readCache } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";
import { QueryClient as NewQueryClient } from "@tanstack/react-query";
import { createRootRouteWithContext as rootWithContext } from "@tanstack/react-router";

// @ts-expect-error TS2307: The fixture keeps the application import source without compiling the application.
import { trpcContext as rpc } from "#/shared/libs/trpc/client/client-runtime.mod";

const Child = (_props: Record<string, unknown>) => <div />;
export const Route = rootWithContext<{
  queryClient: QueryClient;
  trpc: object;
}>()({});

export function RouteView() {
  const { trpc: routeRpc, queryClient: routeCache } = Route.useRouteContext();
  return (
    <Child
      // eslint-disable-next-line actalog/no-query-client-props -- clientProp `routeRpc`
      transport={routeRpc}
      // eslint-disable-next-line actalog/no-query-client-props -- clientProp `routeCache`
      cache={routeCache}
    />
  );
}

export function ComponentView() {
  const cache: unknown = readCache();
  const client = rpc.useTRPC();
  const alias = cache;
  return (
    <Child
      // eslint-disable-next-line actalog/no-query-client-props -- clientProp `client` passes a query client through the `client`
      client={client}
      // eslint-disable-next-line actalog/no-query-client-props -- clientProp `alias`
      alias={alias}
      // eslint-disable-next-line actalog/no-query-client-props -- clientProp `rpc.useTRPC()`
      rpc={rpc.useTRPC()}
    />
  );
}

export function NamedProps() {
  return (
    <Child
      // eslint-disable-next-line actalog/no-query-client-props -- clientProp `"wrong"`
      trpc="wrong"
      // eslint-disable-next-line actalog/no-query-client-props -- clientProp `null`
      queryClient={null}
    />
  );
}

const useAppClient = (): QueryClient => new NewQueryClient();

export function TypedClients(
  maybeClient: QueryClient | undefined,
  tagged: QueryClient & { tag: string },
) {
  const custom = useAppClient();
  return (
    <Child
      // eslint-disable-next-line actalog/no-query-client-props -- clientProp `custom`
      custom={custom}
      // eslint-disable-next-line actalog/no-query-client-props -- clientProp `maybeClient`
      maybe={maybeClient}
      // eslint-disable-next-line actalog/no-query-client-props -- clientProp `tagged`
      tagged={tagged}
    />
  );
}

class TypedClient<Payload extends string> extends NewQueryClient {
  payload: Payload | undefined;
}
class NestedTypedClient extends TypedClient<string> {}

export function GenericClients(
  generic: TypedClient<string>,
  nestedGeneric: NestedTypedClient,
) {
  return (
    <Child
      // eslint-disable-next-line actalog/no-query-client-props -- clientProp `generic`
      generic={generic}
      // eslint-disable-next-line actalog/no-query-client-props -- clientProp `nestedGeneric`
      nestedGeneric={nestedGeneric}
      factory={TypedClient}
    />
  );
}

export function ConstrainedClient<Client extends QueryClient>(client: Client) {
  // eslint-disable-next-line actalog/no-query-client-props -- clientProp `client` passes a query client through the `value`
  return <Child value={client} />;
}

export function FalseProvider() {
  const QueryClientProvider = Child;
  const providers = { Query: Child };
  const trpcContext = { TRPCProvider: Child };
  const cache = readCache();
  return (
    <>
      {/* eslint-disable-next-line actalog/no-query-client-props -- clientProp `cache` passes a query client through the `client` */}
      <QueryClientProvider client={cache} />
      {/* eslint-disable-next-line actalog/no-query-client-props -- clientProp `cache` passes a query client through the `client` */}
      <providers.Query client={cache} />
      {/* eslint-disable-next-line actalog/no-query-client-props -- clientProp `cache` passes a query client through the `queryClient` */}
      <trpcContext.TRPCProvider queryClient={cache} />
    </>
  );
}

export function UntypedProvider(Provider: any, cache: QueryClient) {
  // eslint-disable-next-line actalog/no-query-client-props -- clientProp `cache` passes a query client through the `client`
  return <Provider client={cache} />;
}

export function BareClientProps() {
  return (
    <>
      {/* eslint-disable-next-line actalog/no-query-client-props -- clientProp `queryClient` passes a query client through the `queryClient` */}
      <Child queryClient />
    </>
  );
}
