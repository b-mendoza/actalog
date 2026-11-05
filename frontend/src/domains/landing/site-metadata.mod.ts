export const LANDING_DOCUMENT_TITLE = "Actalog: undo for AI agents";
const LANDING_META_DESCRIPTION =
  "We're building undo for the AI coding agents teams already run. Early stage. Built by one developer.";
const LANDING_OG_IMAGE_PATH = "/og.png";
export const NOT_FOUND_DOCUMENT_TITLE = "Page not found · Actalog";

export function buildRobotsTxt(siteUrl: string): string {
  if (siteUrl === "") {
    return "User-agent: *\nAllow: /\n";
  }
  return `User-agent: *\nAllow: /\n\nSitemap: ${siteUrl}/sitemap.xml\n`;
}

export function buildSitemapXml(siteUrl: string): string {
  if (siteUrl === "") {
    return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n</urlset>\n`;
  }
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url>\n    <loc>${siteUrl}/</loc>\n  </url>\n</urlset>\n`;
}

export function buildLandingHead(siteUrl: string): {
  links: Array<{ href: string; rel: string }>;
  meta: Array<Record<string, string>>;
  scripts: Array<{ children: string; type: string }>;
} {
  const links: Array<{ href: string; rel: string }> = [];
  const meta: Array<Record<string, string>> = [
    { title: LANDING_DOCUMENT_TITLE },
    { content: LANDING_META_DESCRIPTION, name: "description" },
    { content: LANDING_DOCUMENT_TITLE, property: "og:title" },
    { content: LANDING_META_DESCRIPTION, property: "og:description" },
    { content: "website", property: "og:type" },
    { content: "Actalog", property: "og:site_name" },
    { content: LANDING_DOCUMENT_TITLE, property: "og:image:alt" },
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
    { content: LANDING_DOCUMENT_TITLE, name: "twitter:image:alt" },
  ];
  if (siteUrl === "") {
    meta.push({ content: "noindex, nofollow", name: "robots" });
    return {
      links,
      meta,
      scripts: [],
    };
  }
  const pageUrl = `${siteUrl}/`;
  const ogImageUrl = `${siteUrl}${LANDING_OG_IMAGE_PATH}`;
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
