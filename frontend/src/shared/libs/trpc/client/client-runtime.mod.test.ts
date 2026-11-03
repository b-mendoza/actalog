import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import ky from "ky";
import posthog from "posthog-js";
import { afterEach, expect, test, vi } from "vitest";

import type { MessageResponse } from "#/domains/products/products-router.mod.server";
import { setPostHogBrowserInstance } from "#/shared/config/posthog/posthog-browser-instance.mod";
import { initializeTRPCClient } from "#/shared/libs/trpc/client/client-runtime.mod";
import { appRouter } from "#/shared/libs/trpc/routers/routers.mod.server";
import { createTRPCRequestContext } from "#/shared/libs/trpc/utils/initializer/initializer.mod.server";
import { getAppBindings } from "#/shared/middlewares/app-bindings/app-bindings.mod";

vi.mock(import("#/shared/middlewares/app-bindings/app-bindings.mod"), () => ({
  getAppBindings: vi.fn(),
}));

afterEach(() => {
  posthog.__loaded = false;
  setPostHogBrowserInstance(null);
});

function setupClient() {
  const healthResponse: MessageResponse = {
    status: "reachable",
  };
  vi.mocked(getAppBindings).mockReturnValue({
    captureNonProduction: false,
    contactUrl: "",
    earlyAccessEndpoint: "",
    httpClient: ky.create({
      hooks: { beforeRequest: [() => Response.json(healthResponse)] },
    }),
    posthogDebug: false,
    posthogHost: new URL("https://us.i.posthog.com"),
    posthogProjectToken: "phc_test_public_token",
    privacyContactEmail: "",
    siteEnvironment: "development",
    siteUrl: "",
    telemetryHttpClient: ky.create(),
  });
  const fetchMock = vi
    .fn<typeof fetch>()
    .mockImplementation(async (input, init) => {
      const request = new Request(input, init);
      return fetchRequestHandler({
        endpoint: "/api/trpc",
        req: request,
        router: appRouter,
        createContext: () => createTRPCRequestContext(request),
      });
    });
  vi.stubGlobal("fetch", fetchMock);
  const client = initializeTRPCClient(
    new URL("https://frontend.test/api/trpc"),
  );
  return { client, fetchMock };
}

test("browser tRPC calls send the current PostHog IDs on every request", async () => {
  posthog.__loaded = true;
  setPostHogBrowserInstance(posthog);
  vi.spyOn(posthog, "get_distinct_id")
    .mockReturnValueOnce("visitor-a")
    .mockReturnValue("visitor-b");
  vi.spyOn(posthog, "get_session_id")
    .mockReturnValueOnce("session-a")
    .mockReturnValue("session-b");
  const { client, fetchMock } = setupClient();

  await client.products.getMessage.query();
  await client.products.getMessage.query();

  const [[, firstOptions] = [], [, secondOptions] = []] = fetchMock.mock.calls;
  const firstHeaders = new Headers(firstOptions?.headers);
  const secondHeaders = new Headers(secondOptions?.headers);
  expect(firstHeaders.get("X-POSTHOG-DISTINCT-ID")).toBe("visitor-a");
  expect(firstHeaders.get("X-POSTHOG-SESSION-ID")).toBe("session-a");
  expect(secondHeaders.get("X-POSTHOG-DISTINCT-ID")).toBe("visitor-b");
  expect(secondHeaders.get("X-POSTHOG-SESSION-ID")).toBe("session-b");
});

test("tRPC still sends a distinct ID when cookieless mode has no session", async () => {
  posthog.__loaded = true;
  setPostHogBrowserInstance(posthog);
  vi.spyOn(posthog, "get_distinct_id").mockReturnValue("visitor-a");
  vi.spyOn(posthog, "get_session_id").mockImplementation(() => {
    throw new Error(
      'SessionIdManager cannot be used with cookieless_mode="always"',
    );
  });
  const { client, fetchMock } = setupClient();

  await client.products.getMessage.query();

  const [[, options] = []] = fetchMock.mock.calls;
  const headers = new Headers(options?.headers);
  expect(headers.get("X-POSTHOG-DISTINCT-ID")).toBe("visitor-a");
  expect(headers.has("X-POSTHOG-SESSION-ID")).toBe(false);
});

test("tRPC sends no PostHog IDs for an uninitialized browser", async () => {
  posthog.__loaded = false;
  const { client, fetchMock } = setupClient();

  await client.products.getMessage.query();

  const [[, options] = []] = fetchMock.mock.calls;
  const headers = new Headers(options?.headers);
  expect(headers.has("X-POSTHOG-DISTINCT-ID")).toBe(false);
  expect(headers.has("X-POSTHOG-SESSION-ID")).toBe(false);
});
