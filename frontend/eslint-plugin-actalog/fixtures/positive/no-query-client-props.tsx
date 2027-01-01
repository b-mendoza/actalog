import {
  QueryClient,
  QueryClientProvider as CacheProvider,
} from "@tanstack/solid-query";
import type { ParentProps } from "solid-js";

const Child = (_props: Record<string, unknown>) => <div />;
const cache = new QueryClient();

export function Providers({ children }: ParentProps) {
  return <CacheProvider client={cache}>{children}</CacheProvider>;
}

export function ObjectProvider() {
  const providers = { Query: CacheProvider };
  return <providers.Query client={cache} />;
}

export function TypedProvider({
  Provider,
}: {
  Provider: typeof CacheProvider;
}) {
  return <Provider client={cache} />;
}

export function OtherValues(loose: any, unknownValue: unknown) {
  const lookAlike = { getQueryData: () => undefined, clear: () => undefined };
  return (
    <Child
      cache={lookAlike}
      loose={loose}
      unknownValue={unknownValue}
      text="cache"
      enabled
    />
  );
}

export function MappedLookAlike(
  cache: Readonly<{ getQueryCache(): undefined }>,
) {
  return <Child cache={cache} />;
}

export function ShadowedHook(useQueryClient: () => string) {
  const cache = useQueryClient();
  return <Child value={cache} />;
}

export function UnrelatedRoute(Route: {
  useRouteContext(): () => { trpc: string; queryClient: string };
}) {
  const { trpc, queryClient } = Route.useRouteContext()();
  return <Child first={trpc} second={queryClient} />;
}

class Derived extends QueryClient {
  static getQueryCache() {
    return null;
  }
}

export function ConstructorValue() {
  return <Child value={Derived} />;
}
