import { createFileRoute, notFound } from "@tanstack/react-router";

import { LandingNotFound } from "#/domains/landing/landing-not-found.mod";
import { NOT_FOUND_DOCUMENT_TITLE } from "#/domains/landing/site-metadata.mod";

export const Route = createFileRoute("/$")({
  beforeLoad() {
    throw notFound();
  },
  component: LandingNotFound,
  head() {
    return {
      meta: [
        {
          title: NOT_FOUND_DOCUMENT_TITLE,
        },
      ],
    };
  },
  notFoundComponent: LandingNotFound,
});
