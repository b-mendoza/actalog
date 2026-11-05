import { gunzipSync } from "node:zlib";

import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

import {
  EARLY_ACCESS_SAVE_FAILED_STATUS,
  EMAIL_FIELD_LABEL,
  HONEYPOT_FIELD_NAME,
  LAST_INCIDENT_FIELD_LABEL,
  PRIMARY_CTA_LABEL,
} from "#/domains/landing/landing-labels.mod";

const RELAY_WAIT_MS = 10_000;
// RFC 1952 gzip header bytes ID1 and ID2.
const GZIP_ID1 = 31;
const GZIP_ID2 = 139;
const GZIP_MAGIC_BYTES = Buffer.from([GZIP_ID1, GZIP_ID2]);
const GZIP_MAGIC_OFFSET = 0;
const PAGE_QUERY_MARKER = "e2e-check";
const FRAMEWORK_FIELD_NAME = "Which agent or framework do you use? (required)";

test("a debug token sends $web_vitals through the relay without the page query", async ({
  page,
}) => {
  const relayBodies = await stubPostHogRelay(page);

  await page.goto(`/?ref=${PAGE_QUERY_MARKER}`);
  await expect(
    page.getByRole("heading", { name: "Undo for your AI agents." }),
  ).toBeVisible();

  await expect
    .poll(() => relayBodies.some((body) => body.includes("$web_vitals")), {
      timeout: RELAY_WAIT_MS,
    })
    .toBe(true);
  expect(
    relayBodies.filter((body) => body.includes(PAGE_QUERY_MARKER)),
  ).toEqual([]);
});

test("the server rejects a filled honeypot as a validation error", async ({
  page,
}) => {
  const relayBodies = await stubPostHogRelay(page);

  await page.goto("/", { waitUntil: "networkidle" });
  const partner = page.locator("#design-partner");
  await partner.getByLabel(EMAIL_FIELD_LABEL).fill("name@company.com");
  await partner.getByLabel(FRAMEWORK_FIELD_NAME).fill("Claude Code");
  await partner
    .getByLabel(LAST_INCIDENT_FIELD_LABEL)
    .fill("The agent dropped a staging table.");
  await partner
    .locator(`input[name="${HONEYPOT_FIELD_NAME}"]`)
    .fill("https://spam.example");
  await partner.getByRole("button", { name: PRIMARY_CTA_LABEL }).click();

  await expect(page.locator("#partner-status")).toHaveText(
    EARLY_ACCESS_SAVE_FAILED_STATUS,
  );
  await expect
    .poll(
      () =>
        relayBodies.some((body) => body.includes('"error_type":"validation"')),
      { timeout: RELAY_WAIT_MS },
    )
    .toBe(true);
});

test("the server sends valid input to the list sink and reports its failure", async ({
  page,
}) => {
  const relayBodies = await stubPostHogRelay(page);

  await page.goto("/", { waitUntil: "networkidle" });
  const partner = page.locator("#design-partner");
  await partner.getByLabel(EMAIL_FIELD_LABEL).fill("name@company.com");
  await partner.getByLabel(FRAMEWORK_FIELD_NAME).fill("Claude Code");
  await partner
    .getByLabel(LAST_INCIDENT_FIELD_LABEL)
    .fill("The agent dropped a staging table.");
  await partner.getByRole("button", { name: PRIMARY_CTA_LABEL }).click();

  await expect(page.locator("#partner-status")).toHaveText(
    EARLY_ACCESS_SAVE_FAILED_STATUS,
  );
  await expect
    .poll(
      () => relayBodies.some((body) => body.includes('"error_type":"network"')),
      { timeout: RELAY_WAIT_MS },
    )
    .toBe(true);
});

async function stubPostHogRelay(page: Page): Promise<string[]> {
  const relayBodies: string[] = [];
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
