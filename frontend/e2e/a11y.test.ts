import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

import {
  EARLY_ACCESS_SAVE_FAILED_STATUS,
  EMAIL_EMPTY_ERROR,
  EMAIL_FIELD_LABEL,
  FRAMEWORK_EMPTY_ERROR,
  HONEYPOT_FIELD_LABEL,
  LAST_INCIDENT_EMPTY_ERROR,
  LAST_INCIDENT_FIELD_LABEL,
  NOT_FOUND_HEADING,
  PRIMARY_CTA_LABEL,
  RECORD_TAB_LABEL,
  THEME_LABEL,
  WAITLIST_SUBMIT_LABEL,
} from "#/domains/landing/landing-labels.mod";

const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const AXE_VIOLATION_JSON_INDENT = 2;
const NARROW_VIEWPORT_WIDTH = 320;
const PHONE_VIEWPORT_WIDTH = 390;
const NARROW_VIEWPORT_HEIGHT = 640;
const LANDING_TABLE_REGION_COUNT = 2;
const EMPTY_COUNT = 0;
const HERO_HEADING_PATTERN = /Undo for your AI agents\./v;
const FRAMEWORK_FIELD_NAME = "Which agent or framework do you use? (required)";

test("the landing has no detectable WCAG A or AA violations in light", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto("/");
  await waitForLandingTables(page);
  await expectNoAxeViolations(page);
});

test("the landing has no detectable WCAG A or AA violations in dark", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.goto("/");
  await waitForLandingTables(page);
  await expectNoAxeViolations(page);
});

test("the landing at 320px has no detectable WCAG A or AA violations", async ({
  page,
}) => {
  await page.setViewportSize({
    height: NARROW_VIEWPORT_HEIGHT,
    width: NARROW_VIEWPORT_WIDTH,
  });
  await page.goto("/");
  await waitForLandingTables(page);
  await expectNoAxeViolations(page);
});

test("the landing at 320px dark has no detectable WCAG A or AA violations", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.setViewportSize({
    height: NARROW_VIEWPORT_HEIGHT,
    width: NARROW_VIEWPORT_WIDTH,
  });
  await page.goto("/");
  await waitForLandingTables(page);
  await expectNoAxeViolations(page);
});

test("forced colors has no detectable WCAG A or AA violations", async ({
  page,
}) => {
  await page.emulateMedia({
    colorScheme: "light",
    forcedColors: "active",
    reducedMotion: "reduce",
  });
  await page.goto("/");
  await waitForLandingTables(page);
  await expectNoAxeViolations(page);
});

test("the waitlist error state has no detectable WCAG A or AA violations", async ({
  page,
}) => {
  await page.goto("/", { waitUntil: "networkidle" });
  const waitlist = page.locator("#waitlist");
  await waitlist.getByLabel(EMAIL_FIELD_LABEL).click();
  await waitlist.getByRole("button", { name: WAITLIST_SUBMIT_LABEL }).click();
  await expect(waitlist.getByLabel(EMAIL_FIELD_LABEL)).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expectNoAxeViolations(page, "#waitlist");
});

test("the design-partner error state has no detectable WCAG A or AA violations", async ({
  page,
}) => {
  await page.goto("/", { waitUntil: "networkidle" });
  await waitForLandingTables(page);
  const partner = page.locator("#design-partner");
  await partner.getByRole("button", { name: PRIMARY_CTA_LABEL }).click();
  await expect(partner.getByLabel(EMAIL_FIELD_LABEL)).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expect(partner.getByText(EMAIL_EMPTY_ERROR)).toBeVisible();
  await expect(partner.getByText(FRAMEWORK_EMPTY_ERROR)).toBeVisible();
  await expect(partner.getByText(LAST_INCIDENT_EMPTY_ERROR)).toBeVisible();
  await expectNoAxeViolations(page, "#design-partner");
});

test("an open FAQ item has no detectable WCAG A or AA violations", async ({
  page,
}) => {
  await page.goto("/");
  await waitForLandingTables(page);
  const faqItem = page.locator("[data-landing-faq='framework_checkpoints']");
  await faqItem.locator("summary").click();
  await expect(faqItem).toHaveJSProperty("open", true);
  await expectNoAxeViolations(page, "#faq");
});

test("the Log panel has no detectable WCAG A or AA violations", async ({
  page,
}) => {
  await page.goto("/", { waitUntil: "networkidle" });
  const recordTab = page.getByRole("button", { name: RECORD_TAB_LABEL });
  await recordTab.click();
  await expect(recordTab).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("run_7f3a")).toBeVisible();
  await expectNoAxeViolations(page, "figure");
});

test("the 404 page has no detectable WCAG A or AA violations", async ({
  page,
}) => {
  await page.goto("/missing-page");
  await expect(
    page.getByRole("heading", { level: 1, name: NOT_FOUND_HEADING }),
  ).toBeVisible();
  await expectNoAxeViolations(page);
});

test("dark theme interactive states have no detectable WCAG A or AA violations", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto("/", { waitUntil: "networkidle" });
  const themeToggle = page.getByRole("button", { name: THEME_LABEL });
  await expect(themeToggle).toHaveAttribute("aria-pressed", "false");
  await themeToggle.click();
  await expect(themeToggle).toHaveAttribute("aria-pressed", "true");
  const recordTab = page.getByRole("button", { name: RECORD_TAB_LABEL });
  await recordTab.click();
  await expect(recordTab).toHaveAttribute("aria-pressed", "true");
  await expectNoAxeViolations(page);
});

test("the theme toggle follows a system theme change", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto("/", { waitUntil: "networkidle" });
  const themeToggle = page.getByRole("button", { name: THEME_LABEL });
  await expect(themeToggle).toHaveAttribute("aria-pressed", "false");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(themeToggle).toHaveAttribute("aria-pressed", "true");
});

test("the honeypot fields stay out of the accessibility tree", async ({
  page,
}) => {
  await page.goto("/", { waitUntil: "networkidle" });
  await expect(
    page.getByRole("textbox", { name: HONEYPOT_FIELD_LABEL }),
  ).toHaveCount(EMPTY_COUNT);
});

test("the dark waitlist error state has no detectable WCAG A or AA violations", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.goto("/", { waitUntil: "networkidle" });
  const waitlist = page.locator("#waitlist");
  await waitlist.getByRole("button", { name: WAITLIST_SUBMIT_LABEL }).click();
  await expect(waitlist.getByLabel(EMAIL_FIELD_LABEL)).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expectNoAxeViolations(page, "#waitlist");
});

test("a failed waitlist submit moves focus to the first invalid field", async ({
  page,
}) => {
  await page.goto("/", { waitUntil: "networkidle" });
  const waitlist = page.locator("#waitlist");
  await waitlist.getByRole("button", { name: WAITLIST_SUBMIT_LABEL }).click();
  await expect(waitlist.getByLabel(EMAIL_FIELD_LABEL)).toBeFocused();
});

test("a failed design-partner submit moves focus to the first invalid field", async ({
  page,
}) => {
  await page.goto("/", { waitUntil: "networkidle" });
  const partner = page.locator("#design-partner");
  await partner.getByRole("button", { name: PRIMARY_CTA_LABEL }).click();
  await expect(partner.getByLabel(EMAIL_FIELD_LABEL)).toBeFocused();
  await expect(partner.getByText(EMAIL_EMPTY_ERROR)).toBeVisible();
  await expect(partner.getByText(FRAMEWORK_EMPTY_ERROR)).toBeVisible();
  await expect(partner.getByText(LAST_INCIDENT_EMPTY_ERROR)).toBeVisible();
});

test("a failed design-partner save moves focus to the failure status", async ({
  page,
}) => {
  await page.goto("/", { waitUntil: "networkidle" });
  const partner = page.locator("#design-partner");
  await partner.getByLabel(EMAIL_FIELD_LABEL).fill("name@company.com");
  await partner.getByLabel(FRAMEWORK_FIELD_NAME).fill("Claude Code");
  await partner
    .getByLabel(LAST_INCIDENT_FIELD_LABEL)
    .fill("The agent dropped a staging table.");
  await partner.getByRole("button", { name: PRIMARY_CTA_LABEL }).click();
  const status = page.locator("#partner-status");
  await expect(status).toHaveText(EARLY_ACCESS_SAVE_FAILED_STATUS);
  await expect(status).toBeFocused();
});

test("the landing does not overflow horizontally at 320px", async ({
  page,
}) => {
  await page.setViewportSize({
    height: NARROW_VIEWPORT_HEIGHT,
    width: NARROW_VIEWPORT_WIDTH,
  });
  await page.goto("/");
  await expectNoHorizontalOverflow(page);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    HERO_HEADING_PATTERN,
  );
});

test("the landing does not overflow horizontally at 390px", async ({
  page,
}) => {
  await page.setViewportSize({
    height: NARROW_VIEWPORT_HEIGHT,
    width: PHONE_VIEWPORT_WIDTH,
  });
  await page.goto("/");
  await expectNoHorizontalOverflow(page);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    HERO_HEADING_PATTERN,
  );
});

async function waitForLandingTables(page: Page): Promise<void> {
  await expect(page.locator("[data-landing-scroll-ready='true']")).toHaveCount(
    LANDING_TABLE_REGION_COUNT,
  );
}

async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  expect(
    await page.evaluate(
      "document.documentElement.scrollWidth <= window.innerWidth",
    ),
  ).toBe(true);
}

async function expectNoAxeViolations(
  page: Page,
  include?: string,
): Promise<void> {
  const builder = new AxeBuilder({ page }).withTags(AXE_TAGS);
  const scoped = include == null ? builder : builder.include(include);
  const results = await scoped.analyze();
  expect(results.violations, formatAxeViolations(results.violations)).toEqual(
    [],
  );
}

function formatAxeViolations(violations: unknown): string {
  return JSON.stringify(violations, null, AXE_VIOLATION_JSON_INDENT);
}
