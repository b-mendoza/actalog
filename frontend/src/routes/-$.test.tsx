import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { createTRPCOptionsProxy } from "@trpc/tanstack-react-query";
import { expect, test } from "vitest";

import { NOT_FOUND_DOCUMENT_TITLE } from "#/domains/landing/site-metadata.mod";
import { Route } from "#/routes/$";
import { routeTree } from "#/routeTree.gen";
import { initializeTRPCClient } from "#/shared/libs/trpc/client/client-runtime.mod";

test("the catch-all route gives each head its own title record", async () => {
  const queryClient = new QueryClient();
  const client = initializeTRPCClient(
    new URL("https://frontend.test/api/trpc"),
  );
  const router = createRouter({
    routeTree,
    context: {
      queryClient,
      trpc: createTRPCOptionsProxy({ queryClient, client }),
    },
  });
  const match = router
    .matchRoutes("/missing")
    .find((item) => item.routeId === "/$");
  const { head } = Route.options;
  expect.assert(match != null && head != null);
  const input = { match, matches: [match], params: match.params };
  const first = await head(input);
  expect(first.meta).toStrictEqual([{ title: NOT_FOUND_DOCUMENT_TITLE }]);
  const title = first.meta?.[0];
  expect.assert(title != null && "title" in title);
  title.title = "Changed title";
  const second = await head(input);
  expect(second.meta).not.toBe(first.meta);
  expect(second.meta).toStrictEqual([{ title: NOT_FOUND_DOCUMENT_TITLE }]);
});
