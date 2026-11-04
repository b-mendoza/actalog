import { getPostHogBrowserConfig } from "#/shared/config/posthog/posthog-browser-config.mod.server";
import { getAppBindings } from "#/shared/middlewares/app-bindings/app-bindings.mod";

export type LandingPageData = ReturnType<typeof getLandingPageData>;

export function getLandingPageData() {
  const { contactUrl, earlyAccessEndpoint, privacyContactEmail, siteUrl } =
    getAppBindings();
  return {
    analytics: getPostHogBrowserConfig(),
    contactUrl,
    isEarlyAccessAvailable: earlyAccessEndpoint !== "",
    privacyContactEmail,
    siteUrl,
  };
}
