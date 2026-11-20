import { getAppBindings } from "#/shared/middlewares/app-bindings/app-bindings.mod";

type LandingEnvironment = ReturnType<typeof getAppBindings>["environment"];

export interface LandingPageData {
  contactUrl: LandingEnvironment["CONTACT_URL"];
  privacyContactEmail: LandingEnvironment["PRIVACY_CONTACT_EMAIL"];
  siteUrl: LandingEnvironment["SITE_URL"];
}

export function getLandingPageData(): LandingPageData {
  const { environment } = getAppBindings();
  const {
    CONTACT_URL: contactUrl,
    PRIVACY_CONTACT_EMAIL: privacyContactEmail,
    SITE_URL: siteUrl,
  } = environment;
  return {
    contactUrl,
    privacyContactEmail,
    siteUrl,
  };
}
