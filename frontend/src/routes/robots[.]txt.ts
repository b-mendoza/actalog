import { createFileRoute } from "@tanstack/react-router";

import {
  buildRobotsTxt,
  ROBOTS_CONTENT_TYPE,
} from "#/domains/landing/site-metadata.mod";
import { getAppBindings } from "#/shared/middlewares/app-bindings/app-bindings.mod";

export const Route = createFileRoute("/robots.txt")({
  server: {
    handlers: {
      GET() {
        return new Response(buildRobotsTxt(getAppBindings().siteUrl), {
          headers: {
            "Content-Type": ROBOTS_CONTENT_TYPE,
          },
        });
      },
    },
  },
});
