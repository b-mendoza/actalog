import { expect, test } from "vitest";

import {
  buildLandingHead,
  buildOrganizationJsonLd,
  buildRobotsTxt,
  buildSitemapXml,
  buildWebsiteJsonLd,
  LANDING_CACHE_CONTROL,
  LANDING_DOCUMENT_TITLE,
} from "#/domains/landing/site-metadata.mod";
import { FORBIDDEN_PLACEHOLDER_HOST } from "#/domains/landing/site-url.mod";

const JSON_LD_SCRIPT_COUNT = 2;
const PUBLIC_SITE_URL = "https://actalog.com";

test("the landing cache header revalidates HTML on every request", () => {
  expect(LANDING_CACHE_CONTROL).toBe("public, max-age=0, must-revalidate");
});

test("an unset SITE_URL emits noindex and never names a placeholder host", () => {
  const head = buildLandingHead("");
  expect(LANDING_DOCUMENT_TITLE).toBe(
    "Actalog: let your agent own the real work",
  );
  expect(LANDING_DOCUMENT_TITLE).not.toContain("Bedrock");
  expect(LANDING_DOCUMENT_TITLE).not.toContain("undo for");
  expect(head.links).toStrictEqual([]);
  expect(head.scripts).toStrictEqual([]);
  expect(head.meta).toContainEqual({
    content: "noindex, nofollow",
    name: "robots",
  });
  expect(JSON.stringify(head)).toContain("Early stage");
  expect(JSON.stringify(head)).toContain("practice world");
  expect(JSON.stringify(head)).not.toContain("signed record");
  expect(JSON.stringify(head)).not.toContain("small teams");
  expect(JSON.stringify(head)).not.toContain("coding agents");
  expect(JSON.stringify(head)).not.toContain(FORBIDDEN_PLACEHOLDER_HOST);
  expect(buildRobotsTxt("")).toBe("User-agent: *\nAllow: /\n");
  expect(buildSitemapXml("")).not.toContain("<loc>");
  expect(buildRobotsTxt("")).not.toContain(FORBIDDEN_PLACEHOLDER_HOST);
  expect(buildSitemapXml("")).not.toContain(FORBIDDEN_PLACEHOLDER_HOST);
});

test("a live SITE_URL publishes canonical URLs and JSON-LD", () => {
  const head = buildLandingHead(PUBLIC_SITE_URL);
  const website: unknown = JSON.parse(buildWebsiteJsonLd(PUBLIC_SITE_URL));
  const organization: unknown = JSON.parse(
    buildOrganizationJsonLd(PUBLIC_SITE_URL),
  );

  expect(head.links).toContainEqual({
    href: "https://actalog.com/",
    rel: "canonical",
  });
  expect(head.meta).not.toContainEqual({
    content: "noindex, nofollow",
    name: "robots",
  });
  expect(head.scripts).toHaveLength(JSON_LD_SCRIPT_COUNT);
  expect(website).toMatchObject({
    "@type": "WebSite",
    name: "Actalog",
    url: "https://actalog.com/",
  });
  expect(organization).toMatchObject({
    "@type": "Organization",
    name: "Actalog",
    url: "https://actalog.com/",
    logo: "https://actalog.com/logo192.png",
  });
  expect(JSON.stringify(organization)).not.toContain("react");
  expect(buildRobotsTxt(PUBLIC_SITE_URL)).toContain(
    "Sitemap: https://actalog.com/sitemap.xml",
  );
  expect(buildSitemapXml(PUBLIC_SITE_URL)).toContain(
    "<loc>https://actalog.com/</loc>",
  );
  expect(JSON.stringify(head)).not.toContain(FORBIDDEN_PLACEHOLDER_HOST);
});
