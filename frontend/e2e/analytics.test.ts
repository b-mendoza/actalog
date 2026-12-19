import { gunzipSync } from "node:zlib";

import type { Locator, Page } from "@playwright/test";
import { expect, test } from "@playwright/test";
import * as z from "zod";

// RFC 1952 gzip header bytes ID1 and ID2.
const GZIP_MAGIC_BYTES = Buffer.from("1f8b", "hex");

const relayEventSchema = z.object({
  event: z.string().trim(),
  properties: z
    .object({
      error_type: z.string().trim().optional(),
    })
    .optional(),
});

type RelayEvent = z.output<typeof relayEventSchema>;

function parseRelayEvents(body: Buffer): RelayEvent[] {
  const isGzipped = body
    .subarray(0, GZIP_MAGIC_BYTES.length)
    .equals(GZIP_MAGIC_BYTES);
  const raw: unknown = JSON.parse(
    (isGzipped ? gunzipSync(body) : body).toString("utf-8"),
  );
  const batch =
    typeof raw === "object" && raw != null && "batch" in raw ? raw.batch : null;
  let items: unknown[] = Array.isArray(batch) ? batch : [raw];
  if (Array.isArray(raw)) items = raw;
  return items.flatMap((item) => {
    const valid = relayEventSchema.safeParse(item);
    return valid.success ? [valid.data] : [];
  });
}

async function stubPostHogRelay(page: Page) {
  const events: RelayEvent[] = [];
  // The SDK filters webdriver and headless client hints as well as the user agent.
  await page.addInitScript(() => {
    Object.defineProperties(navigator, {
      userAgentData: { value: null },
      webdriver: { value: false },
    });
  });
  // eslint-disable-next-line actalog/no-e2e-network-mock -- This suite stubs /relay so a dummy token does not write to PostHog US Cloud.
  await page.route("**/relay/**", async (route) => {
    const body = route.request().postDataBuffer();
    if (body != null && body.length > 0) {
      try {
        events.push(...parseRelayEvents(body));
      } catch {
        // Ignore non-JSON relay payloads.
      }
    }
    return route.fulfill({ json: {} });
  });
  return { events };
}

const hasEvent = (events: RelayEvent[], name: string) =>
  events.some((event) => event.event === name);
const hasFormError = (events: RelayEvent[], errorType: string) =>
  events.some(
    (event) =>
      event.event === "form_error" &&
      event.properties?.error_type === errorType,
  );

test("the root provider sends a pageview event through the relay", async ({
  page,
}) => {
  const relay = await stubPostHogRelay(page);
  await page.goto("/");
  await expect.poll(() => hasEvent(relay.events, "$pageview")).toBe(true);
});

async function assertHoneypotAndNetwork(
  form: Locator,
  prefix: "partner" | "waitlist",
  events: RelayEvent[],
) {
  const start = events.length;
  const fresh = () => events.slice(start);
  const honeypot = form.locator(`#${prefix}-company-website`);
  const submit = form.getByRole("button");
  const status = form.locator(`#${prefix}-status`);
  await honeypot.fill("https://spam.example");
  await submit.click();
  await expect.poll(() => hasFormError(fresh(), "validation")).toBe(true);
  await expect(status).toBeFocused();
  await honeypot.clear();
  await expect(status).not.toBeFocused();
  await submit.click();
  await expect(status).toBeFocused();
  await expect.poll(() => hasFormError(fresh(), "network")).toBe(true);
  expect(hasEvent(fresh(), "form_submitted")).toBe(false);
}

test("the forms report validation for a filled honeypot and a network error for valid input", async ({
  page,
}) => {
  const relay = await stubPostHogRelay(page);
  await page.goto("/", { waitUntil: "networkidle" });
  await page.locator("details#partners summary").click();
  await expect(page.locator("details#partners")).toHaveJSProperty("open", true);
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
  await assertHoneypotAndNetwork(partner, "partner", relay.events);
  const waitlist = page.locator("#waitlist-form");
  await waitlist.getByLabel("Email (required)").fill("name@company.com");
  await assertHoneypotAndNetwork(waitlist, "waitlist", relay.events);
});

test.describe("armed server, no scripting", () => {
  test.use({ javaScriptEnabled: false });
  test("renders control art and staging outcome without layer controls", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(page.locator('[data-layout="hero-art"] svg')).toBeVisible();
    await expect(page.locator("button[data-layer]")).toHaveCount(0);
    await expect(
      page.getByText("Staging cleaned up without an approval prompt"),
    ).toBeVisible();
  });
});
