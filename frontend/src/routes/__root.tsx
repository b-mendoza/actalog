import geistSansFont from "@fontsource-variable/geist/files/geist-latin-wght-normal.woff2?url";
import { PostHogProvider } from "@posthog/react";
import type {
  TanStackDevtoolsReactInit,
  TanStackDevtoolsReactPlugin,
} from "@tanstack/react-devtools";
import { TanStackDevtools } from "@tanstack/react-devtools";
import type { QueryClient } from "@tanstack/react-query";
import { ReactQueryDevtoolsPanel } from "@tanstack/react-query-devtools";
import {
  createRootRouteWithContext,
  HeadContent,
  Outlet,
  Scripts,
} from "@tanstack/react-router";
import { TanStackRouterDevtoolsPanel } from "@tanstack/react-router-devtools";
import { createServerFn } from "@tanstack/react-start";
import type { TRPCOptionsProxy } from "@trpc/tanstack-react-query";

import globalStyles from "#/app.css?url";
import { LandingNotFound } from "#/domains/landing/landing-not-found.mod";
import { getPostHogBrowserConfig } from "#/shared/config/posthog/posthog-browser-config.mod.server";
import type { AppRouter } from "#/shared/libs/trpc/routers/routers.mod.server";

interface RouterContext {
  queryClient: QueryClient;
  trpc: TRPCOptionsProxy<AppRouter>;
}

const PRELOAD_LINKS: Array<React.ComponentProps<"link">> = [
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
    crossOrigin: "anonymous",
  },
];

const BASE_LINKS: Array<React.ComponentProps<"link">> = [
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
    charSet: "utf-8",
  },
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

const loadPostHogBrowserConfig = createServerFn({ method: "GET" }).handler(
  async ({ context }) => getPostHogBrowserConfig(context.runtime),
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
  if (config == null) {
    return <Outlet />;
  }
  return (
    <PostHogProvider apiKey={config.apiKey} options={config.options}>
      <Outlet />
    </PostHogProvider>
  );
}

const DEVTOOLS_CONFIG = {
  position: "bottom-right",
} satisfies TanStackDevtoolsReactInit["config"];

const PLUGINS: TanStackDevtoolsReactPlugin[] = [
  { name: "TanStack Query", render: <ReactQueryDevtoolsPanel /> },
  {
    name: "TanStack Router",
    render: <TanStackRouterDevtoolsPanel />,
  },
];

type DocumentShellProps = React.PropsWithChildren;

function DocumentShell(props: Readonly<DocumentShellProps>) {
  const { children } = props;

  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}

        {import.meta.env.DEV ? (
          <TanStackDevtools config={DEVTOOLS_CONFIG} plugins={PLUGINS} />
        ) : null}

        <Scripts />
      </body>
    </html>
  );
}
