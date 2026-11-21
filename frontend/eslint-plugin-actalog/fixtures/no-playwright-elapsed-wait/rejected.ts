import type { Page } from "@playwright/test";

export async function test(page: any) {
  // eslint-disable-next-line actalog/no-playwright-elapsed-wait -- elapsed
  await page.waitForTimeout(500);
  // eslint-disable-next-line actalog/no-playwright-elapsed-wait -- elapsed
  await page.waitForFunction(() => performance.now() > 2500);
  // eslint-disable-next-line actalog/no-playwright-elapsed-wait -- elapsed
  await page.waitForFunction(() => Date.now() > 2500);
  // eslint-disable-next-line actalog/no-playwright-elapsed-wait -- elapsed
  await new Promise<void>((resolve) => setTimeout(resolve, 500));
}

export async function testTypedReceivers(
  page: Page,
  maybePage: Page | undefined,
  pageOrScheduler: Page | { waitForTimeout(ms: number): Promise<void> },
) {
  // eslint-disable-next-line actalog/no-playwright-elapsed-wait -- elapsed
  await page.mainFrame().waitForTimeout(500);
  // eslint-disable-next-line actalog/no-playwright-elapsed-wait -- elapsed
  await maybePage?.waitForTimeout(500);
  // eslint-disable-next-line actalog/no-playwright-elapsed-wait -- elapsed
  await pageOrScheduler.waitForTimeout(500);
}
