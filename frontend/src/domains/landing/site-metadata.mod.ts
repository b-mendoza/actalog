import {
  hasPublicSiteUrl,
  readPublicAssetUrl,
  readPublicPageUrl,
} from "#/domains/landing/site-url.mod";

export const LANDING_DOCUMENT_TITLE =
  "Actalog: let your agent own the real work";
const LANDING_META_DESCRIPTION =
  "We're building a practice world for each agent and each job, so you can let it pay, send, delete, and book. Early stage. Built by one person.";
const LANDING_OG_IMAGE_PATH = "/og.png";
const LANDING_OG_IMAGE_ALT = "Actalog: let your agent own the real work";
const LANDING_OG_IMAGE_WIDTH = 1200;
const LANDING_OG_IMAGE_HEIGHT = 630;
const LANDING_LOGO_PATH = "/logo192.png";

export const ROBOTS_CONTENT_TYPE = "text/plain; charset=utf-8";
export const SITEMAP_CONTENT_TYPE = "application/xml; charset=utf-8";
export const NOT_FOUND_DOCUMENT_TITLE = "Page not found · Actalog";
export { LANDING_CACHE_CONTROL } from "#/domains/landing/vercel-cache-headers.mod";

export function buildWebsiteJsonLd(siteUrl: string): string {
  const record: Record<string, string> = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: "Actalog",
  };
  if (hasPublicSiteUrl(siteUrl)) {
    record["url"] = readPublicPageUrl(siteUrl);
  }
  return JSON.stringify(record);
}

export function buildOrganizationJsonLd(siteUrl: string): string {
  const record: Record<string, string> = {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: "Actalog",
  };
  if (hasPublicSiteUrl(siteUrl)) {
    record["url"] = readPublicPageUrl(siteUrl);
    record["logo"] = readPublicAssetUrl(siteUrl, LANDING_LOGO_PATH);
  }
  return JSON.stringify(record);
}

export function buildRobotsTxt(siteUrl: string): string {
  if (!hasPublicSiteUrl(siteUrl)) {
    return "User-agent: *\nAllow: /\n";
  }
  return `User-agent: *\nAllow: /\n\nSitemap: ${siteUrl}/sitemap.xml\n`;
}

export function buildSitemapXml(siteUrl: string): string {
  if (!hasPublicSiteUrl(siteUrl)) {
    return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n</urlset>\n`;
  }
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url>\n    <loc>${readPublicPageUrl(siteUrl)}</loc>\n  </url>\n</urlset>\n`;
}

export function buildLandingHead(siteUrl: string): {
  links: Array<{ href: string; rel: string }>;
  meta: Array<Record<string, string>>;
  scripts: Array<{ children: string; type: string }>;
} {
  const pageUrl = readPublicPageUrl(siteUrl);
  const ogImageUrl = readPublicAssetUrl(siteUrl, LANDING_OG_IMAGE_PATH);
  const links: Array<{ href: string; rel: string }> = [];
  const meta: Array<Record<string, string>> = [
    { title: LANDING_DOCUMENT_TITLE },
    { content: LANDING_META_DESCRIPTION, name: "description" },
    { content: LANDING_DOCUMENT_TITLE, property: "og:title" },
    { content: LANDING_META_DESCRIPTION, property: "og:description" },
    { content: "website", property: "og:type" },
    { content: "Actalog", property: "og:site_name" },
    { content: LANDING_OG_IMAGE_ALT, property: "og:image:alt" },
    {
      content: String(LANDING_OG_IMAGE_WIDTH),
      property: "og:image:width",
    },
    {
      content: String(LANDING_OG_IMAGE_HEIGHT),
      property: "og:image:height",
    },
    { content: "summary_large_image", name: "twitter:card" },
    { content: LANDING_DOCUMENT_TITLE, name: "twitter:title" },
    { content: LANDING_META_DESCRIPTION, name: "twitter:description" },
    { content: LANDING_OG_IMAGE_ALT, name: "twitter:image:alt" },
  ];
  if (!hasPublicSiteUrl(siteUrl)) {
    meta.push({ content: "noindex, nofollow", name: "robots" });
    return {
      links,
      meta,
      scripts: [],
    };
  }
  links.push({ href: pageUrl, rel: "canonical" });
  meta.push(
    { content: pageUrl, property: "og:url" },
    { content: ogImageUrl, property: "og:image" },
    { content: ogImageUrl, name: "twitter:image" },
  );
  return {
    links,
    meta,
    scripts: [
      { children: buildWebsiteJsonLd(siteUrl), type: "application/ld+json" },
      {
        children: buildOrganizationJsonLd(siteUrl),
        type: "application/ld+json",
      },
    ],
  };
}
