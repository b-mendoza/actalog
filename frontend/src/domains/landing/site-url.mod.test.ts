import { expect, test } from "vitest";

import {
  FORBIDDEN_PLACEHOLDER_HOST,
  hasPublicSiteUrl,
  readPublicAssetUrl,
  readPublicPageUrl,
} from "#/domains/landing/site-url.mod";

test("an empty SITE_URL does not invent a public host", () => {
  expect(hasPublicSiteUrl("")).toBe(false);
  expect(readPublicPageUrl("")).toBe("");
  expect(readPublicAssetUrl("", "/og.png")).toBe("");
  expect(readPublicPageUrl("")).not.toContain(FORBIDDEN_PLACEHOLDER_HOST);
});

test("a live SITE_URL builds the page and asset URLs", () => {
  expect(hasPublicSiteUrl("https://actalog.com")).toBe(true);
  expect(readPublicPageUrl("https://actalog.com")).toBe("https://actalog.com/");
  expect(readPublicAssetUrl("https://actalog.com", "/og.png")).toBe(
    "https://actalog.com/og.png",
  );
});
