import type { APIResponse, Response } from "@playwright/test";
import { expect, test } from "@playwright/test";

const HTTP_OK = 200;
const JSON_LD_SCRIPT_COUNT = 2;
const REQUEST_ID_HEADER = "x-request-id";
const REQUEST_ID_PATTERN = /^[0-9a-f]{32}$/v;
const REFERENCE_PREFIX_LENGTH = 16;
const SERVER_FN_PATH = "/_serverFn/";
const BASE_FAILURE_MESSAGE =
  "We could not save that. Try again, or reach us on X or LinkedIn.";

function expectRequestId(response: APIResponse | Response | null): string {
  expect(response).not.toBeNull();
  const requestId = response?.headers()[REQUEST_ID_HEADER] ?? "";
  expect(requestId).toMatch(REQUEST_ID_PATTERN);
  return requestId;
}

function isServerFunctionPost(response: Response): boolean {
  return (
    response.url().includes(SERVER_FN_PATH) &&
    response.request().method() === "POST"
  );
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

test("waitlist shows a failure reference from X-Request-ID and keeps local validation reference-free", async ({
  page,
}) => {
  await page.goto("/", { waitUntil: "networkidle" });
  const waitlist = page.locator("#waitlist");
  const email = waitlist.getByLabel("Email (required)");
  const submit = waitlist.getByRole("button");
  const status = waitlist.locator("#waitlist-status");

  await submit.click();
  await expect(email).toHaveAttribute("aria-invalid", "true");
  await expect(status).toHaveText("");
  await expect(status).not.toContainText("Reference:");

  await email.fill("name@company.com");
  const responsePromise = page.waitForResponse(isServerFunctionPost);
  await submit.click();
  const response = await responsePromise;
  const requestId = expectRequestId(response);
  const reference = requestId.slice(0, REFERENCE_PREFIX_LENGTH);

  await expect(status).toBeFocused();
  await expect(status).toHaveText(
    `${BASE_FAILURE_MESSAGE} Reference: ${reference}.`,
  );
});

test("waitlist omits the reference while offline and shows a new reference once back online", async ({
  context,
  page,
}) => {
  await page.goto("/", { waitUntil: "networkidle" });
  const waitlist = page.locator("#waitlist");
  const submit = waitlist.getByRole("button");
  const status = waitlist.locator("#waitlist-status");
  await waitlist.getByLabel("Email (required)").fill("name@company.com");

  try {
    await context.setOffline(true);
    await submit.click();
    await expect(status).toBeFocused();
    await expect(status).toHaveText(BASE_FAILURE_MESSAGE);
    await expect(status).not.toContainText("Reference:");
  } finally {
    await context.setOffline(false);
  }

  const responsePromise = page.waitForResponse(isServerFunctionPost);
  await submit.click();
  const response = await responsePromise;
  const requestId = expectRequestId(response);
  const reference = requestId.slice(0, REFERENCE_PREFIX_LENGTH);

  await expect(status).toBeFocused();
  await expect(status).toHaveText(
    `${BASE_FAILURE_MESSAGE} Reference: ${reference}.`,
  );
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
