import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";

import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

const RELAY_WAIT_MS = 10_000;
// RFC 1952 gzip header bytes ID1 and ID2.
const GZIP_ID1 = 31;
const GZIP_ID2 = 139;
const GZIP_MAGIC_BYTES = Buffer.from([GZIP_ID1, GZIP_ID2]);
const GZIP_MAGIC_OFFSET = 0;
const FRAMEWORK_FIELD_NAME = "Which agent or framework do you use? (required)";

test("the root provider sends pageview and web vitals events through the relay", async ({
  page,
}) => {
  const relayBodies = await stubPostHogRelay(page);

  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Check agent actions before they run." }),
  ).toBeVisible();

  await expect
    .poll(() => relayBodies.join("\n"), {
      timeout: RELAY_WAIT_MS,
    })
    .toContain('"event":"$web_vitals"');
  await expect
    .poll(
      () => relayBodies.some((body) => body.includes('"event":"$pageview"')),
      {
        timeout: RELAY_WAIT_MS,
      },
    )
    .toBe(true);
});

test("the server rejects a filled honeypot as a validation error", async ({
  page,
}) => {
  const relayBodies = await stubPostHogRelay(page);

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
    .locator('input[name="companyWebsite"]')
    .fill("https://spam.example");
  await partner
    .getByRole("button", { name: "Talk about your last incident" })
    .click();

  await expect(page.locator("#partner-status")).toHaveText(
    "We could not save that. Try again, or reach us on X or LinkedIn.",
  );
  await expect
    .poll(() => relayBodies.join("\n"), { timeout: RELAY_WAIT_MS })
    .toContain('"error_type":"validation"');
});

test("the server sends valid input to the list sink and reports its failure", async ({
  page,
}) => {
  const relayBodies = await stubPostHogRelay(page);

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

  await expect(page.locator("#partner-status")).toHaveText(
    "We could not save that. Try again, or reach us on X or LinkedIn.",
  );
  await expect(page.locator("#partner-status")).toBeFocused();
  await expect
    .poll(() => relayBodies.join("\n"), { timeout: RELAY_WAIT_MS })
    .toContain('"error_type":"network"');
});

async function stubPostHogRelay(page: Page): Promise<string[]> {
  const relayBodies: string[] = [];
  // The SDK filters webdriver and headless client hints as well as the user agent.
  await page.addInitScript(() => {
    Object.defineProperties(navigator, {
      webdriver: { value: false },
      userAgentData: { value: null },
    });
  });
  // eslint-disable-next-line actalog/no-e2e-network-mock -- This suite stubs /relay so a dummy token does not write to PostHog US Cloud.
  await page.route("**/relay/**", async (route) => {
    const url = new URL(route.request().url());
    if (
      url.pathname.startsWith("/relay/static/") &&
      url.pathname.endsWith("/web-vitals-with-attribution.js")
    ) {
      // Serve the installed SDK's observer code instead of fetching PostHog assets.
      await route.fulfill({
        contentType: "text/javascript",
        path: fileURLToPath(
          import.meta.resolve("posthog-js/dist/web-vitals-with-attribution.js"),
        ),
        status: 200,
      });
      return;
    }
    const body = route.request().postDataBuffer();
    if (body == null) {
      relayBodies.push(route.request().url());
    } else if (
      body
        .subarray(GZIP_MAGIC_OFFSET, GZIP_MAGIC_BYTES.length)
        .equals(GZIP_MAGIC_BYTES)
    ) {
      // The SDK gzips request bodies by default. Decode them so the checks see every payload.
      relayBodies.push(gunzipSync(body).toString("utf-8"));
    } else {
      relayBodies.push(body.toString("utf-8"));
    }
    await route.fulfill({
      body: "{}",
      contentType: "application/json",
      status: 200,
    });
  });
  return relayBodies;
}
