import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const HTTP_NOT_FOUND = 404;
const DARK_BG = "rgb(9, 9, 9)";
const LIGHT_ERROR = "rgb(170, 28, 39)";

test("the landing at 320px dark has no detectable WCAG A or AA violations or horizontal overflow", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.setViewportSize({ height: 640, width: 320 });
  await page.goto("/");
  const hero = page.locator('[data-landing-section="hero"]');
  await expect(hero.getByRole("figure")).toBeVisible();
  expect(
    await page.evaluate(
      "document.documentElement.scrollWidth <= window.innerWidth",
    ),
  ).toBe(true);
  const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  expect(results.violations).toEqual([]);
});

test("forced colors has no detectable WCAG A or AA violations", async ({
  page,
}) => {
  await page.emulateMedia({
    colorScheme: "light",
    forcedColors: "active",
    reducedMotion: "reduce",
  });
  await page.goto("/", { waitUntil: "networkidle" });
  const recordTab = page.getByRole("button", { name: "Log" });
  await recordTab.click();
  await expect(recordTab).toHaveAttribute("aria-pressed", "true");
  const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  expect(results.violations).toEqual([]);
});

test("light and dark interactive states have no detectable WCAG A or AA violations", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto("/", { waitUntil: "networkidle" });
  const waitlist = page.locator("#waitlist-form");
  await waitlist.getByRole("button", { name: "Join the waitlist" }).click();
  const waitlistEmail = waitlist.getByLabel("Email (required)");
  await expect(waitlistEmail).toHaveAttribute("aria-invalid", "true");
  await waitlistEmail.hover();
  await expect(waitlistEmail).toHaveCSS("border-color", LIGHT_ERROR);

  const partners = page.locator("details#partners");
  await partners.locator("summary").click();
  await expect(partners).toHaveJSProperty("open", true);
  const partner = page.locator("#design-partner");
  await partner.getByRole("button", { name: "Send my application" }).click();
  const partnerEmail = partner.getByLabel("Email (required)");
  const partnerIncident = partner.getByLabel(
    "What was the last agent mistake that cost you time? (required)",
  );
  await expect(partnerEmail).toHaveAttribute("aria-invalid", "true");
  await expect(partnerIncident).toHaveAttribute("aria-invalid", "true");
  await partnerEmail.hover();
  await expect(partnerEmail).toHaveCSS("border-color", LIGHT_ERROR);
  await partnerIncident.hover();
  await expect(partnerIncident).toHaveCSS("border-color", LIGHT_ERROR);

  const faqItem = page.locator("[data-landing-faq='framework_checkpoints']");
  await faqItem.locator("summary").click();
  await expect(faqItem).toHaveJSProperty("open", true);
  const recordTab = page.getByRole("button", { name: "Log" });
  await recordTab.click();
  await expect(recordTab).toHaveAttribute("aria-pressed", "true");

  const builder = new AxeBuilder({ page }).withTags(AXE_TAGS);
  const lightResults = await builder.analyze();
  expect(lightResults.violations, "light palette").toEqual([]);

  await page.getByRole("radio", { name: "Dark" }).check();
  await expect(page.getByRole("main")).toHaveCSS("background-color", DARK_BG);
  const darkResults = await builder.analyze();
  expect(darkResults.violations, "dark palette").toEqual([]);
});

test("the 404 page has no detectable WCAG A or AA violations", async ({
  page,
}) => {
  const response = await page.goto("/missing-page");
  expect(response?.status()).toBe(HTTP_NOT_FOUND);
  await expect(page).toHaveTitle("Page not found · Actalog");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  expect(results.violations).toEqual([]);
});
