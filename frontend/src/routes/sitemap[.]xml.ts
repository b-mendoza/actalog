import { createFileRoute } from "@tanstack/react-router";

import {
  buildSitemapXml,
  SITEMAP_CONTENT_TYPE,
} from "#/domains/landing/site-metadata.mod";
import { getAppBindings } from "#/shared/middlewares/app-bindings/app-bindings.mod";

export const Route = createFileRoute("/sitemap.xml")({
  server: {
    handlers: {
      GET() {
        return new Response(buildSitemapXml(getAppBindings().siteUrl), {
          headers: {
            "Content-Type": SITEMAP_CONTENT_TYPE,
          },
        });
      },
    },
  },
});
