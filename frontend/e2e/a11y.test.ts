import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import * as z from "zod";

const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const HTTP_NOT_FOUND = 404;
const SMALL_PHONE_WIDTH = 320;
const SMALL_PHONE_HEIGHT = 640;
const PHONE_WIDTH = 390;
const PHONE_HEIGHT = 844;
const CORNER_CELL_COUNT = 4;
const LIGHT_BG = "rgb(255, 255, 255)";
const DARK_BG = "rgb(9, 9, 9)";
const LIGHT_ERROR = "rgb(170, 28, 39)";
const WITH_ACTALOG_HEADING = /With Actalog/v;

const NO_OVERFLOW_EXPR =
  "document.documentElement.scrollWidth <= window.innerWidth";

const FORCED_COLORS_EXPR = `(() => {
  const probe = document.createElement("div");
  probe.style.backgroundColor = "Canvas";
  probe.style.color = "CanvasText";
  document.body.append(probe);
  const style = getComputedStyle(probe);
  const canvasColor = style.backgroundColor;
  const canvasTextColor = style.color;
  probe.remove();
  const art = document.querySelector('svg[data-hero-art="off"]');
  const occluder = art?.querySelector("[data-occluder]");
  return {
    artStroke: art == null ? "" : getComputedStyle(art).stroke,
    canvasColor,
    canvasTextColor,
    occluderFill: occluder == null ? "" : getComputedStyle(occluder).fill,
  };
})()`;

const REDUCED_MOTION_EXPR = `(() => {
  const proposal = document.querySelector('#comparison [data-step="2"]');
  const tablist = document.querySelector('[role="tablist"]');
  return {
    afterTransition: tablist == null ? "" : getComputedStyle(tablist, "::after").transitionDuration,
    proposalOpacity: proposal == null ? "" : getComputedStyle(proposal).opacity,
    running: document.getAnimations().length,
  };
})()`;

const SECOND_CORNER_EXPR = `(() => {
  const cell = document.querySelectorAll("#how-it-works article.landing-corner")[1];
  if (cell == null) return { afterOpacity: "", beforeOpacity: "" };
  return {
    afterOpacity: getComputedStyle(cell, "::after").opacity,
    beforeOpacity: getComputedStyle(cell, "::before").opacity,
  };
})()`;

const forcedColorsSchema = z.object({
  artStroke: z.string().trim(),
  canvasColor: z.string().trim(),
  canvasTextColor: z.string().trim(),
  occluderFill: z.string().trim(),
});

const reducedMotionSchema = z.object({
  afterTransition: z.string().trim(),
  proposalOpacity: z.string().trim(),
  running: z.number(),
});

const cornerVisibilitySchema = z.object({
  afterOpacity: z.string().trim(),
  beforeOpacity: z.string().trim(),
});

test("320px dark and 390px cover all tabs, dial states, and disclosures with no overflow or WCAG violations", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.setViewportSize({
    height: SMALL_PHONE_HEIGHT,
    width: SMALL_PHONE_WIDTH,
  });
  await page.goto("/", { waitUntil: "networkidle" });
  await expect(page.locator('svg[data-hero-art="off"]')).toBeVisible();

  await page.getByRole("tab", { name: "Trace a test failure" }).click();
  expect(await page.evaluate(NO_OVERFLOW_EXPR)).toBe(true);
  await page.getByRole("tab", { name: "Recover local edits" }).click();
  expect(await page.evaluate(NO_OVERFLOW_EXPR)).toBe(true);
  await page.getByRole("tab", { name: "Retire a production table" }).click();
  expect(await page.evaluate(NO_OVERFLOW_EXPR)).toBe(true);
  await page.getByRole("tab", { name: "Clean up staging" }).click();
  expect(await page.evaluate(NO_OVERFLOW_EXPR)).toBe(true);

  const backButton = page.locator('button[data-action="back"]');
  await backButton.click();
  await backButton.click();
  await backButton.click();
  await expect(
    page.getByRole("slider", { name: "Compare both timelines by step" }),
  ).toHaveAttribute("aria-valuetext", "Step 1 of 4: Task");

  await page.locator('[data-layout="timeline-log"] details summary').click();
  await page.locator("details#security summary").click();
  await page.locator("details#partners summary").click();

  const results320 = await new AxeBuilder({ page })
    .withTags(AXE_TAGS)
    .analyze();
  expect(results320.violations).toEqual([]);

  await page.setViewportSize({ height: PHONE_HEIGHT, width: PHONE_WIDTH });
  expect(await page.evaluate(NO_OVERFLOW_EXPR)).toBe(true);
});

test("forced colors preserves Canvas occluders, CanvasText strokes, accessible names, and WCAG compliance", async ({
  page,
}) => {
  await page.emulateMedia({
    colorScheme: "light",
    forcedColors: "active",
    reducedMotion: "reduce",
  });
  await page.goto("/", { waitUntil: "networkidle" });

  await expect(
    page.getByRole("figure", { name: "Two timelines" }),
  ).toBeVisible();
  await expect(page.getByRole("tablist", { name: "Scenario" })).toBeVisible();
  await expect(
    page.getByRole("group", { name: "Timeline controls" }),
  ).toBeVisible();
  await expect(
    page.getByRole("slider", { name: "Compare both timelines by step" }),
  ).toHaveAttribute("aria-valuetext", "Step 4 of 4: Outcome");
  await expect(
    page.getByRole("heading", { level: 2, name: "Without Actalog" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { level: 2, name: WITH_ACTALOG_HEADING }),
  ).toBeVisible();

  const logDetails = page.locator('[data-layout="timeline-log"] details');
  await logDetails.locator("summary").click();
  await expect(logDetails).toHaveJSProperty("open", true);

  const colorAudit = forcedColorsSchema.parse(
    await page.evaluate(FORCED_COLORS_EXPR),
  );
  expect(colorAudit.artStroke).toBe(colorAudit.canvasTextColor);
  expect(colorAudit.occluderFill).toBe(colorAudit.canvasColor);

  const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  expect(results.violations).toEqual([]);
});

test("light and dark interactive states preserve reduced motion, error hover borders, corners, and WCAG compliance", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto("/", { waitUntil: "networkidle" });

  const reducedCheck = reducedMotionSchema.parse(
    await page.evaluate(REDUCED_MOTION_EXPR),
  );
  expect(reducedCheck.running).toBe(0);
  expect(reducedCheck.proposalOpacity).toBe("1");
  expect(reducedCheck.afterTransition).toBe("0s");

  const cornerCells = page.locator("#how-it-works article.landing-corner");
  await expect(cornerCells).toHaveCount(CORNER_CELL_COUNT);
  await expect(page.locator(".landing-corner")).toHaveCount(CORNER_CELL_COUNT);
  await cornerCells.first().focus();
  await page.keyboard.press("Tab");
  const cornerVisibility = cornerVisibilitySchema.parse(
    await page.evaluate(SECOND_CORNER_EXPR),
  );
  expect(cornerVisibility.beforeOpacity).toBe("1");
  expect(cornerVisibility.afterOpacity).toBe("1");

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

  const security = page.locator("details#security");
  await security.locator("summary").click();
  await expect(security).toHaveJSProperty("open", true);

  const logDetails = page.locator('[data-layout="timeline-log"] details');
  await logDetails.locator("summary").click();
  await expect(logDetails).toHaveJSProperty("open", true);

  await expect(page.getByRole("main")).toHaveCSS("background-color", LIGHT_BG);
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
