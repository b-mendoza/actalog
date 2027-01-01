import { gunzipSync } from "node:zlib";

import type { Page, Response } from "@playwright/test";
import { expect, test } from "@playwright/test";

// RFC 1952 gzip header bytes ID1 and ID2.
const GZIP_MAGIC_BYTES = Buffer.from("1f8b", "hex");
const REQUEST_ID_HEADER = "x-request-id";
const REQUEST_ID_PATTERN = /^[0-9a-f]{32}$/v;
const REFERENCE_PREFIX_LENGTH = 16;
const POSTHOG_SESSION_HEADER = "x-posthog-session-id";
const POSTHOG_DISTINCT_HEADER = "x-posthog-distinct-id";
const UUIDV7_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/v;
const SERVER_FN_PATH = "/_serverFn/";
const BASE_FAILURE_MESSAGE =
  "We could not save that. Try again, or reach us on X or LinkedIn.";
const AUTOMATIC_SDK_PROPERTY_KEYS = new Set(["distinct_id", "token"]);
const FORM_EVENT_ALLOWED_KEYS: Readonly<Record<string, readonly string[]>> = {
  form_error: ["error_type", "form"],
  form_started: ["form"],
  form_submitted: ["form", "framework"],
};
const PARTNER_RAW_INPUTS = [
  "name@company.com",
  "Claude Code",
  "The agent dropped a staging table.",
  "https://spam.example",
] as const;
const EXPECTED_FORM_ERROR_COUNT = 2;

function compareCodeUnits(left: string, right: string): number {
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}

function isServerFunctionPost(response: Response): boolean {
  return (
    response.url().includes(SERVER_FN_PATH) &&
    response.request().method() === "POST"
  );
}

function assertSignupResponseContract(response: Response): string {
  const requestId = response.headers()[REQUEST_ID_HEADER] ?? "";
  expect(requestId).toMatch(REQUEST_ID_PATTERN);

  const requestHeaders = response.request().headers();
  expect(requestHeaders[POSTHOG_SESSION_HEADER]).toMatch(UUIDV7_PATTERN);
  expect(requestHeaders[POSTHOG_DISTINCT_HEADER]).toBeUndefined();

  return requestId.slice(0, REFERENCE_PREFIX_LENGTH);
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value != null && !Array.isArray(value);
}

function extractRelayEvents(relayBodies: readonly string[]): unknown[] {
  const events: unknown[] = [];
  for (const body of relayBodies) {
    const parsed = JSON.parse(body);
    if (isPlainRecord(parsed) && Array.isArray(parsed["batch"])) {
      events.push(...parsed["batch"]);
    }
  }
  return events;
}

function assertSingleFormEventProperties(
  properties: unknown,
  allowedKeys: readonly string[],
  forbiddenValues: readonly string[],
): void {
  expect(isPlainRecord(properties)).toBe(true);
  if (!isPlainRecord(properties)) return;

  const explicitEntries = Object.entries(properties).filter(
    ([key]) => !key.startsWith("$") && !AUTOMATIC_SDK_PROPERTY_KEYS.has(key),
  );
  const explicitKeys = explicitEntries
    .map(([key]) => key)
    .toSorted(compareCodeUnits);
  expect(explicitKeys).toEqual(allowedKeys);

  const serializedValues = JSON.stringify(Object.fromEntries(explicitEntries));
  for (const forbidden of forbiddenValues) {
    expect(serializedValues).not.toContain(forbidden);
  }
}

function assertExplicitFormEventProperties(
  relayBodies: readonly string[],
  forbiddenValues: readonly string[],
): void {
  const formEvents = extractRelayEvents(relayBodies).filter(
    (entry): entry is Record<string, unknown> =>
      isPlainRecord(entry) &&
      typeof entry["event"] === "string" &&
      FORM_EVENT_ALLOWED_KEYS[entry["event"]] != null,
  );
  let formErrorCount = 0;

  for (const { event: eventName, properties } of formEvents) {
    if (typeof eventName !== "string") continue;
    const allowedKeys = FORM_EVENT_ALLOWED_KEYS[eventName];
    if (allowedKeys == null) continue;
    if (eventName === "form_error") {
      formErrorCount += 1;
    }
    assertSingleFormEventProperties(properties, allowedKeys, forbiddenValues);
  }

  expect(formErrorCount).toBeGreaterThanOrEqual(EXPECTED_FORM_ERROR_COUNT);
}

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
  await expect
    .poll(() => relayBodies.join("\n"))
    .toContain('"event":"$pageview"');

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

  const validationResponsePromise = page.waitForResponse(isServerFunctionPost);
  await submit.click();
  const validationReference = assertSignupResponseContract(
    await validationResponsePromise,
  );

  await expect
    .poll(() => relayBodies.join("\n"))
    .toContain('"error_type":"validation"');
  await expect(status).toBeFocused();
  await expect(status).toHaveText(
    `${BASE_FAILURE_MESSAGE} Reference: ${validationReference}.`,
  );

  await honeypot.clear();
  await expect(status).not.toBeFocused();

  const networkResponsePromise = page.waitForResponse(isServerFunctionPost);
  await submit.click();
  const networkReference = assertSignupResponseContract(
    await networkResponsePromise,
  );

  expect(networkReference).not.toBe(validationReference);
  await expect(status).toBeFocused();
  await expect(status).toHaveText(
    `${BASE_FAILURE_MESSAGE} Reference: ${networkReference}.`,
  );
  await expect
    .poll(() => relayBodies.join("\n"))
    .toContain('"error_type":"network"');

  assertExplicitFormEventProperties(relayBodies, [
    validationReference,
    networkReference,
    ...PARTNER_RAW_INPUTS,
  ]);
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
    if (body != null) {
      const decoded = body
        .subarray(0, GZIP_MAGIC_BYTES.length)
        .equals(GZIP_MAGIC_BYTES)
        ? gunzipSync(body)
        : body;
      relayBodies.push(decoded.toString("utf-8"));
    }
    await route.fulfill({ json: {} });
  });
  return relayBodies;
}
