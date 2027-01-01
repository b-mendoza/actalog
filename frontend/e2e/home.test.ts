import type { APIResponse, Response } from "@playwright/test";
import { expect, test } from "@playwright/test";

const HTTP_OK = 200;
const JSON_LD_SCRIPT_COUNT = 2;
const REQUEST_ID_HEADER = "x-request-id";
const REQUEST_ID_PATTERN = /^[0-9a-f]{32}$/v;

function expectRequestId(response: APIResponse | Response | null): string {
  expect(response).not.toBeNull();
  const requestId = response?.headers()[REQUEST_ID_HEADER] ?? "";
  expect(requestId).toMatch(REQUEST_ID_PATTERN);
  return requestId;
}

test("the landing publishes canonical metadata", async ({ page, request }) => {
  const response = await page.goto("/");
  const firstRequestId = expectRequestId(response);
  const secondResponse = await request.get("/");
  const secondRequestId = expectRequestId(secondResponse);
  expect(secondRequestId).not.toBe(firstRequestId);

  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    "href",
    "https://actalog.com/",
  );
  await expect(page.locator('script[type="application/ld+json"]')).toHaveCount(
    JSON_LD_SCRIPT_COUNT,
  );
});

test("robots.txt publishes the sitemap URL", async ({ request }) => {
  const response = await request.get("/robots.txt");
  expect(response.status()).toBe(HTTP_OK);
  const firstRequestId = expectRequestId(response);
  const body = await response.text();
  expect(body).toContain("Allow: /");
  expect(body).toContain("Sitemap: https://actalog.com/sitemap.xml");

  const secondResponse = await request.get("/robots.txt");
  expect(secondResponse.status()).toBe(HTTP_OK);
  const secondRequestId = expectRequestId(secondResponse);
  expect(secondRequestId).not.toBe(firstRequestId);
});

test("sitemap.xml uses the public site URL", async ({ request }) => {
  const response = await request.get("/sitemap.xml");
  expect(response.status()).toBe(HTTP_OK);
  const firstRequestId = expectRequestId(response);
  expect(await response.text()).toContain("<loc>https://actalog.com/</loc>");

  const secondResponse = await request.get("/sitemap.xml");
  expect(secondResponse.status()).toBe(HTTP_OK);
  const secondRequestId = expectRequestId(secondResponse);
  expect(secondRequestId).not.toBe(firstRequestId);
});

test("Light overrides a dark system theme; reload restores the system theme with neither radio selected", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/", { waitUntil: "networkidle" });
  await page.getByRole("radio", { name: "Light" }).check();

  await expect(page.getByRole("radio", { name: "Light" })).toBeChecked();
  await expect(page.getByRole("radio", { name: "Dark" })).not.toBeChecked();
  await expect(page.locator("main")).toHaveCSS(
    "background-color",
    "rgb(255, 255, 255)",
  );

  await page.reload();

  await expect(page.getByRole("radio", { name: "Light" })).not.toBeChecked();
  await expect(page.getByRole("radio", { name: "Dark" })).not.toBeChecked();
  await expect(page.locator("main")).toHaveCSS(
    "background-color",
    "rgb(11, 11, 12)",
  );
});

test("Dark overrides a light system theme", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/", { waitUntil: "networkidle" });
  await expect(page.locator("main")).toHaveCSS(
    "background-color",
    "rgb(255, 255, 255)",
  );
  await page.getByRole("radio", { name: "Dark" }).check();

  await expect(page.getByRole("radio", { name: "Dark" })).toBeChecked();
  await expect(page.getByRole("radio", { name: "Light" })).not.toBeChecked();
  await expect(page.locator("main")).toHaveCSS(
    "background-color",
    "rgb(11, 11, 12)",
  );
});
