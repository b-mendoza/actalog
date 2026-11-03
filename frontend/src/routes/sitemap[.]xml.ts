import { createFileRoute } from "@tanstack/react-router";

import { getPublicSiteUrl } from "#/domains/landing/public-site-url.mod.server";
import {
  buildSitemapXml,
  SITEMAP_CONTENT_TYPE,
} from "#/domains/landing/site-metadata.mod";

export const Route = createFileRoute("/sitemap.xml")({
  server: {
    handlers: {
      GET() {
        return new Response(buildSitemapXml(getPublicSiteUrl()), {
          headers: {
            "Content-Type": SITEMAP_CONTENT_TYPE,
          },
        });
      },
    },
  },
});
