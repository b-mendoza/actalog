import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";

import { LandingPage } from "#/domains/landing/landing-page.mod";
import { getLandingPageData } from "#/domains/landing/landing-page-data.mod.server";
import {
  buildLandingHead,
  LANDING_STATIC_META,
} from "#/domains/landing/site-metadata.mod";

const loadLandingPageData = createServerFn({ method: "GET" }).handler(() =>
  getLandingPageData(),
);

export const Route = createFileRoute("/")({
  component: IndexRoute,
  async loader() {
    return loadLandingPageData();
  },
  head({ loaderData }) {
    if (loaderData == null) {
      return { meta: LANDING_STATIC_META };
    }
    return buildLandingHead(loaderData.siteUrl);
  },
});

function IndexRoute() {
  const data = Route.useLoaderData();
  return (
    <LandingPage
      analytics={data.analytics}
      contactUrl={data.contactUrl}
      privacyContactEmail={data.privacyContactEmail}
    />
  );
}
