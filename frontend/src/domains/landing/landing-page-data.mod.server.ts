import * as Effect from "effect/Effect";

import { EnvironmentService } from "#/shared/config/env/environment.mod.server";
import type { RequestRuntime } from "#/shared/libs/effect/request-runtime.mod.server";

export async function getLandingPageData(runtime: RequestRuntime) {
  return runtime.run(
    "landing.data",
    Effect.map(EnvironmentService, (environment) => ({
      contactUrl: environment.CONTACT_URL,
      privacyContactEmail: environment.PRIVACY_CONTACT_EMAIL,
      siteUrl: environment.SITE_URL,
    })),
  );
}

export type LandingPageData = Awaited<ReturnType<typeof getLandingPageData>>;

export async function getSiteOrigin(runtime: RequestRuntime) {
  return runtime.run(
    "site.origin",
    Effect.map(EnvironmentService, (environment) => environment.SITE_URL),
  );
}
