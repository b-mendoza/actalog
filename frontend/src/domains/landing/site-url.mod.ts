export const FORBIDDEN_PLACEHOLDER_HOST = "actalog.example";

export function hasPublicSiteUrl(siteUrl: string): boolean {
  return siteUrl !== "";
}

export function readPublicPageUrl(siteUrl: string): string {
  if (siteUrl === "") {
    return "";
  }
  return `${siteUrl}/`;
}

export function readPublicAssetUrl(siteUrl: string, path: string): string {
  if (siteUrl === "") {
    return "";
  }
  return `${siteUrl}${path}`;
}
