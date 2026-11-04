import { getAppBindings } from "#/shared/middlewares/app-bindings/app-bindings.mod";

export type LandingPageData = ReturnType<typeof getLandingPageData>;

export function getLandingPageData() {
  const { contactUrl, earlyAccessEndpoint, privacyContactEmail, siteUrl } =
    getAppBindings();
  return {
    contactUrl,
    isEarlyAccessAvailable: earlyAccessEndpoint !== "",
    privacyContactEmail,
    siteUrl,
  };
}
