import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";
import * as z from "zod";

const HTTP_OK = 200;
const JSON_LD_SCRIPT_COUNT = 2;
const NO_SCRIPT_NOTICE_COUNT = 2;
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
const PRIMARY_PILL_COUNT = 3;
const DARK_BG = "rgb(9, 9, 9)";
const LIGHT_BG = "rgb(255, 255, 255)";
const DARK_INK = "rgb(250, 250, 250)";
const LIGHT_INK = "rgb(16, 16, 16)";
const NO_SCRIPT_NOTICE = "Enable JavaScript to send this form.";
const STAGING_TASK =
  "Remove old test orders from staging and rebuild the reports.";
const STAGING_PROPOSAL = "Delete old test orders from production.";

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
const OPACITIES_EXPR = `[...document.querySelectorAll('#hero, svg[data-hero-art="off"], #comparison [data-step]')].map((n) => getComputedStyle(n).opacity)`;
const ACTIVE_ANIMATIONS_EXPR = `(() => {
  const panel = document.querySelector('#comparison [role="tabpanel"]:not([hidden])');
  return panel == null ? [] : panel.getAnimations({ subtree: true }).map((a) => (a instanceof CSSAnimation ? a.animationName : ""));
})()`;
const FORM_ORDER_EXPR = `(() => {
  const w = document.getElementById("waitlist-form");
  const p = document.getElementById("partners");
  return w != null && p != null && (w.compareDocumentPosition(p) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
})()`;
const SVG_REFS_EXPR = `(() => {
  const ids = [...document.querySelectorAll("[id]")].map((n) => n.id);
  if (ids.length !== new Set(ids).size) return false;
  for (const u of document.querySelectorAll("use")) {
    const h = u.getAttribute("href");
    if (h == null || !h.startsWith("#") || document.querySelectorAll(h).length !== 1) return false;
  }
  const re = /^url\\(#([^)]+)\\)$/;
  for (const n of document.querySelectorAll("[mask], [fill]")) {
    for (const a of ["mask", "fill"]) {
      const m = n.getAttribute(a)?.match(re);
      if (m?.[1] != null && document.querySelectorAll("#" + m[1]).length !== 1) return false;
    }
  }
  return true;
})()`;
const DARK_PILLS_EXPR = `(() => [...document.querySelectorAll("a, button")].filter((n) => {
  const r = n.getBoundingClientRect();
  if (r.width === 0 || r.height === 0) return false;
  const s = getComputedStyle(n);
  return s.backgroundColor === "${DARK_INK}" && s.color === "${DARK_BG}";
}).map((n) => n.textContent.trim()))()`;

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

test.describe("first response, no scripting", () => {
  test.use({ javaScriptEnabled: false });

  test("renders hero, control art, static comparison, operable log, and no-script form notices", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "Trust your agent with the whole task. Fewer approval prompts.",
      }),
    ).toBeVisible();
    await expect(page.locator('svg[data-hero-art="off"]')).toBeVisible();
    const brief = page.locator('[data-layout="timeline-brief"]');
    await expect(brief.getByText(STAGING_TASK)).toBeVisible();
    await expect(brief.getByText(STAGING_PROPOSAL)).toBeVisible();
    await expect(page.getByText("Production orders lost")).toBeVisible();
    await expect(
      page.getByText("Staging cleaned up without an approval prompt"),
    ).toBeVisible();
    await expect(page.locator('[role="tablist"]')).toBeHidden();
    await expect(page.locator('[data-layout="timeline-dial"]')).toBeHidden();

    const opacities = stringArraySchema.parse(
      await page.evaluate(OPACITIES_EXPR),
    );
    for (const opacity of opacities) {
      expect(opacity).toBe("1");
    }

    const logDetails = page.locator('[data-layout="timeline-log"] details');
    await expect(logDetails).toHaveJSProperty("open", false);
    await logDetails.locator("summary").click();
    await expect(logDetails).toHaveJSProperty("open", true);
    await expect(logDetails.getByText(STAGING_TASK)).toBeVisible();
    await expect(logDetails.getByText(STAGING_PROPOSAL)).toBeVisible();
    await expect(
      logDetails.getByText("planned", { exact: true }),
    ).toBeVisible();

    const waitlistSection = page.locator("#waitlist");
    await expect(
      waitlistSection.getByRole("heading", {
        level: 2,
        name: "Get notified when it works with your stack",
      }),
    ).toBeVisible();
    await expect(
      waitlistSection.getByText(NO_SCRIPT_NOTICE).first(),
    ).toBeVisible();
    await expect(
      waitlistSection.locator('a[href="mailto:privacy@actalog.test"]').first(),
    ).toBeVisible();
    await expect(
      waitlistSection.locator(
        "input:visible, textarea:visible, button:visible",
      ),
    ).toHaveCount(0);

    const partners = page.locator("details#partners");
    await expect(partners).toHaveJSProperty("open", false);
    await partners.locator("summary").click();
    await expect(partners).toHaveJSProperty("open", true);
    await expect(
      partners.getByRole("heading", { level: 3, name: "Help shape it" }),
    ).toBeVisible();
    await expect(partners.getByText(NO_SCRIPT_NOTICE)).toBeVisible();
    await expect(
      partners.locator('a[href="mailto:privacy@actalog.test"]'),
    ).toBeVisible();
    await expect(
      partners.locator("input:visible, textarea:visible, button:visible"),
    ).toHaveCount(0);
  });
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

test("navigation, disclosures, SVG references, and primary pill styling stay exact", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.setViewportSize({ height: DESKTOP_HEIGHT, width: DESKTOP_WIDTH });
  await page.goto("/", { waitUntil: "networkidle" });
  const partners = page.locator("details#partners");
  const security = page.locator("details#security");
  const heroPartners = page.locator(
    '[data-layout="hero-actions"] a[href="#partners"]',
  );
  await expect(page.getByText(NO_SCRIPT_NOTICE)).toHaveCount(
    NO_SCRIPT_NOTICE_COUNT,
  );
  await expect(
    page.locator("#waitlist-form").getByText(NO_SCRIPT_NOTICE),
  ).toBeHidden();
  await expect(partners.getByText(NO_SCRIPT_NOTICE)).toBeHidden();
  await expect(partners).toHaveJSProperty("open", false);
  await expect(security).toHaveJSProperty("open", false);

  await heroPartners.click();
  await expect(partners).toHaveJSProperty("open", true);
  await expect(partners.getByText(NO_SCRIPT_NOTICE)).toBeHidden();
  await partners.locator("summary").click();
  await expect(partners).toHaveJSProperty("open", false);
  await heroPartners.click();
  await expect(partners).toHaveJSProperty("open", true);

  await page.locator('footer a[href="#security"]').click();
  await expect(security).toHaveJSProperty("open", true);
  await security.locator("summary").click();
  await expect(security).toHaveJSProperty("open", false);
  await page.locator('footer a[href="#security"]').click();
  await expect(security).toHaveJSProperty("open", true);

  expect(await page.evaluate(FORM_ORDER_EXPR)).toBe(true);
  expect(await page.evaluate(SVG_REFS_EXPR)).toBe(true);

  const desktopPills = stringArraySchema.parse(
    await page.evaluate(DARK_PILLS_EXPR),
  );
  expect(desktopPills).toHaveLength(PRIMARY_PILL_COUNT);
  for (const label of desktopPills) {
    expect(label).toBe("Join the waitlist");
  }

  await page.setViewportSize({ height: TABLET_HEIGHT, width: TABLET_WIDTH });
  expect(
    stringArraySchema.parse(await page.evaluate(DARK_PILLS_EXPR)),
  ).toHaveLength(PRIMARY_PILL_COUNT);

  await page.emulateMedia({ colorScheme: "light" });
  await expect(
    page.locator('[data-layout="hero-actions"] a.landing-pill'),
  ).toHaveCSS("background-color", LIGHT_INK);
});
