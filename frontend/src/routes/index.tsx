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

const FALLBACK_HEAD = { meta: LANDING_STATIC_META };

export const Route = createFileRoute("/")({
  component: IndexRoute,
  async loader() {
    return loadLandingPageData();
  },
  head({ loaderData }) {
    return loaderData == null
      ? FALLBACK_HEAD
      : buildLandingHead(loaderData.siteUrl);
  },
});

function IndexRoute() {
  const data = Route.useLoaderData();
  return (
    <LandingPage
      contactUrl={data.contactUrl}
      heroExperimentArmed={data.heroExperimentArmed}
      privacyContactEmail={data.privacyContactEmail}
    />
  );
}
