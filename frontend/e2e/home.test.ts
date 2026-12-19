import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";
import * as z from "zod";

const HTTP_OK = 200;
const JSON_LD_SCRIPT_COUNT = 2;
const PX_TOLERANCE = 2;
const HERO_ASPECT_WIDTH = 520;
const HERO_ASPECT_HEIGHT = 380;
const HERO_DESKTOP_RATIO = 0.9;
const PHONE_WIDTH = 390;
const PHONE_HEIGHT = 844;
const SMALL_PHONE_WIDTH = 320;
const SMALL_PHONE_HEIGHT = 640;
const TABLET_WIDTH = 768;
const TABLET_HEIGHT = 1024;
const DESKTOP_WIDTH = 1440;
const DESKTOP_HEIGHT = 900;
const PHONE_ART_WIDTH = 320;
const SMALL_PHONE_ART_WIDTH = 288;
const DARK_BG = "rgb(9, 9, 9)";
const LIGHT_BG = "rgb(255, 255, 255)";

const stringArraySchema = z.array(z.string().trim());
const indicatorMetricsSchema = z.object({
  afterLeft: z.number(),
  afterWidth: z.number(),
  matrixX: z.number(),
  tabLeft: z.number(),
  tabWidth: z.number(),
});
const desktopHeroMetricsSchema = z.object({
  artWidth: z.number(),
  rightCellWidth: z.number(),
});

const INDICATOR_EXPR = `(() => {
  const tablist = document.querySelector('[role="tablist"]');
  const selected = tablist?.querySelector('[role="tab"][aria-selected="true"]');
  if (!(tablist instanceof HTMLElement) || !(selected instanceof HTMLElement)) return null;
  const style = getComputedStyle(tablist, "::after");
  const matrix = new DOMMatrixReadOnly(style.transform);
  const listRect = tablist.getBoundingClientRect();
  const tabRect = selected.getBoundingClientRect();
  return {
    afterLeft: listRect.left - tablist.scrollLeft + matrix.m41,
    afterWidth: Number.parseFloat(style.width),
    matrixX: matrix.m41,
    tabLeft: tabRect.left,
    tabWidth: tabRect.width,
  };
})()`;
const DESKTOP_HERO_EXPR = `(() => {
  const hero = document.querySelector('[data-layout="hero"]');
  const art = document.querySelector('svg[data-hero-art="off"]');
  if (hero == null || art == null) return null;
  const cols = getComputedStyle(hero).gridTemplateColumns.split(" ");
  return { artWidth: art.getBoundingClientRect().width, rightCellWidth: Number.parseFloat(cols[1] ?? "0") };
})()`;
const NO_OVERFLOW_EXPR =
  "document.documentElement.scrollWidth <= window.innerWidth";
const ACTIVE_ANIMATIONS_EXPR = `(() => {
  const panel = document.querySelector('#comparison [role="tabpanel"]:not([hidden])');
  return panel == null ? [] : panel.getAnimations({ subtree: true }).map((a) => (a instanceof CSSAnimation ? a.animationName : ""));
})()`;
function expectClose(actual: number, expected: number) {
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(PX_TOLERANCE);
}

function requireObject<T extends object>(
  value: T | null | undefined,
  label: string,
): T {
  if (value == null) throw new Error(`Expected ${label}`);
  return value;
}

async function readIndicator(page: Page) {
  const raw = await page.evaluate(INDICATOR_EXPR);
  const parsed = indicatorMetricsSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

async function waitForIndicatorAligned(page: Page) {
  await expect
    .poll(async () => {
      const metrics = await readIndicator(page);
      return metrics == null
        ? Infinity
        : Math.max(
            Math.abs(metrics.afterLeft - metrics.tabLeft),
            Math.abs(metrics.afterWidth - metrics.tabWidth),
          );
    })
    .toBeLessThanOrEqual(PX_TOLERANCE);
  return requireObject(await readIndicator(page), "aligned tab indicator");
}

test("the landing publishes canonical metadata, title, and description", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page).toHaveTitle(
    "Actalog: validation, steering and undo for AI agents",
  );
  await expect(page.locator('meta[name="description"]')).toHaveAttribute(
    "content",
    "We’re building validation, steering and undo for AI agents. See how Actalog could help agents finish long tasks with fewer approval prompts.",
  );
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
});

test("sitemap.xml uses the public site URL", async ({ request }) => {
  const response = await request.get("/sitemap.xml");
  expect(response.status()).toBe(HTTP_OK);
  expect(await response.text()).toContain("<loc>https://actalog.com/</loc>");
});

test("Light overrides a dark system theme; reload restores the system theme with neither radio selected", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/", { waitUntil: "networkidle" });
  await page.getByRole("radio", { name: "Light" }).check();
  await expect(page.getByRole("radio", { name: "Light" })).toBeChecked();
  await expect(page.getByRole("radio", { name: "Dark" })).not.toBeChecked();
  await expect(page.locator("main")).toHaveCSS("background-color", LIGHT_BG);

  await page.reload();
  await expect(page.getByRole("radio", { name: "Light" })).not.toBeChecked();
  await expect(page.getByRole("radio", { name: "Dark" })).not.toBeChecked();
  await expect(page.locator("main")).toHaveCSS("background-color", DARK_BG);
});

test("Dark overrides a light system theme", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/", { waitUntil: "networkidle" });
  await expect(page.locator("main")).toHaveCSS("background-color", LIGHT_BG);
  await page.getByRole("radio", { name: "Dark" }).check();
  await expect(page.getByRole("radio", { name: "Dark" })).toBeChecked();
  await expect(page.getByRole("radio", { name: "Light" })).not.toBeChecked();
  await expect(page.locator("main")).toHaveCSS("background-color", DARK_BG);
});

test("default-off SSR and hydrated hero art match approved geometry across viewports", async ({
  page,
  request,
}) => {
  const response = await request.get("/");
  expect(response.status()).toBe(HTTP_OK);
  const html = await response.text();
  expect(html).toContain('data-hero-art="off"');
  expect(html).not.toContain('data-layout="hero-art"');
  expect(html).not.toContain('data-hero-art="pending"');

  await page.setViewportSize({ height: PHONE_HEIGHT, width: PHONE_WIDTH });
  await page.goto("/", { waitUntil: "networkidle" });
  const offArt = page.locator('svg[data-hero-art="off"]');
  await expect(offArt).toBeVisible();
  await expect(page.locator('[data-layout="hero-art"]')).toHaveCount(0);

  const phoneBox = requireObject(await offArt.boundingBox(), "phone hero box");
  const expectedPhoneHeight =
    (PHONE_ART_WIDTH * HERO_ASPECT_HEIGHT) / HERO_ASPECT_WIDTH;
  expectClose(phoneBox.width, PHONE_ART_WIDTH);
  expectClose(phoneBox.height, expectedPhoneHeight);

  const tabsBox = requireObject(
    await page.getByRole("tablist", { name: "Scenario" }).boundingBox(),
    "scenario tablist box",
  );
  expect(tabsBox.y).toBeLessThan(PHONE_HEIGHT);

  await page.setViewportSize({
    height: SMALL_PHONE_HEIGHT,
    width: SMALL_PHONE_WIDTH,
  });
  const smallBox = requireObject(await offArt.boundingBox(), "320px hero box");
  const expectedSmallHeight =
    (SMALL_PHONE_ART_WIDTH * HERO_ASPECT_HEIGHT) / HERO_ASPECT_WIDTH;
  expectClose(smallBox.width, SMALL_PHONE_ART_WIDTH);
  expectClose(smallBox.height, expectedSmallHeight);

  await page.setViewportSize({ height: DESKTOP_HEIGHT, width: DESKTOP_WIDTH });
  const desktopMetrics = desktopHeroMetricsSchema.parse(
    await page.evaluate(DESKTOP_HERO_EXPR),
  );
  const expectedDesktopWidth = Math.min(
    HERO_DESKTOP_RATIO * desktopMetrics.rightCellWidth,
    HERO_ASPECT_WIDTH,
  );
  expectClose(desktopMetrics.artWidth, expectedDesktopWidth);
});

test("tab focus and sliding indicator track selection across keyboard navigation and resizes", async ({
  page,
}) => {
  await page.setViewportSize({ height: DESKTOP_HEIGHT, width: DESKTOP_WIDTH });
  await page.goto("/", { waitUntil: "networkidle" });
  const stagingTab = page.getByRole("tab", { name: "Clean up staging" });
  const testsTab = page.getByRole("tab", { name: "Trace a test failure" });
  const productionTab = page.getByRole("tab", {
    name: "Retire a production table",
  });
  const slider = page.getByRole("slider", {
    name: "Compare both timelines by step",
  });

  await expect(stagingTab).toHaveAttribute("aria-selected", "true");
  await expect(slider).toHaveValue("4");
  const initialIndicator = await waitForIndicatorAligned(page);

  await stagingTab.focus();
  const scrollBefore = await page.evaluate("window.scrollY");
  await page.keyboard.press("ArrowRight");
  await expect(testsTab).toBeFocused();
  await expect(testsTab).toHaveAttribute("aria-selected", "true");
  await expect(slider).toHaveValue("2");
  const testsIndicator = await waitForIndicatorAligned(page);
  expect(testsIndicator.matrixX).not.toBe(initialIndicator.matrixX);

  await page.keyboard.press("End");
  await expect(productionTab).toBeFocused();
  await expect(productionTab).toHaveAttribute("aria-selected", "true");
  await expect(slider).toHaveValue("2");
  await waitForIndicatorAligned(page);

  await page.keyboard.press("Home");
  await expect(stagingTab).toBeFocused();
  await expect(stagingTab).toHaveAttribute("aria-selected", "true");

  await page.keyboard.press("ArrowLeft");
  await expect(productionTab).toBeFocused();
  await expect(productionTab).toHaveAttribute("aria-selected", "true");
  expect(await page.evaluate("window.scrollY")).toBe(scrollBefore);

  await page.setViewportSize({ height: TABLET_HEIGHT, width: TABLET_WIDTH });
  await waitForIndicatorAligned(page);
  expect(await page.evaluate(NO_OVERFLOW_EXPR)).toBe(true);

  await page.setViewportSize({ height: PHONE_HEIGHT, width: PHONE_WIDTH });
  await waitForIndicatorAligned(page);
  expect(await page.evaluate(NO_OVERFLOW_EXPR)).toBe(true);
});

test("dial playback animates steps, cancels on interactions, and honors reduced motion", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/", { waitUntil: "networkidle" });
  const runButton = page.locator('button[data-action="run"]');
  const backButton = page.locator('button[data-action="back"]');
  const nextButton = page.locator('button[data-action="forward"]');
  const slider = page.getByRole("slider", {
    name: "Compare both timelines by step",
  });
  const logDetails = page.locator('[data-layout="timeline-log"] details');

  await runButton.click();
  await expect(slider).toHaveValue("1");
  await expect(backButton).toHaveAttribute("aria-disabled", "true");
  await expect(
    page.locator('#comparison [data-step="2"][aria-hidden="true"]'),
  ).toHaveCount(1);

  await expect(slider).toHaveValue("2");
  expect(
    stringArraySchema.parse(await page.evaluate(ACTIVE_ANIMATIONS_EXPR)),
  ).toContain("landing-appear");

  await runButton.click();
  await expect(runButton).toHaveText("Run");
  await nextButton.click();
  await expect(slider).toHaveValue("3");
  await backButton.click();
  await expect(slider).toHaveValue("2");
  await backButton.click();
  await expect(slider).toHaveValue("1");
  await expect(backButton).toHaveAttribute("aria-disabled", "true");
  await expect(backButton).toBeFocused();

  await runButton.click();
  await expect(runButton).toHaveText("Pause");
  await page.getByRole("tab", { name: "Trace a test failure" }).click();
  await expect(runButton).toHaveText("Run");
  await expect(slider).toHaveValue("2");

  await runButton.click();
  await expect(runButton).toHaveText("Pause");
  await logDetails.locator("summary").click();
  await expect(logDetails).toHaveJSProperty("open", true);
  await expect(runButton).toHaveText("Run");
  await expect(slider).toHaveValue("4");
  await expect(nextButton).toHaveAttribute("aria-disabled", "true");

  await runButton.click();
  await expect(slider).toHaveValue("1");
  await expect(slider).toHaveValue("2");
  await runButton.click();

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByRole("tab", { name: "Recover local edits" }).click();
  await expect(slider).toHaveValue("4");
  await backButton.click();
  await expect(slider).toHaveValue("3");
  await runButton.click();
  await expect(slider).toHaveValue("4");
  await expect(runButton).toHaveText("Run");
});
