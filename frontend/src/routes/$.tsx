import { createFileRoute, notFound } from "@tanstack/react-router";

import { LandingNotFound } from "#/domains/landing/landing-not-found.mod";
import { NOT_FOUND_DOCUMENT_TITLE } from "#/domains/landing/site-metadata.mod";

const NOT_FOUND_HEAD = {
  meta: [
    {
      title: NOT_FOUND_DOCUMENT_TITLE,
    },
  ],
};

export const Route = createFileRoute("/$")({
  beforeLoad() {
    throw notFound();
  },
  head() {
    return structuredClone(NOT_FOUND_HEAD);
  },
  notFoundComponent: LandingNotFound,
});
