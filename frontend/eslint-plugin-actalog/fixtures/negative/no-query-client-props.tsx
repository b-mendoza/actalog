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
  return <Child transport={routeRpc} cache={routeCache} />;
}

export function ComponentView() {
  const cache = readCache();
  const client = rpc.useTRPC();
  const alias = cache;
  return (
    <Child
      client={client}
      alias={alias}
      direct={readCache()}
      rpc={rpc.useTRPC()}
    />
  );
}

export function NamedProps() {
  return <Child trpc="wrong" queryClient={null} />;
}

const useAppClient = (): QueryClient => new NewQueryClient();
class AppClient extends NewQueryClient {}
class NestedClient extends AppClient {}

export function TypedClients(
  maybeClient: QueryClient | undefined,
  tagged: QueryClient & { tag: string },
) {
  const constructed = new NewQueryClient();
  const custom = useAppClient();
  const subclass = new AppClient();
  const nested = new NestedClient();
  return (
    <Child
      constructed={constructed}
      custom={custom}
      subclass={subclass}
      nested={nested}
      maybe={maybeClient}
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
      generic={generic}
      nestedGeneric={nestedGeneric}
      factory={TypedClient}
    />
  );
}

export function ConstrainedClient<Client extends QueryClient>(client: Client) {
  return <Child value={client} />;
}

export function FalseProvider() {
  const QueryClientProvider = Child;
  const providers = { Query: Child };
  const trpcContext = { TRPCProvider: Child };
  const cache = readCache();
  return (
    <>
      <QueryClientProvider client={cache} />
      <providers.Query client={cache} />
      <trpcContext.TRPCProvider queryClient={cache} />
    </>
  );
}

export function UntypedProvider(Provider: any, cache: QueryClient) {
  return <Provider client={cache} />;
}

export function BareClientProps() {
  return (
    <>
      <Child trpc />
      <Child queryClient />
    </>
  );
}

export function MappedClient(cache: Readonly<QueryClient>) {
  return <Child cache={cache} />;
}
