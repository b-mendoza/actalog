import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

import {
  EARLY_ACCESS_UNAVAILABLE_STATUS,
  PRIMARY_CTA_X_LABEL,
} from "#/domains/landing/landing-labels.mod";

const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const AXE_VIOLATION_JSON_INDENT = 2;
const UNAVAILABLE_PRIMARY_CTA_LINK_COUNT = 3;
const LANDING_TABLE_REGION_COUNT = 2;
const EMPTY_COUNT = 0;

test("the unavailable landing hides forms and keeps a contact CTA", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.getByText(EARLY_ACCESS_UNAVAILABLE_STATUS).first(),
  ).toBeVisible();
  await expect(
    page.getByRole("form", { name: "Help us build this" }),
  ).toHaveCount(EMPTY_COUNT);
  await expect(
    page.getByRole("link", { name: PRIMARY_CTA_X_LABEL }),
  ).toHaveCount(UNAVAILABLE_PRIMARY_CTA_LINK_COUNT);
});

test("the unavailable landing has no detectable WCAG A or AA violations", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator("[data-landing-scroll-ready='true']")).toHaveCount(
    LANDING_TABLE_REGION_COUNT,
  );
  await expectNoAxeViolations(page);
});

async function expectNoAxeViolations(page: Page): Promise<void> {
  const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  expect(results.violations, formatAxeViolations(results.violations)).toEqual(
    [],
  );
}

function formatAxeViolations(violations: unknown): string {
  return JSON.stringify(violations, null, AXE_VIOLATION_JSON_INDENT);
}
