import type { Page } from "@playwright/test";

interface AppPage extends Page {
  signIn(): Promise<void>;
}

export async function test(page: any) {
  await page.waitForTimeout(500);
  await page.waitForFunction(() => performance.now() > 2500);
  await page.waitForFunction(() => Date.now() > 2500);
  await new Promise<void>((resolve) => setTimeout(resolve, 500));
}

export async function testTypedReceivers(
  page: Page,
  maybePage: Page | undefined,
  pageOrScheduler: Page | { waitForTimeout(ms: number): Promise<void> },
  appPage: AppPage,
) {
  await page.waitForTimeout(500);
  await page.mainFrame().waitForTimeout(500);
  await maybePage?.waitForTimeout(500);
  await pageOrScheduler.waitForTimeout(500);
  await appPage.waitForTimeout(500);
  const timeoutKey = "waitForTimeout";
  await page[timeoutKey](500);
  const fnKey = "waitForFunction";
  await page[fnKey](() => Date.now() > 2500);
}
