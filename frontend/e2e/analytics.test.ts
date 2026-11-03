import { expect, test } from "@playwright/test";

const VITALS_WAIT_MS = 10_000;
const EMPTY_COUNT = 0;

test("a debug token attempts $web_vitals without writing to PostHog Cloud", async ({
  page,
}) => {
  const relayBodies: string[] = [];
  // eslint-disable-next-line core-policy/e2e-network-mock -- This suite stubs /relay so a dummy token does not write to US Cloud.
  await page.route("**/relay/**", async (route) => {
    relayBodies.push(route.request().postData() ?? route.request().url());
    await route.fulfill({
      body: "{}",
      contentType: "application/json",
      status: 200,
    });
  });

  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Let your agent own the real work." }),
  ).toBeVisible();

  await expect
    .poll(
      () => {
        for (const body of relayBodies) {
          if (body.includes("$web_vitals")) {
            return true;
          }
        }
        return false;
      },
      { timeout: VITALS_WAIT_MS },
    )
    .toBe(true);
  expect(relayBodies.length).toBeGreaterThan(EMPTY_COUNT);
});
