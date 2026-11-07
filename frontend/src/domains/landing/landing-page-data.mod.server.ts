import { getAppBindings } from "#/shared/middlewares/app-bindings/app-bindings.mod";

export type LandingPageData = ReturnType<typeof getLandingPageData>;

export function getLandingPageData() {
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
