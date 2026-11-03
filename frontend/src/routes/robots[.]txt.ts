import { createFileRoute } from "@tanstack/react-router";

import { getPublicSiteUrl } from "#/domains/landing/public-site-url.mod.server";
import {
  buildRobotsTxt,
  ROBOTS_CONTENT_TYPE,
} from "#/domains/landing/site-metadata.mod";

export const Route = createFileRoute("/robots.txt")({
  server: {
    handlers: {
      GET() {
        return new Response(buildRobotsTxt(getPublicSiteUrl()), {
          headers: {
            "Content-Type": ROBOTS_CONTENT_TYPE,
          },
        });
      },
    },
  },
});
