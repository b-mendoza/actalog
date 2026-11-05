import { HERO_VARIANT } from "#/domains/landing/landing-labels.mod";
import { getAppBindings } from "#/shared/middlewares/app-bindings/app-bindings.mod";

export type LandingPageData = ReturnType<typeof getLandingPageData>;

export function getLandingPageData() {
  const {
    captureNonProduction,
    contactUrl,
    earlyAccessEndpoint,
    posthogDebug,
    posthogProjectToken,
    privacyContactEmail,
    siteEnvironment,
    siteUrl,
  } = getAppBindings();
  return {
    analytics: {
      apiKey:
        siteEnvironment === "production" || captureNonProduction
          ? posthogProjectToken
          : "",
      authorizedHost: siteUrl === "" ? "" : new URL(siteUrl).hostname,
      debug: posthogDebug,
      heroVariant: HERO_VARIANT,
      siteEnvironment,
    },
    contactUrl,
    isEarlyAccessAvailable: earlyAccessEndpoint !== "",
    privacyContactEmail,
    siteUrl,
  };
}
