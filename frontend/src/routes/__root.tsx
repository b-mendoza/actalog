import type {
  TanStackDevtoolsReactInit,
  TanStackDevtoolsReactPlugin,
} from "@tanstack/react-devtools";
import { TanStackDevtools } from "@tanstack/react-devtools";
import {
  createRootRoute,
  HeadContent,
  Outlet,
  Scripts,
} from "@tanstack/react-router";
import { TanStackRouterDevtoolsPanel } from "@tanstack/react-router-devtools";
import { createServerFn } from "@tanstack/react-start";

import globalStyles from "#/app.css?url";
import { LandingAnalyticsConfigProvider } from "#/domains/landing/landing-analytics-config-provider.mod";
import { LandingNotFound } from "#/domains/landing/landing-not-found.mod";
import { THEME_BOOTSTRAP_SCRIPT } from "#/domains/landing/landing-theme.mod";
import { getPostHogBrowserConfig } from "#/shared/config/posthog/posthog-browser-config.mod.server";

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
    href: "/fonts/geist-sans-variable.woff2",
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

const loadPostHogBrowserConfig = createServerFn({ method: "GET" }).handler(() =>
  getPostHogBrowserConfig(),
);

export const Route = createRootRoute({
  // The configuration is fixed for each deployment, so client navigation
  // does not load it again.
  staleTime: Infinity,
  loader: async () => loadPostHogBrowserConfig(),
  head() {
    return {
      links: import.meta.env.DEV
        ? BASE_LINKS
        : [...PRELOAD_LINKS, ...BASE_LINKS],

      meta: [
        {
          charSet: "utf-8",
        },
        {
          name: "viewport",
          content: "width=device-width, initial-scale=1.0",
        },
      ],
      scripts: [
        {
          children: THEME_BOOTSTRAP_SCRIPT,
        },
      ],
    };
  },
  component: RootComponent,
  notFoundComponent: LandingNotFound,
  shellComponent: DocumentShell,
});

export function RootComponent() {
  const analyticsConfig = Route.useLoaderData();

  return (
    <LandingAnalyticsConfigProvider config={analyticsConfig}>
      <Outlet />
    </LandingAnalyticsConfigProvider>
  );
}

const DEVTOOLS_CONFIG = {
  position: "bottom-right",
} satisfies TanStackDevtoolsReactInit["config"];

const PLUGINS: TanStackDevtoolsReactPlugin[] = [
  {
    name: "TanStack Router",
    render: <TanStackRouterDevtoolsPanel />,
  },
];

type DocumentShellProps = React.PropsWithChildren;

function DocumentShell(props: Readonly<DocumentShellProps>) {
  const { children } = props;

  return (
    <html lang="en" suppressHydrationWarning>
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
