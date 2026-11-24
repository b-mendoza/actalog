import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { createTRPCOptionsProxy } from "@trpc/tanstack-react-query";
import { expect, test } from "vitest";

import { LANDING_STATIC_META } from "#/domains/landing/site-metadata.mod";
import { Route } from "#/routes/index";
import { routeTree } from "#/routeTree.gen";
import { initializeTRPCClient } from "#/shared/libs/trpc/client/client-runtime.mod";

test("the index returns static metadata without loader data and the loaded canonical URL", async () => {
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
  const match = router.matchRoutes("/").find((item) => item.routeId === "/");
  const { head } = Route.options;
  expect.assert(match != null && head != null);
  const input = { match, matches: [match], params: match.params };
  const first = await head(input);
  const second = await head(input);
  expect(second).not.toBe(first);
  expect(first.meta).toStrictEqual(LANDING_STATIC_META);
  expect(second.meta).toStrictEqual(LANDING_STATIC_META);

  const loaded = await head({
    ...input,
    loaderData: {
      siteUrl: "https://alternate.test",
      contactUrl: "https://contact.test",
      privacyContactEmail: "privacy@example.test",
    },
  });
  expect(loaded.links?.find((link) => link?.rel === "canonical")?.href).toBe(
    "https://alternate.test/",
  );
});
