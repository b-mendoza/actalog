export async function test(page: any) {
  await page.waitForTimeout(500);
  await page.waitForFunction(() => performance.now() > 2500);
  await page.waitForFunction(() => Date.now() > 2500);
  await new Promise<void>((resolve) => setTimeout(resolve, 500));
}
