import geistSansFont from "@fontsource-variable/geist/files/geist-latin-wght-normal.woff2?url";
import { screen } from "@solidjs/testing-library";
import { QueryClient } from "@tanstack/solid-query";
import { createRouter } from "@tanstack/solid-router";
import posthog from "posthog-js";
import { afterEach, expect, test, vi } from "vitest";

import globalStyles from "#/app.css?url";
import { RootComponent, Route } from "#/routes/__root";
import { routeTree } from "#/routeTree.gen";
import type { getPostHogBrowserConfig } from "#/shared/config/posthog/posthog-browser-config.mod.server";
import { initializeTRPCClient } from "#/shared/libs/trpc/client/client-runtime.mod";
import { renderComponent } from "#/tests/utils/renderers/renderers.mod";

vi.mock(import("@tanstack/solid-router"), async (importOriginal) => {
  const original = await importOriginal();
  return {
    ...original,
    Outlet: () => <h1>Actalog</h1>,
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
  vi.spyOn(Route, "useLoaderData").mockReturnValue(() => config);
  const init = vi.spyOn(posthog, "init").mockReturnValue(posthog);

  renderComponent(() => <RootComponent />);

  expect(screen.getByRole("heading", { name: "Actalog" })).toBeVisible();
  expect(init).toHaveBeenCalledExactlyOnceWith(config.apiKey, config.options);
});

test("the root renders without analytics when the loader has no configuration", () => {
  vi.spyOn(Route, "useLoaderData").mockReturnValue(() => null);
  const init = vi.spyOn(posthog, "init").mockReturnValue(posthog);

  renderComponent(() => <RootComponent />);

  expect(screen.getByRole("heading", { name: "Actalog" })).toBeVisible();
  expect(init).not.toHaveBeenCalled();
});

test("an already initialized singleton is not initialized a second time", () => {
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
  const wasLoaded = posthog.__loaded;
  posthog.__loaded = true;
  try {
    vi.spyOn(Route, "useLoaderData").mockReturnValue(() => config);
    const init = vi.spyOn(posthog, "init").mockReturnValue(posthog);

    renderComponent(() => <RootComponent />);

    expect(screen.getByRole("heading", { name: "Actalog" })).toBeVisible();
    expect(init).not.toHaveBeenCalled();
  } finally {
    posthog.__loaded = wasLoaded;
  }
});

afterEach(() => {
  vi.unstubAllEnvs();
});

test("the root preloads the application stylesheet and font only in production", async () => {
  const queryClient = new QueryClient();
  const client = initializeTRPCClient(
    new URL("https://frontend.test/api/trpc"),
  );
  const router = createRouter({
    routeTree,
    context: {
      queryClient,
      trpc: client,
    },
  });
  const match = router
    .matchRoutes("/")
    .find((item) => item.routeId === "__root__");
  const { head } = Route.options;
  expect.assert(match != null && head != null);
  const input = { match, matches: [match], params: match.params };

  vi.stubEnv("DEV", true);
  const developmentHead = await head(input);
  expect(developmentHead.meta).toContainEqual({
    name: "viewport",
    content: "width=device-width, initial-scale=1.0",
  });
  expect(developmentHead.links).toContainEqual({
    rel: "stylesheet",
    href: globalStyles,
  });
  expect(
    developmentHead.links?.filter((link) => link?.rel === "preload"),
  ).toStrictEqual([]);

  vi.stubEnv("DEV", false);
  const productionHead = await head(input);
  expect(productionHead.meta).toContainEqual({
    name: "viewport",
    content: "width=device-width, initial-scale=1.0",
  });
  expect(productionHead.links).toContainEqual({
    rel: "stylesheet",
    href: globalStyles,
  });
  expect(productionHead.links).toContainEqual({
    rel: "preload",
    as: "style",
    href: globalStyles,
  });
  expect(productionHead.links).toContainEqual({
    rel: "preload",
    as: "font",
    type: "font/woff2",
    href: geistSansFont,
    crossorigin: "anonymous",
  });
});
