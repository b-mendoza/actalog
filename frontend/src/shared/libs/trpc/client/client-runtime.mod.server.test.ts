import type { QueryClient } from "@tanstack/react-query";
import { createServerEntry } from "@tanstack/react-start/server-entry";
import { stringify } from "devalue";
import { expect, test } from "vitest";

import {
  getRouterContext,
  initializeTRPCClient,
} from "#/shared/libs/trpc/client/client-runtime.mod";

const ONE_MINUTE_MS = 60_000;

test("each server request owns its query and hydration defaults", async () => {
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
  const firstDefaults = first.getDefaultOptions();
  expect.assert(firstDefaults.queries != null);
  firstDefaults.queries.staleTime = 0;
  await entry.fetch(new Request("https://frontend.test/second"));
  const [, second] = clients;
  expect.assert(second != null);
  const defaults = second.getDefaultOptions();
  expect(defaults.queries).not.toBe(firstDefaults.queries);
  expect(defaults.queries?.staleTime).toBe(ONE_MINUTE_MS);
  expect(defaults.hydrate).not.toBe(firstDefaults.hydrate);
  expect(defaults.dehydrate).not.toBe(firstDefaults.dehydrate);
  const serialize = defaults.dehydrate?.serializeData;
  const deserialize = defaults.hydrate?.deserializeData;
  expect.assert(serialize != null && deserialize != null);
  const date = new Date("2026-01-01T00:00:00Z");
  const serializedDate = stringify(date);
  expect(serialize(date)).toBe(serializedDate);
  expect(deserialize(serializedDate)).toStrictEqual(date);
});
