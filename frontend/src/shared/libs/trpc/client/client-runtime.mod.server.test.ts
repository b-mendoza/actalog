import type { QueryClient } from "@tanstack/solid-query";
import { createServerEntry } from "@tanstack/solid-start/server-entry";
import type { HttpResponseResolver } from "msw";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";

import type { MessageResponse } from "#/domains/products/products-router.mod.server";
import {
  createRouterTRPCClient,
  getRouterContext,
  initializeTRPCClient,
  ONE_MINUTE_STALE_TIME,
} from "#/shared/libs/trpc/client/client-runtime.mod";
import { appBindingsMiddleware } from "#/shared/middlewares/app-bindings/app-bindings.mod";

const EXPECTED_STALE_TIME_MS = 60_000;
const OK_STATUS = 200;

const server = setupServer();

beforeAll(() => {
  server.listen({ onUnhandledFrame: "error" });
});

afterEach(() => {
  vi.unstubAllEnvs();
  server.resetHandlers();
});

afterAll(() => {
  server.close();
});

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

test("router context calls health in-process for the current request", async () => {
  vi.stubEnv("NODE_ENV", "test");
  vi.stubEnv("BACKEND_URL", "https://backend.test/");
  vi.stubEnv("POSTHOG_PROJECT_TOKEN", "phc_test_public_token");
  vi.stubEnv("CONTACT_URL", "mailto:owner@actalog.test");
  vi.stubEnv("EARLY_ACCESS_ENDPOINT", "https://lists.test/early-access");
  vi.stubEnv("SITE_URL", "https://actalog.com");
  vi.stubEnv("PRIVACY_CONTACT_EMAIL", "owner@actalog.test");

  const response: MessageResponse = { status: "reachable" };
  const healthHandler = vi.fn<HttpResponseResolver>(() =>
    HttpResponse.json(response),
  );
  server.use(http.get("https://backend.test/api/health", healthHandler));

  const handler = appBindingsMiddleware.options.server;
  expect.assert(handler != null);

  const results: MessageResponse[] = [];
  const completed = new Error("The in-process call completed");
  const entry = createServerEntry({
    async fetch(request) {
      await expect(
        handler({
          request,
          pathname: "/",
          context: undefined,
          handlerType: "router",
          next: async (): Promise<never> => {
            const context = getRouterContext(createRouterTRPCClient());
            const health = await context.trpc.products.getMessage.query(
              undefined,
              { signal: request.signal },
            );
            results.push(health);
            throw completed;
          },
        }),
      ).rejects.toBe(completed);
      return new Response();
    },
  });

  const entryResponse = await entry.fetch(
    new Request("https://frontend.test/"),
  );

  expect(entryResponse.status).toBe(OK_STATUS);
  expect(healthHandler).toHaveBeenCalledTimes(1);
  expect(results).toStrictEqual([{ status: "reachable" }]);
});
