import { createTRPCClient, httpBatchStreamLink } from "@trpc/client";
import { createTRPCContext } from "@trpc/tanstack-react-query";
import { parse, stringify } from "devalue";

import { getPostHogBrowserInstance } from "#/shared/config/posthog/posthog-browser-instance.mod";
import type { AppRouter } from "#/shared/libs/trpc/routers/routers.mod.server";

export const trpcContext = createTRPCContext<AppRouter>();

export const initializeTRPCClient = (trpcURL: URL) => {
  return createTRPCClient<AppRouter>({
    links: [
      httpBatchStreamLink({
        headers() {
          return readPostHogRequestHeaders();
        },
        transformer: {
          deserialize: parse,
          serialize: stringify,
        },
        url: trpcURL,
      }),
    ],
  });
};

function readPostHogRequestHeaders(): Headers {
  const posthog = getPostHogBrowserInstance();
  if (posthog == null) {
    return new Headers();
  }
  const isLoaded = posthog.__loaded;
  if (!isLoaded) {
    return new Headers();
  }
  try {
    const headers = new Headers({
      "X-POSTHOG-DISTINCT-ID": posthog.get_distinct_id(),
    });
    try {
      headers.set("X-POSTHOG-SESSION-ID", posthog.get_session_id());
    } catch (error: unknown) {
      if (error instanceof Error) {
        return headers;
      }
      return headers;
    }
    return headers;
  } catch (error: unknown) {
    if (error instanceof Error) {
      return new Headers();
    }
    return new Headers();
  }
}
