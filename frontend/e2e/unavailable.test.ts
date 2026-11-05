import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import {
  EARLY_ACCESS_UNAVAILABLE_STATUS,
  PRIMARY_CTA_X_LABEL,
} from "#/domains/landing/landing-labels.mod";

const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const UNAVAILABLE_PRIMARY_CTA_LINK_COUNT = 3;
const EMPTY_COUNT = 0;
const NARROW_VIEWPORT_WIDTH = 320;
const NARROW_VIEWPORT_HEIGHT = 640;

test("the unavailable landing hides forms and keeps a contact CTA", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.getByText(EARLY_ACCESS_UNAVAILABLE_STATUS).first(),
  ).toBeVisible();
  await expect(page.getByRole("form", { name: "Help shape it" })).toHaveCount(
    EMPTY_COUNT,
  );
  await expect(
    page.getByRole("link", { name: PRIMARY_CTA_X_LABEL }),
  ).toHaveCount(UNAVAILABLE_PRIMARY_CTA_LINK_COUNT);
});

test("the unavailable landing has no detectable WCAG A or AA violations", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("region", { name: "Honest comparison" }),
  ).toHaveAttribute("tabindex", "0");
  await expect(
    page.getByRole("region", { name: "Coverage matrix" }),
  ).toHaveAttribute("tabindex", "0");
  const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  expect(results.violations).toEqual([]);
});

for (const forcedColors of ["none", "active"] as const) {
  for (const name of ["Honest comparison", "Coverage matrix"]) {
    test(`${name} supports keyboard scrolling with forced colors ${forcedColors}`, async ({
      page,
    }) => {
      await page.setViewportSize({
        height: NARROW_VIEWPORT_HEIGHT,
        width: NARROW_VIEWPORT_WIDTH,
      });
      await page.emulateMedia({ forcedColors, reducedMotion: "reduce" });
      await page.goto("/");
      const region = page.getByRole("region", { name });
      await expect(region).toHaveAttribute("tabindex", "0");
      await region.focus();
      await page.keyboard.press("Shift+Tab");
      await page.keyboard.press("Tab");
      await expect(region).toBeFocused();
      await expect(region).toHaveCSS("outline-style", "solid");
      await expect(region).toHaveCSS("outline-width", "2px");
      await page.keyboard.press("ArrowRight");
      await expect
        .poll(async () =>
          region.evaluate(
            (element: { scrollLeft: number }) => element.scrollLeft,
          ),
        )
        .toBeGreaterThan(EMPTY_COUNT);
    });
  }
}
