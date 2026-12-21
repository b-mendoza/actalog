import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { createTRPCOptionsProxy } from "@trpc/tanstack-react-query";
import { renderToReadableStream } from "react-dom/server";
import { afterEach, expect, test, vi } from "vitest";

import { LANDING_STATIC_META } from "#/domains/landing/site-metadata.mod";
import { Route } from "#/routes/index";
import { routeTree } from "#/routeTree.gen";
import { initializeTRPCClient } from "#/shared/libs/trpc/client/client-runtime.mod";

afterEach(() => {
  vi.restoreAllMocks();
});

async function serializeIndexHtml(): Promise<string> {
  const IndexComponent = Route.options.component;
  expect.assert(IndexComponent != null);
  const view = await renderToReadableStream(<IndexComponent />);
  await view.allReady;
  return new Response(view).text();
}

test("the index falls back to static metadata and builds public URLs from the loaded origin", async () => {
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
  expect(first.meta).toStrictEqual(LANDING_STATIC_META);

  const loaded = await head({
    ...input,
    loaderData: {
      contactUrl: "https://contact.test",
      heroExperimentArmed: false,
      privacyContactEmail: "privacy@example.test",
      siteUrl: "https://alternate.test",
    },
  });
  const jsonLdScripts = (loaded.scripts ?? []).filter(
    (script) => script?.type === "application/ld+json",
  );
  const structuredData: unknown[] = [];
  for (const script of jsonLdScripts) {
    expect.assert(typeof script?.children === "string");
    const entry: unknown = JSON.parse(script.children);
    structuredData.push(entry);
  }

  const title = "Actalog: validation, steering and undo for AI agents";
  const description =
    "We’re building validation, steering and undo for AI agents. See how Actalog could help agents finish long tasks with fewer approval prompts.";
  const imageAlt =
    "Actalog. Trust your agent with the whole task. Fewer approval prompts.";

  expect(loaded.meta).toContainEqual({ title });
  expect(loaded.meta).toContainEqual({
    content: description,
    name: "description",
  });
  expect(loaded.meta).toContainEqual({
    content: title,
    property: "og:title",
  });
  expect(loaded.meta).toContainEqual({
    content: description,
    property: "og:description",
  });
  expect(loaded.meta).toContainEqual({
    content: imageAlt,
    property: "og:image:alt",
  });
  expect(loaded.meta).toContainEqual({
    content: "1200",
    property: "og:image:width",
  });
  expect(loaded.meta).toContainEqual({
    content: "630",
    property: "og:image:height",
  });
  expect(loaded.meta).toContainEqual({
    content: title,
    name: "twitter:title",
  });
  expect(loaded.meta).toContainEqual({
    content: description,
    name: "twitter:description",
  });
  expect(loaded.meta).toContainEqual({
    content: imageAlt,
    name: "twitter:image:alt",
  });

  expect(loaded.links).toContainEqual({
    href: "https://alternate.test/",
    rel: "canonical",
  });
  expect(loaded.meta).toContainEqual({
    content: "https://alternate.test/",
    property: "og:url",
  });
  expect(loaded.meta).toContainEqual({
    content: "https://alternate.test/og.png",
    property: "og:image",
  });
  expect(loaded.meta).toContainEqual({
    content: "https://alternate.test/og.png",
    name: "twitter:image",
  });
  expect(structuredData).toContainEqual(
    expect.objectContaining({
      "@type": "WebSite",
      url: "https://alternate.test/",
    }),
  );
  expect(structuredData).toContainEqual(
    expect.objectContaining({
      "@type": "Organization",
      url: "https://alternate.test/",
      logo: "https://alternate.test/logo192.png",
    }),
  );
});

test("the index route forwards heroExperimentArmed and privacyContactEmail in SSR", async () => {
  vi.spyOn(Route, "useLoaderData").mockReturnValue({
    contactUrl: "https://contact.test",
    heroExperimentArmed: false,
    privacyContactEmail: "off@actalog.test",
    siteUrl: "https://actalog.test",
  });
  const offHtml = await serializeIndexHtml();
  expect(offHtml).toContain('data-hero-art="off"');
  expect(offHtml).not.toContain('data-layout="hero-art"');
  expect(offHtml).toContain("mailto:off@actalog.test");

  vi.spyOn(Route, "useLoaderData").mockReturnValue({
    contactUrl: "https://contact.test",
    heroExperimentArmed: true,
    privacyContactEmail: "armed@actalog.test",
    siteUrl: "https://actalog.test",
  });
  const armedHtml = await serializeIndexHtml();
  expect(armedHtml).toContain('data-layout="hero-art"');
  expect(armedHtml).toContain('data-hero-art="pending"');
  expect(armedHtml).not.toContain('data-hero-art="off"');
  expect(armedHtml).toContain("mailto:armed@actalog.test");
});
