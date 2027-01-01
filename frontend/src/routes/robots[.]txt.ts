import { createFileRoute } from "@tanstack/react-router";

import { getSiteOrigin } from "#/domains/landing/landing-page-data.mod.server";
import { buildRobotsTxt } from "#/domains/landing/site-metadata.mod";

const ROBOTS_RESPONSE_INIT = {
  headers: {
    "Content-Type": "text/plain; charset=utf-8",
  },
};

export const Route = createFileRoute("/robots.txt")({
  server: {
    handlers: {
      async GET({ context }) {
        return new Response(
          buildRobotsTxt(await getSiteOrigin(context.runtime)),
          ROBOTS_RESPONSE_INIT,
        );
      },
    },
  },
});
