export async function test(page: any) {
  await page.clock.install();
  await page.goto("/");
  await page.clock.runFor(2500);
  await page.waitForFunction(() => Boolean("app signal"));
  await new Promise<void>((resolve) => queueMicrotask(resolve));
}
