import { getAppBindings } from "#/shared/middlewares/app-bindings/app-bindings.mod";

export type LandingPageData = ReturnType<typeof getLandingPageData>;

export type LandingPostHogConfig = NonNullable<LandingPageData["analytics"]>;

export function getLandingPageData() {
  const { environment } = getAppBindings();
  const {
    CONTACT_URL: contactUrl,
    POSTHOG_DEBUG: posthogDebug,
    POSTHOG_PROJECT_TOKEN: posthogProjectToken,
    PRIVACY_CONTACT_EMAIL: privacyContactEmail,
    VERCEL_ENV: siteEnvironment,
    SITE_URL: siteUrl,
  } = environment;
  return {
    analytics: {
      apiKey: posthogProjectToken,
      authorizedHost: new URL(siteUrl).hostname,
      debug: posthogDebug,
      siteEnvironment,
    },
    contactUrl,
    privacyContactEmail,
    siteUrl,
  };
}
