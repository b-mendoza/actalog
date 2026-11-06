import { getAppBindings } from "#/shared/middlewares/app-bindings/app-bindings.mod";

export type LandingPageData = ReturnType<typeof getLandingPageData>;

export type LandingPostHogConfig = NonNullable<LandingPageData["analytics"]>;

export function getLandingPageData() {
  const { environment } = getAppBindings();
  const {
    CONTACT_URL: contactUrl,
    PRIVACY_CONTACT_EMAIL: privacyContactEmail,
    SITE_URL: siteUrl,
  } = environment;
  // The development environment has no PostHog values, so analytics stays off.
  const analytics =
    environment.NODE_ENV === "development"
      ? null
      : {
          apiKey: environment.POSTHOG_PROJECT_TOKEN,
          authorizedHost: new URL(siteUrl).hostname,
          debug: environment.POSTHOG_DEBUG,
          siteEnvironment: environment.VERCEL_ENV,
        };
  return {
    analytics,
    contactUrl,
    privacyContactEmail,
    siteUrl,
  };
}
