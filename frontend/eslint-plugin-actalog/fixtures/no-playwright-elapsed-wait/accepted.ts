declare const scheduler: { waitForTimeout(ms: number): Promise<void> };

export async function test(page: any) {
  await page.clock.runFor(2500);
  Date.now();
  await page.waitForFunction(() => Boolean("app signal"));
  await new Promise<void>((resolve) => queueMicrotask(resolve));
  await scheduler.waitForTimeout(500);
}
