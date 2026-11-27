import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const NARROW_VIEWPORT_WIDTH = 320;
const NARROW_VIEWPORT_HEIGHT = 640;
const HTTP_NOT_FOUND = 404;
const HERO_HEADING_PATTERN = /Undo for your AI agents\./v;
const FRAMEWORK_FIELD_NAME = "Which agent or framework do you use? (required)";
const INCIDENT_FIELD_NAME =
  "What was the last agent mistake that cost you time? (required)";

test("the landing has no detectable WCAG A or AA violations in light", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    HERO_HEADING_PATTERN,
  );
  const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  expect(results.violations).toEqual([]);
});

test("the landing at 320px dark has no detectable WCAG A or AA violations or horizontal overflow", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.setViewportSize({
    height: NARROW_VIEWPORT_HEIGHT,
    width: NARROW_VIEWPORT_WIDTH,
  });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    HERO_HEADING_PATTERN,
  );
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
  await expect(
    page.getByRole("region", {
      name: "Walkthrough of the planned signed log.",
    }),
  ).toBeVisible();
  const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  expect(results.violations).toEqual([]);
});

test("light theme interactive states have no detectable WCAG A or AA violations", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto("/", { waitUntil: "networkidle" });
  const waitlist = page.locator("#waitlist");
  await expect(waitlist.getByLabel("Email (required)")).toHaveJSProperty(
    "required",
    true,
  );
  await waitlist
    .getByRole("button", { name: "Tell me when it is ready" })
    .click();
  await expect(waitlist.getByLabel("Email (required)")).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  const partner = page.locator("#design-partner");
  await expect(partner.getByLabel("Email (required)")).toHaveJSProperty(
    "required",
    true,
  );
  await expect(partner.getByLabel(FRAMEWORK_FIELD_NAME)).toHaveJSProperty(
    "required",
    true,
  );
  await expect(partner.getByLabel(INCIDENT_FIELD_NAME)).toHaveJSProperty(
    "required",
    true,
  );
  await partner
    .getByRole("button", { name: "Talk about your last incident" })
    .click();
  await expect(partner.getByLabel("Email (required)")).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expect(partner.getByLabel(FRAMEWORK_FIELD_NAME)).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expect(partner.getByLabel(INCIDENT_FIELD_NAME)).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  const faqItem = page.locator("[data-landing-faq='framework_checkpoints']");
  await faqItem.locator("summary").click();
  await expect(faqItem).toHaveJSProperty("open", true);
  const recordTab = page.getByRole("button", { name: "Log" });
  await recordTab.click();
  await expect(recordTab).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.getByRole("region", {
      name: "Walkthrough of the planned signed log.",
    }),
  ).toBeVisible();
  const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  expect(results.violations).toEqual([]);
});

test("dark theme interactive states have no detectable WCAG A or AA violations", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto("/", { waitUntil: "networkidle" });
  await page.getByRole("radio", { name: "Dark" }).check();
  await expect(page.locator("main")).toHaveCSS(
    "background-color",
    "rgb(11, 11, 12)",
  );
  const waitlist = page.locator("#waitlist");
  await waitlist
    .getByRole("button", { name: "Tell me when it is ready" })
    .click();
  await expect(waitlist.getByLabel("Email (required)")).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  const partner = page.locator("#design-partner");
  await partner
    .getByRole("button", { name: "Talk about your last incident" })
    .click();
  await expect(partner.getByLabel("Email (required)")).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expect(partner.getByLabel(FRAMEWORK_FIELD_NAME)).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expect(partner.getByLabel(INCIDENT_FIELD_NAME)).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  const faqItem = page.locator("[data-landing-faq='framework_checkpoints']");
  await faqItem.locator("summary").click();
  await expect(faqItem).toHaveJSProperty("open", true);
  const recordTab = page.getByRole("button", { name: "Log" });
  await recordTab.click();
  await expect(recordTab).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.getByRole("region", {
      name: "Walkthrough of the planned signed log.",
    }),
  ).toBeVisible();
  const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  expect(results.violations).toEqual([]);
});

test("the 404 page has no detectable WCAG A or AA violations", async ({
  page,
}) => {
  const response = await page.goto("/missing-page");
  expect(response?.status()).toBe(HTTP_NOT_FOUND);
  await expect(page).toHaveTitle("Page not found · Actalog");
  await expect(
    page.getByRole("heading", { level: 1, name: "Page not found" }),
  ).toBeVisible();
  const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  expect(results.violations).toEqual([]);
});

test("the theme follows a system change without a selected input", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto("/", { waitUntil: "networkidle" });
  await expect(page.locator("main")).toHaveCSS(
    "background-color",
    "rgb(255, 255, 255)",
  );
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(page.locator("main")).toHaveCSS(
    "background-color",
    "rgb(11, 11, 12)",
  );
  await expect(page.getByRole("radio", { name: "Light" })).not.toBeChecked();
  await expect(page.getByRole("radio", { name: "Dark" })).not.toBeChecked();
});
