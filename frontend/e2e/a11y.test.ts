import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const NARROW_VIEWPORT_WIDTH = 320;
const PHONE_VIEWPORT_WIDTH = 390;
const NARROW_VIEWPORT_HEIGHT = 640;
const EMPTY_COUNT = 0;
const HTTP_NOT_FOUND = 404;
const HERO_HEADING_PATTERN = /Undo for your AI agents\./v;
const FRAMEWORK_FIELD_NAME = "Which agent or framework do you use? (required)";

for (const [name, media, viewport] of [
  [
    "the landing has no detectable WCAG A or AA violations in light",
    { colorScheme: "light", reducedMotion: "reduce" },
    null,
  ],
  [
    "the landing has no detectable WCAG A or AA violations in dark",
    { colorScheme: "dark", reducedMotion: "reduce" },
    null,
  ],
  [
    "the landing at 320px has no detectable WCAG A or AA violations",
    {},
    { height: NARROW_VIEWPORT_HEIGHT, width: NARROW_VIEWPORT_WIDTH },
  ],
  [
    "the landing at 320px dark has no detectable WCAG A or AA violations",
    { colorScheme: "dark", reducedMotion: "reduce" },
    { height: NARROW_VIEWPORT_HEIGHT, width: NARROW_VIEWPORT_WIDTH },
  ],
  [
    "forced colors has no detectable WCAG A or AA violations",
    { colorScheme: "light", forcedColors: "active", reducedMotion: "reduce" },
    null,
  ],
] as const) {
  test(name, async ({ page }) => {
    await page.emulateMedia(media);
    if (viewport != null) {
      await page.setViewportSize(viewport);
    }
    await page.goto("/");
    await expectNoAxeViolations(page);
  });
}

test("the waitlist error state has no detectable WCAG A or AA violations", async ({
  page,
}) => {
  await page.goto("/", { waitUntil: "networkidle" });
  const waitlist = page.locator("#waitlist");
  await waitlist.getByLabel("Email (required)").click();
  await waitlist
    .getByRole("button", { name: "Tell me when it is ready" })
    .click();
  await expect(waitlist.getByLabel("Email (required)")).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expect(waitlist.getByLabel("Email (required)")).toBeFocused();
  await expectNoAxeViolations(page, "#waitlist");
});

test("the design-partner error state has no detectable WCAG A or AA violations", async ({
  page,
}) => {
  await page.goto("/", { waitUntil: "networkidle" });
  const partner = page.locator("#design-partner");
  await partner
    .getByRole("button", { name: "Talk about your last incident" })
    .click();
  await expect(partner.getByLabel("Email (required)")).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expect(partner.getByText("Enter an email address.")).toBeVisible();
  await expect(
    partner.getByText("Say which agent or framework you use."),
  ).toBeVisible();
  await expect(
    partner.getByText("Describe the last agent mistake that cost you time."),
  ).toBeVisible();
  await expect(partner.getByLabel("Email (required)")).toBeFocused();
  await expectNoAxeViolations(page, "#design-partner");
});

test("an open FAQ item has no detectable WCAG A or AA violations", async ({
  page,
}) => {
  await page.goto("/");
  const faqItem = page.locator("[data-landing-faq='framework_checkpoints']");
  await faqItem.locator("summary").click();
  await expect(faqItem).toHaveJSProperty("open", true);
  await expectNoAxeViolations(page, "#faq");
});

test("the Log panel has no detectable WCAG A or AA violations", async ({
  page,
}) => {
  await page.goto("/", { waitUntil: "networkidle" });
  const recordTab = page.getByRole("button", { name: "Log" });
  await recordTab.click();
  await expect(recordTab).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("run_7f3a")).toBeVisible();
  await expectNoAxeViolations(page, "figure");
});

test("the 404 page has no detectable WCAG A or AA violations", async ({
  page,
}) => {
  const response = await page.goto("/missing-page");
  expect(response?.status()).toBe(HTTP_NOT_FOUND);
  await expect(
    page.getByRole("heading", { level: 1, name: "Page not found" }),
  ).toBeVisible();
  await expectNoAxeViolations(page);
});

test("dark theme interactive states have no detectable WCAG A or AA violations", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto("/", { waitUntil: "networkidle" });
  const darkTheme = page.getByRole("radio", { name: "Dark" });
  await expect(darkTheme).not.toBeChecked();
  await darkTheme.check();
  await expect(darkTheme).toBeChecked();
  await expect(page.locator("main")).toHaveCSS(
    "background-color",
    "rgb(11, 11, 12)",
  );
  const recordTab = page.getByRole("button", { name: "Log" });
  await recordTab.click();
  await expect(recordTab).toHaveAttribute("aria-pressed", "true");
  await expectNoAxeViolations(page);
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

test("the honeypot fields stay out of the accessibility tree", async ({
  page,
}) => {
  await page.goto("/", { waitUntil: "networkidle" });
  await expect(
    page.getByRole("textbox", { name: "Leave this field empty" }),
  ).toHaveCount(EMPTY_COUNT);
});

test("the dark waitlist error state has no detectable WCAG A or AA violations", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.goto("/", { waitUntil: "networkidle" });
  const waitlist = page.locator("#waitlist");
  await waitlist
    .getByRole("button", { name: "Tell me when it is ready" })
    .click();
  await expect(waitlist.getByLabel("Email (required)")).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expectNoAxeViolations(page, "#waitlist");
});

test("a failed design-partner save moves focus to the failure status", async ({
  page,
}) => {
  await page.goto("/", { waitUntil: "networkidle" });
  const partner = page.locator("#design-partner");
  await partner.getByLabel("Email (required)").fill("name@company.com");
  await partner.getByLabel(FRAMEWORK_FIELD_NAME).fill("Claude Code");
  await partner
    .getByLabel(
      "What was the last agent mistake that cost you time? (required)",
    )
    .fill("The agent dropped a staging table.");
  await partner
    .getByRole("button", { name: "Talk about your last incident" })
    .click();
  const status = page.locator("#partner-status");
  await expect(status).toHaveText(
    "We could not save that. Try again, or reach us on X or LinkedIn.",
  );
  await expect(status).toBeFocused();
});

for (const width of [NARROW_VIEWPORT_WIDTH, PHONE_VIEWPORT_WIDTH]) {
  test(`the landing does not overflow horizontally at ${String(width)}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ height: NARROW_VIEWPORT_HEIGHT, width });
    await page.goto("/");
    expect(
      await page.evaluate(
        "document.documentElement.scrollWidth <= window.innerWidth",
      ),
    ).toBe(true);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      HERO_HEADING_PATTERN,
    );
  });
}

async function expectNoAxeViolations(
  page: Page,
  include?: string,
): Promise<void> {
  const builder = new AxeBuilder({ page }).withTags(AXE_TAGS);
  const scoped = include == null ? builder : builder.include(include);
  const results = await scoped.analyze();
  expect(results.violations).toEqual([]);
}
