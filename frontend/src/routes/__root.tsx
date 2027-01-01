import geistSansFont from "@fontsource-variable/geist/files/geist-latin-wght-normal.woff2?url";
import type { JSX } from "@solidjs/web";
import type { TanStackDevtoolsSolidPlugin } from "@tanstack/solid-devtools";
import { TanStackDevtools } from "@tanstack/solid-devtools";
import type { QueryClient } from "@tanstack/solid-query";
import { SolidQueryDevtoolsPanel } from "@tanstack/solid-query-devtools";
import {
  createRootRouteWithContext,
  HeadContent,
  Outlet,
  Scripts,
} from "@tanstack/solid-router";
import { TanStackRouterDevtoolsPanel } from "@tanstack/solid-router-devtools";
import { createServerFn } from "@tanstack/solid-start";
import type { TRPCClient } from "@trpc/client";
import posthog from "posthog-js";
import { onSettled } from "solid-js";

import globalStyles from "#/app.css?url";
import { LandingNotFound } from "#/domains/landing/landing-not-found.mod";
import { getPostHogBrowserConfig } from "#/shared/config/posthog/posthog-browser-config.mod.server";
import type { AppRouter } from "#/shared/libs/trpc/routers/routers.mod.server";

interface RouterContext {
  queryClient: QueryClient;
  trpc: TRPCClient<AppRouter>;
}

const PRELOAD_LINKS: Array<JSX.IntrinsicElements["link"]> = [
  {
    rel: "preload",
    as: "style",
    href: globalStyles,
  },
  {
    rel: "preload",
    as: "font",
    type: "font/woff2",
    href: geistSansFont,
    crossorigin: "anonymous",
  },
];

const BASE_LINKS: Array<JSX.IntrinsicElements["link"]> = [
  {
    rel: "stylesheet",
    href: globalStyles,
  },
  {
    rel: "icon",
    type: "image/svg+xml",
    href: "/favicon.svg",
  },
  {
    rel: "icon",
    href: "/favicon.ico",
  },
  {
    rel: "icon",
    type: "image/png",
    sizes: "192x192",
    href: "/logo192.png",
  },
  {
    rel: "apple-touch-icon",
    href: "/logo192.png",
  },
  {
    rel: "manifest",
    href: "/manifest.json",
  },
];

const ROOT_META = [
  {
    name: "viewport",
    content: "width=device-width, initial-scale=1.0",
  },
];

const DEVELOPMENT_HEAD = { links: BASE_LINKS, meta: ROOT_META };
const PRODUCTION_HEAD = {
  links: [...PRELOAD_LINKS, ...BASE_LINKS],
  meta: ROOT_META,
};

const loadPostHogBrowserConfig = createServerFn({ method: "GET" }).handler(() =>
  getPostHogBrowserConfig(),
);

export const Route = createRootRouteWithContext<RouterContext>()({
  // The configuration is fixed for each deployment.
  staleTime: Infinity,
  loader: async () => loadPostHogBrowserConfig(),
  head() {
    return import.meta.env.DEV ? DEVELOPMENT_HEAD : PRODUCTION_HEAD;
  },
  component: RootComponent,
  notFoundComponent: LandingNotFound,
  shellComponent: DocumentShell,
});

export function RootComponent() {
  const config = Route.useLoaderData();
  onSettled(() => {
    const loaded = config();
    if (loaded != null && !posthog.__loaded) {
      posthog.init(loaded.apiKey, loaded.options);
    }
  });
  return <Outlet />;
}

const DEVTOOLS_CONFIG = {
  position: "bottom-right",
} as const;

const PLUGINS: TanStackDevtoolsSolidPlugin[] = [
  { name: "TanStack Query", render: () => <SolidQueryDevtoolsPanel /> },
  {
    name: "TanStack Router",
    render: () => <TanStackRouterDevtoolsPanel />,
  },
];

interface DocumentShellProps {
  children: JSX.Element;
}

function DocumentShell(props: Readonly<DocumentShellProps>) {
  return (
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <HeadContent />
      </head>
      <body>
        {props.children}

        {import.meta.env.DEV ? (
          <TanStackDevtools config={DEVTOOLS_CONFIG} plugins={PLUGINS} />
        ) : null}

        <Scripts />
      </body>
    </html>
  );
}
