import type { QueryClient } from "@tanstack/react-query";
import type { TRPCClient } from "@trpc/client";

import { trpcContext } from "#/shared/libs/trpc/client/client-runtime.mod";
import type { AppRouter } from "#/shared/libs/trpc/routers/routers.mod.server";

interface TRPCProviderProps extends React.PropsWithChildren {
  queryClient: QueryClient;
  trpcClient: TRPCClient<AppRouter>;
}

export const TRPCProvider = (props: TRPCProviderProps): React.JSX.Element => {
  const { queryClient, trpcClient, children } = props;

  return (
    <trpcContext.TRPCProvider trpcClient={trpcClient} queryClient={queryClient}>
      {children}
    </trpcContext.TRPCProvider>
  );
};
