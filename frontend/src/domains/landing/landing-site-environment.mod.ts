export type LandingSiteEnvironment = "development" | "preview" | "production";

export const DEFAULT_POSTHOG_HOST = "https://us.i.posthog.com";

export function shouldCaptureLandingAnalytics(input: {
  captureNonProduction: boolean;
  projectToken: string;
  siteEnvironment: LandingSiteEnvironment;
}): boolean {
  if (input.projectToken === "") {
    return false;
  }
  if (input.siteEnvironment === "production") {
    return true;
  }
  return input.captureNonProduction;
}

export function readAuthorizedLandingHost(siteUrl: string): string {
  if (siteUrl === "") {
    return "";
  }
  return new URL(siteUrl).hostname;
}

export function isAuthorizedLandingPageUrl(
  pageUrl: string,
  authorizedHost: string,
): boolean {
  if (authorizedHost === "") {
    return true;
  }
  try {
    return new URL(pageUrl).hostname === authorizedHost;
  } catch (error: unknown) {
    if (error instanceof TypeError) {
      return false;
    }
    return false;
  }
}
