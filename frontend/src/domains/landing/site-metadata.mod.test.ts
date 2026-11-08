import { expect, test } from "vitest";

import { buildLandingHead } from "#/domains/landing/site-metadata.mod";

test("metadata builds canonical, social, and JSON-LD URLs from the configured origin", () => {
  const head = buildLandingHead("https://preview.actalog.test");
  const [websiteScript, organizationScript] = head.scripts;
  expect.assert(websiteScript != null && organizationScript != null);
  const website: unknown = JSON.parse(websiteScript.children);
  const organization: unknown = JSON.parse(organizationScript.children);

  expect(head.links).toContainEqual({
    href: "https://preview.actalog.test/",
    rel: "canonical",
  });
  expect(head.meta).toContainEqual({
    content: "https://preview.actalog.test/",
    property: "og:url",
  });
  expect(head.meta).toContainEqual({
    content: "https://preview.actalog.test/og.png",
    property: "og:image",
  });
  expect(head.meta).toContainEqual({
    content: "https://preview.actalog.test/og.png",
    name: "twitter:image",
  });
  expect(head.scripts.map((script) => script.type)).toStrictEqual([
    "application/ld+json",
    "application/ld+json",
  ]);
  expect(website).toMatchObject({
    "@type": "WebSite",
    url: "https://preview.actalog.test/",
  });
  expect(organization).toMatchObject({
    "@type": "Organization",
    url: "https://preview.actalog.test/",
    logo: "https://preview.actalog.test/logo192.png",
  });
});
