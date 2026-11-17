const APP_SETTLE_TIME_MS = 2500;

declare const scheduler: { waitForTimeout(ms: number): Promise<void> };

export async function test(page: any) {
  await page.clock.install();
  await page.goto("/");
  await page.clock.runFor(APP_SETTLE_TIME_MS);
  await page.waitForFunction(() => Boolean("app signal"));
  await new Promise<void>((resolve) => queueMicrotask(resolve));
  await scheduler.waitForTimeout(500);
}
