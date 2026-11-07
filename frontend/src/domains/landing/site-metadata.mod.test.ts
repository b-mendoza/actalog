import { expect, test } from "vitest";

import {
  buildLandingHead,
  LANDING_DOCUMENT_TITLE,
} from "#/domains/landing/site-metadata.mod";

const JSON_LD_SCRIPT_COUNT = 2;
const PUBLIC_SITE_URL = "https://actalog.com";

test("a live SITE_URL publishes canonical URLs and JSON-LD", () => {
  const head = buildLandingHead(PUBLIC_SITE_URL);
  const [websiteScript, organizationScript] = head.scripts;
  expect.assert(websiteScript != null && organizationScript != null);
  const website: unknown = JSON.parse(websiteScript.children);
  const organization: unknown = JSON.parse(organizationScript.children);

  expect(LANDING_DOCUMENT_TITLE).toBe("Actalog: undo for AI agents");
  expect(JSON.stringify(head)).toContain("Early stage");
  expect(JSON.stringify(head)).not.toContain("signed record");
  expect(head.links).toContainEqual({
    href: "https://actalog.com/",
    rel: "canonical",
  });
  expect(head.meta).not.toContainEqual({
    content: "noindex, nofollow",
    name: "robots",
  });
  expect(head.scripts).toHaveLength(JSON_LD_SCRIPT_COUNT);
  expect(head.meta).toContainEqual({
    content: "https://actalog.com/og.png",
    property: "og:image",
  });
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
  expect(JSON.stringify(head)).not.toContain("actalog.example");
});
