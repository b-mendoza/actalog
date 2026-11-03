import { expect, test } from "@playwright/test";

const HTTP_OK = 200;
const EMPTY_COUNT = 0;
const PUBLIC_SITE_URL = "https://actalog.com";

test("an indexable build omits robots noindex and publishes the canonical host", async ({
  page,
}) => {
  await page.goto("/");

  await expect(page.locator('meta[name="robots"]')).toHaveCount(EMPTY_COUNT);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    "href",
    `${PUBLIC_SITE_URL}/`,
  );
});

test("robots.txt and sitemap.xml use the public SITE_URL", async ({
  request,
}) => {
  const robots = await request.get("/robots.txt");
  expect(robots.status()).toBe(HTTP_OK);
  expect(await robots.text()).toContain(
    `Sitemap: ${PUBLIC_SITE_URL}/sitemap.xml`,
  );

  const sitemap = await request.get("/sitemap.xml");
  expect(sitemap.status()).toBe(HTTP_OK);
  expect(await sitemap.text()).toContain(`<loc>${PUBLIC_SITE_URL}/</loc>`);
});
