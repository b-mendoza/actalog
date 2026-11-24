import { createFileRoute } from "@tanstack/react-router";

import { buildSitemapXml } from "#/domains/landing/site-metadata.mod";
import { getAppBindings } from "#/shared/middlewares/app-bindings/app-bindings.mod";

const SITEMAP_RESPONSE_INIT = {
  headers: {
    "Content-Type": "application/xml; charset=utf-8",
  },
};

export const Route = createFileRoute("/sitemap.xml")({
  server: {
    handlers: {
      GET() {
        return new Response(
          buildSitemapXml(getAppBindings().environment.SITE_URL),
          SITEMAP_RESPONSE_INIT,
        );
      },
    },
  },
});
