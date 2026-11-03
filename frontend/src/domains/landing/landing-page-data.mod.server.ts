import { getAppBindings } from "#/shared/middlewares/app-bindings/app-bindings.mod";

export function getLandingPageData(): {
  contactUrl: string;
  isEarlyAccessAvailable: boolean;
  privacyContactEmail: string;
  siteUrl: string;
} {
  const { contactUrl, earlyAccessEndpoint, privacyContactEmail, siteUrl } =
    getAppBindings();
  return {
    contactUrl,
    isEarlyAccessAvailable: earlyAccessEndpoint !== "",
    privacyContactEmail,
    siteUrl,
  };
}
