import { useQueryClient as readCache } from "@tanstack/solid-query";
import type { QueryClient } from "@tanstack/solid-query";
import { QueryClient as NewQueryClient } from "@tanstack/solid-query";
import {
  createRootRouteWithContext as rootWithContext,
  useRouteContext,
} from "@tanstack/solid-router";

const Child = (_props: Record<string, unknown>) => <div />;
export const Route = rootWithContext<{
  queryClient: QueryClient;
  trpc: object;
}>()({});

export function RouteView() {
  const { trpc: routeRpc, queryClient: routeCache } = Route.useRouteContext()();
  return <Child transport={routeRpc} cache={routeCache} />;
}

export function ComponentView() {
  const cache = readCache();
  const context = Route.useRouteContext();
  const client = context().trpc;
  const alias = cache;
  return (
    <Child
      client={client}
      alias={alias}
      direct={readCache()}
      rpc={Route.useRouteContext()().trpc}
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
  const cache = readCache();
  return (
    <>
      <QueryClientProvider client={cache} />
      <providers.Query client={cache} />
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

export function RootContextView() {
  const context = useRouteContext({ from: "__root__" });
  return <Child transport={context().trpc} />;
}
