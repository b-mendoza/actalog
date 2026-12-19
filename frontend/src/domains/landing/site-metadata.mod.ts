const LANDING_DOCUMENT_TITLE =
  "Actalog: validation, steering and undo for AI agents";
const LANDING_META_DESCRIPTION =
  "We’re building validation, steering and undo for AI agents. See how Actalog could help agents finish long tasks with fewer approval prompts.";
const LANDING_OG_IMAGE_PATH = "/og.png";
const LANDING_OG_IMAGE_ALT =
  "Actalog. Trust your agent with the whole task. Fewer approval prompts.";
export const NOT_FOUND_DOCUMENT_TITLE = "Page not found · Actalog";

export function buildRobotsTxt(siteUrl: string): string {
  return `User-agent: *\nAllow: /\n\nSitemap: ${siteUrl}/sitemap.xml\n`;
}

export function buildSitemapXml(siteUrl: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url>\n    <loc>${siteUrl}/</loc>\n  </url>\n</urlset>\n`;
}

export const LANDING_STATIC_META: Array<Record<string, string>> = [
  { title: LANDING_DOCUMENT_TITLE },
  { content: LANDING_META_DESCRIPTION, name: "description" },
  { content: LANDING_DOCUMENT_TITLE, property: "og:title" },
  { content: LANDING_META_DESCRIPTION, property: "og:description" },
  { content: "website", property: "og:type" },
  { content: "Actalog", property: "og:site_name" },
  { content: LANDING_OG_IMAGE_ALT, property: "og:image:alt" },
  {
    content: "1200",
    property: "og:image:width",
  },
  {
    content: "630",
    property: "og:image:height",
  },
  { content: "summary_large_image", name: "twitter:card" },
  { content: LANDING_DOCUMENT_TITLE, name: "twitter:title" },
  { content: LANDING_META_DESCRIPTION, name: "twitter:description" },
  { content: LANDING_OG_IMAGE_ALT, name: "twitter:image:alt" },
];

export function buildLandingHead(siteUrl: string): {
  links: Array<{ href: string; rel: string }>;
  meta: Array<Record<string, string>>;
  scripts: Array<{ children: string; type: string }>;
} {
  const pageUrl = `${siteUrl}/`;
  const ogImageUrl = `${siteUrl}${LANDING_OG_IMAGE_PATH}`;
  return {
    links: [{ href: pageUrl, rel: "canonical" }],
    meta: [
      ...LANDING_STATIC_META,
      { content: pageUrl, property: "og:url" },
      { content: ogImageUrl, property: "og:image" },
      { content: ogImageUrl, name: "twitter:image" },
    ],
    scripts: [
      {
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "WebSite",
          name: "Actalog",
          url: pageUrl,
        }),
        type: "application/ld+json",
      },
      {
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "Organization",
          name: "Actalog",
          url: pageUrl,
          logo: `${siteUrl}/logo192.png`,
        }),
        type: "application/ld+json",
      },
    ],
  };
}
