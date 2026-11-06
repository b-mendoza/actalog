import { createFileRoute } from "@tanstack/react-router";

import { buildRobotsTxt } from "#/domains/landing/site-metadata.mod";
import { getAppBindings } from "#/shared/middlewares/app-bindings/app-bindings.mod";

export const Route = createFileRoute("/robots.txt")({
  server: {
    handlers: {
      GET() {
        return new Response(
          buildRobotsTxt(getAppBindings().environment.SITE_URL),
          {
            headers: {
              "Content-Type": "text/plain; charset=utf-8",
            },
          },
        );
      },
    },
  },
});
