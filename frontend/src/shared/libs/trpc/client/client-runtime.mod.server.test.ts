import type { QueryClient } from "@tanstack/react-query";
import { createServerEntry } from "@tanstack/react-start/server-entry";
import { expect, test } from "vitest";

import {
  getRouterContext,
  initializeTRPCClient,
  ONE_MINUTE_STALE_TIME,
} from "#/shared/libs/trpc/client/client-runtime.mod";

const EXPECTED_STALE_TIME_MS = 60_000;

test("each server request owns its query cache", async () => {
  const clients: QueryClient[] = [];
  const entry = createServerEntry({
    fetch(request) {
      const client = initializeTRPCClient(new URL("/api/trpc", request.url));
      clients.push(getRouterContext(client).queryClient);
      return new Response();
    },
  });
  await entry.fetch(new Request("https://frontend.test/first"));
  const [first] = clients;
  expect.assert(first != null);
  const queryKey = ["request-local"];
  first.setQueryData(queryKey, "first request");
  await entry.fetch(new Request("https://frontend.test/second"));
  const [, second] = clients;
  expect.assert(second != null);
  expect(second.getQueryData(queryKey)).toBeUndefined();
  expect(ONE_MINUTE_STALE_TIME).toBe(EXPECTED_STALE_TIME_MS);
  expect(second.getDefaultOptions().queries?.staleTime).toBe(
    ONE_MINUTE_STALE_TIME,
  );
});
