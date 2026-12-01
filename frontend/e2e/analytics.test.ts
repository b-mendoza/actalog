import { gunzipSync } from "node:zlib";

import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

// RFC 1952 gzip header bytes ID1 and ID2.
const GZIP_ID1 = 31;
const GZIP_ID2 = 139;
const GZIP_MAGIC_BYTES = Buffer.from([GZIP_ID1, GZIP_ID2]);
const GZIP_MAGIC_OFFSET = 0;

test("the root provider sends a pageview event through the relay", async ({
  page,
}) => {
  const relayBodies = await stubPostHogRelay(page);

  await page.goto("/");

  await expect
    .poll(() => relayBodies.join("\n"))
    .toContain('"event":"$pageview"');
});

test("the form reports validation for a filled honeypot and a network error for valid input", async ({
  page,
}) => {
  const relayBodies = await stubPostHogRelay(page);

  await page.goto("/", { waitUntil: "networkidle" });
  const partner = page.locator("#design-partner");
  await partner.getByLabel("Email (required)").fill("name@company.com");
  await partner
    .getByLabel("Which agent or framework do you use? (required)")
    .fill("Claude Code");
  await partner
    .getByLabel(
      "What was the last agent mistake that cost you time? (required)",
    )
    .fill("The agent dropped a staging table.");
  const honeypot = partner.locator("#partner-company-website");
  const submit = partner.getByRole("button");
  const status = partner.locator("#partner-status");
  await honeypot.fill("https://spam.example");
  await submit.click();

  await expect
    .poll(() => relayBodies.join("\n"))
    .toContain('"error_type":"validation"');
  await expect(status).toBeFocused();

  await honeypot.clear();
  await expect(status).not.toBeFocused();
  await submit.click();

  await expect(status).toBeFocused();
  await expect
    .poll(() => relayBodies.join("\n"))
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
