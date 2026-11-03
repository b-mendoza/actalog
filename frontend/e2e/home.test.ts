import { expect, test } from "@playwright/test";

import { NOT_FOUND_HEADING } from "#/domains/landing/landing-labels.mod";

const HTTP_OK = 200;
const HTTP_NOT_FOUND = 404;
const PREVIEW_IDLE_MS = 2500;

test("shows the Actalog landing", async ({ page }) => {
  await page.goto("/");

  await expect(page).toHaveTitle("Actalog: let your agent own the real work");
  await expect(
    page.getByRole("heading", { name: "Let your agent own the real work." }),
  ).toBeVisible();
  await expect(page.locator("body")).not.toContainText("Bedrock");
});

test("the landing robots meta stays noindex while SITE_URL is unset", async ({
  page,
}) => {
  await page.goto("/");
  const robots = page.locator('meta[name="robots"]');
  await expect(robots).toHaveAttribute("content", "noindex, nofollow");
});

test("robots.txt allows crawlers while noindex is on", async ({ request }) => {
  const response = await request.get("/robots.txt");
  expect(response.status()).toBe(HTTP_OK);
  const body = await response.text();
  expect(body).toContain("Allow: /");
  expect(body).not.toContain("Disallow: /");
});

test("the preview landing does not send PostHog events", async ({ page }) => {
  const relayUrls: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/relay")) {
      relayUrls.push(request.url());
    }
  });

  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Let your agent own the real work." }),
  ).toBeVisible();
  await page.waitForFunction(
    (minMs: number) => performance.now() >= minMs,
    PREVIEW_IDLE_MS,
  );

  expect(relayUrls).toEqual([]);
});

test("an unknown path returns HTTP 404", async ({ page }) => {
  const response = await page.goto("/missing-page");
  expect(response?.status()).toBe(HTTP_NOT_FOUND);
  await expect(
    page.getByRole("heading", { level: 1, name: NOT_FOUND_HEADING }),
  ).toBeVisible();
});
