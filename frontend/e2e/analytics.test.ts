import { gunzipSync } from "node:zlib";

import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";
import * as z from "zod";

// RFC 1952 gzip header bytes ID1 and ID2.
const GZIP_MAGIC_BYTES = Buffer.from("1f8b", "hex");

const relayEventSchema = z.object({
  event: z.string().trim(),
  properties: z
    .object({
      form: z.string().trim().optional(),
      question_id: z.string().trim().optional(),
      section: z.string().trim().optional(),
    })
    .optional(),
});

const relayPayloadSchema = z.union([
  z.object({ batch: z.array(relayEventSchema) }),
  z.array(relayEventSchema),
  relayEventSchema,
]);

test("the landing sends initial pageview, hero visibility, form start, and FAQ opens through the relay", async ({
  page,
}) => {
  const relayBodies = await stubPostHogRelay(page);

  await page.goto("/");

  await expect
    .poll(() => readTrackedRelayEvents(relayBodies))
    .toEqual([
      { event: "$pageview" },
      { event: "section_viewed", section: "hero" },
    ]);

  const waitlist = page.locator("#waitlist");
  await waitlist.getByLabel("Email (required)").focus();
  await waitlist
    .getByLabel("Which agent or framework do you use? (optional)")
    .focus();

  const faqItem = page.locator('[data-landing-faq="git_enough"]');
  const faqSummary = faqItem.locator("summary");
  await faqSummary.click();
  await expect(faqItem).toHaveJSProperty("open", true);
  await faqSummary.click();
  await expect(faqItem).toHaveJSProperty("open", false);
  await faqSummary.click();
  await expect(faqItem).toHaveJSProperty("open", true);

  await expect
    .poll(() => readTrackedRelayEvents(relayBodies))
    .toEqual([
      { event: "$pageview" },
      { event: "section_viewed", section: "hero" },
      { event: "form_started", form: "waitlist" },
      { event: "faq_opened", question_id: "git_enough" },
      { event: "faq_opened", question_id: "git_enough" },
    ]);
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

function readTrackedRelayEvents(relayBodies: readonly string[]) {
  const selected: Array<Record<string, string>> = [];
  for (const body of relayBodies) {
    for (const entry of parseRelayBatch(body)) {
      const projection = selectTrackedEvent(entry);
      if (projection != null) {
        selected.push(projection);
      }
    }
  }
  return selected;
}

function parseRelayBatch(body: string) {
  try {
    const raw = JSON.parse(body);
    const parsed = relayPayloadSchema.safeParse(raw);
    if (!parsed.success) {
      return [];
    }
    if (Array.isArray(parsed.data)) {
      return parsed.data;
    }
    return "batch" in parsed.data ? parsed.data.batch : [parsed.data];
  } catch {
    return [];
  }
}

function selectTrackedEvent(
  entry: z.output<typeof relayEventSchema>,
): Record<string, string> | null {
  const { event, properties } = entry;
  switch (event) {
    case "$pageview": {
      return { event };
    }
    case "section_viewed": {
      return properties?.section === "hero"
        ? { event, section: properties.section }
        : null;
    }
    case "form_started": {
      return properties?.form == null ? null : { event, form: properties.form };
    }
    case "faq_opened": {
      return properties?.question_id == null
        ? null
        : { event, question_id: properties.question_id };
    }
    default: {
      return null;
    }
  }
}
