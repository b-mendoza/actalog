import geistSansFont from "@fontsource-variable/geist/files/geist-latin-wght-normal.woff2?url";
import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { screen } from "@testing-library/react";
import { createTRPCOptionsProxy } from "@trpc/tanstack-react-query";
import posthog from "posthog-js";
import { afterEach, expect, test, vi } from "vitest";

import globalStyles from "#/app.css?url";
import { RootComponent, Route } from "#/routes/__root";
import { routeTree } from "#/routeTree.gen";
import type { getPostHogBrowserConfig } from "#/shared/config/posthog/posthog-browser-config.mod.server";
import { initializeTRPCClient } from "#/shared/libs/trpc/client/client-runtime.mod";
import { renderComponent } from "#/tests/utils/renderers/renderers.mod";

vi.mock(import("@tanstack/react-router"), async (importOriginal) => {
  const { memo } = await import("react");
  const original = await importOriginal();
  return {
    ...original,
    Outlet: memo(() => <h1>Actalog</h1>),
  };
});

test("the root starts browser analytics with the loaded configuration", () => {
  const config: NonNullable<ReturnType<typeof getPostHogBrowserConfig>> = {
    apiKey: "phc_test_public_token",
    options: {
      defaults: "2026-08-30",
      api_host: "/relay",
      ui_host: "https://us.posthog.com",
      capture_exceptions: true,
      capture_performance: { web_vitals: true },
      disable_session_recording: true,
      person_profiles: "identified_only",
    },
  };
  vi.spyOn(Route, "useLoaderData").mockReturnValue(config);
  const init = vi.spyOn(posthog, "init").mockReturnValue(posthog);

  renderComponent(<RootComponent />);

  expect(screen.getByRole("heading", { name: "Actalog" })).toBeVisible();
  expect(init).toHaveBeenCalledExactlyOnceWith(config.apiKey, config.options);
});

test("the root renders without analytics when the loader has no configuration", () => {
  vi.spyOn(Route, "useLoaderData").mockReturnValue(null);
  const init = vi.spyOn(posthog, "init").mockReturnValue(posthog);

  renderComponent(<RootComponent />);

  expect(screen.getByRole("heading", { name: "Actalog" })).toBeVisible();
  expect(init).not.toHaveBeenCalled();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

const baseLinks = [
  { rel: "stylesheet", href: globalStyles },
  { rel: "icon", type: "image/svg+xml", href: "/favicon.svg" },
  { rel: "icon", href: "/favicon.ico" },
  { rel: "icon", type: "image/png", sizes: "192x192", href: "/logo192.png" },
  { rel: "apple-touch-icon", href: "/logo192.png" },
  { rel: "manifest", href: "/manifest.json" },
];

const rootHeadInput = () => {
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
    .matchRoutes("/")
    .find((item) => item.routeId === "__root__");
  expect.assert(match != null);
  return { match, matches: [match], params: match.params };
};

test("the development root publishes the expected links and fresh document metadata", async () => {
  vi.stubEnv("DEV", true);
  const input = rootHeadInput();
  const links = baseLinks;
  const { head } = Route.options;
  expect.assert(head != null);
  const first = await head(input);
  const second = await head(input);
  const meta = [
    { charSet: "utf-8" },
    { name: "viewport", content: "width=device-width, initial-scale=1.0" },
  ];
  expect(first.meta).toStrictEqual(meta);
  expect(second.meta).toStrictEqual(meta);
  expect(second).not.toBe(first);
  expect(second.meta).not.toBe(first.meta);
  expect(second.meta?.[0]).not.toBe(first.meta?.[0]);
  expect(second.meta?.[1]).not.toBe(first.meta?.[1]);
  expect(first.links).toStrictEqual(links);
  expect(second.links).toStrictEqual(links);
});

test("the production root publishes the expected links and fresh document metadata", async () => {
  vi.stubEnv("DEV", false);
  const input = rootHeadInput();
  const links = [
    { rel: "preload", as: "style", href: globalStyles },
    {
      rel: "preload",
      as: "font",
      type: "font/woff2",
      href: geistSansFont,
      crossOrigin: "anonymous",
    },
    ...baseLinks,
  ];
  const { head } = Route.options;
  expect.assert(head != null);
  const first = await head(input);
  const second = await head(input);
  const meta = [
    { charSet: "utf-8" },
    { name: "viewport", content: "width=device-width, initial-scale=1.0" },
  ];
  expect(first.meta).toStrictEqual(meta);
  expect(second.meta).toStrictEqual(meta);
  expect(second).not.toBe(first);
  expect(second.meta).not.toBe(first.meta);
  expect(second.meta?.[0]).not.toBe(first.meta?.[0]);
  expect(second.meta?.[1]).not.toBe(first.meta?.[1]);
  expect(first.links).toStrictEqual(links);
  expect(second.links).toStrictEqual(links);
  expect(second.links).not.toBe(first.links);
});
