import { expect, test } from "@playwright/test";

const HTTP_OK = 200;
const EMPTY_COUNT = 0;
const JSON_LD_SCRIPT_COUNT = 2;
const PREVIEW_IDLE_MS = 2500;

test("shows the Actalog landing", async ({ page }) => {
  await page.goto("/");

  await expect(page).toHaveTitle("Actalog: undo for AI agents");
  await expect(
    page.getByRole("heading", { name: "Undo for your AI agents." }),
  ).toBeVisible();
  await expect(page.locator("body")).not.toContainText("Bedrock");
});

test("the landing publishes canonical metadata", async ({ page }) => {
  await page.goto("/");
  const robots = page.locator('meta[name="robots"]');
  await expect(robots).toHaveCount(EMPTY_COUNT);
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
  const body = await response.text();
  expect(body).toContain("Allow: /");
  expect(body).toContain("Sitemap: https://actalog.com/sitemap.xml");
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
    page.getByRole("heading", { name: "Undo for your AI agents." }),
  ).toBeVisible();
  await page.waitForFunction(
    (minMs: number) => performance.now() >= minMs,
    PREVIEW_IDLE_MS,
  );

  expect(relayUrls).toEqual([]);
});

test("the dark system theme applies without a selected input", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/");

  await expect(page.getByRole("group", { name: "Theme" })).toBeVisible();
  await expect(page.getByRole("radio", { name: "Light" })).not.toBeChecked();
  await expect(page.getByRole("radio", { name: "Dark" })).not.toBeChecked();
  await expect(page.locator("main")).toHaveCSS(
    "background-color",
    "rgb(11, 11, 12)",
  );
});

test("Light overrides a dark system theme until reload", async ({ page }) => {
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
