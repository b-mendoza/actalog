export type LandingSiteEnvironment = "development" | "preview" | "production";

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
