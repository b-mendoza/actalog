import { createFileRoute } from "@tanstack/react-router";

import { getSiteOrigin } from "#/domains/landing/landing-page-data.mod.server";
import { buildSitemapXml } from "#/domains/landing/site-metadata.mod";

const SITEMAP_RESPONSE_INIT = {
  headers: {
    "Content-Type": "application/xml; charset=utf-8",
  },
};

export const Route = createFileRoute("/sitemap.xml")({
  server: {
    handlers: {
      async GET({ context }) {
        return new Response(
          buildSitemapXml(await getSiteOrigin(context.runtime)),
          SITEMAP_RESPONSE_INIT,
        );
      },
    },
  },
});
