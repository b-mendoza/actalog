import { TRPCClientError } from "@trpc/client";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import posthog from "posthog-js";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";

import { initializeTRPCClient } from "#/shared/libs/trpc/client/client-runtime.mod";

const server = setupServer();

beforeAll(() => {
  server.listen({ onUnhandledFrame: "error" });
});

afterEach(() => {
  posthog.__loaded = false;
  server.resetHandlers();
});

afterAll(() => {
  server.close();
});

test("browser tRPC calls send the current PostHog IDs on every request", async () => {
  const headers: Headers[] = [];
  const trpcURL = new URL("/api/trpc", location.origin);
  server.use(
    http.get(`${trpcURL.href}/products.getMessage`, ({ request }) => {
      headers.push(request.headers);
      return HttpResponse.error();
    }),
  );
  posthog.__loaded = true;
  vi.spyOn(posthog, "get_distinct_id")
    .mockReturnValueOnce("visitor-a")
    .mockReturnValue("visitor-b");
  vi.spyOn(posthog, "get_session_id")
    .mockReturnValueOnce("session-a")
    .mockReturnValue("session-b");
  const client = initializeTRPCClient(trpcURL);

  await expect(client.products.getMessage.query()).rejects.toThrow(
    TRPCClientError,
  );
  await expect(client.products.getMessage.query()).rejects.toThrow(
    TRPCClientError,
  );

  expect(
    headers.map((requestHeaders) => [
      requestHeaders.get("X-POSTHOG-DISTINCT-ID"),
      requestHeaders.get("X-POSTHOG-SESSION-ID"),
    ]),
  ).toStrictEqual([
    ["visitor-a", "session-a"],
    ["visitor-b", "session-b"],
  ]);
});

test("tRPC sends no PostHog IDs for an uninitialized browser", async () => {
  const headers: Headers[] = [];
  const trpcURL = new URL("/api/trpc", location.origin);
  server.use(
    http.get(`${trpcURL.href}/products.getMessage`, ({ request }) => {
      headers.push(request.headers);
      return HttpResponse.error();
    }),
  );
  posthog.__loaded = false;
  vi.spyOn(posthog, "get_distinct_id").mockReturnValue("visitor-private");
  vi.spyOn(posthog, "get_session_id").mockReturnValue("session-private");
  const client = initializeTRPCClient(trpcURL);

  await expect(client.products.getMessage.query()).rejects.toThrow(
    TRPCClientError,
  );

  expect(
    headers.map((requestHeaders) => [
      requestHeaders.get("X-POSTHOG-DISTINCT-ID"),
      requestHeaders.get("X-POSTHOG-SESSION-ID"),
    ]),
  ).toStrictEqual([[null, null]]);
});
