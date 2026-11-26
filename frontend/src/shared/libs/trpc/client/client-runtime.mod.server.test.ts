import type { QueryClient } from "@tanstack/react-query";
import { createServerEntry } from "@tanstack/react-start/server-entry";
import { stringify } from "devalue";
import { expect, test } from "vitest";

import {
  getRouterContext,
  initializeTRPCClient,
} from "#/shared/libs/trpc/client/client-runtime.mod";

const ONE_MINUTE_MS = 60_000;

test("each server request owns its query cache and uses the configured hydration defaults", async () => {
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
  const defaults = second.getDefaultOptions();
  expect(defaults.queries?.staleTime).toBe(ONE_MINUTE_MS);
  const serialize = defaults.dehydrate?.serializeData;
  const deserialize = defaults.hydrate?.deserializeData;
  expect.assert(serialize != null && deserialize != null);
  const date = new Date("2026-01-01T00:00:00Z");
  const serializedDate = stringify(date);
  expect(serialize(date)).toBe(serializedDate);
  expect(deserialize(serializedDate)).toStrictEqual(date);
});
