import { gunzipSync } from "node:zlib";

import AxeBuilder from "@axe-core/playwright";
import type { Locator, Page, Route } from "@playwright/test";
import { expect, test } from "@playwright/test";
import * as z from "zod";

// RFC 1952 gzip header bytes ID1 and ID2.
const GZIP_MAGIC_BYTES = Buffer.from("1f8b", "hex");
const HERO_FLAG = "landing-hero-graphic-v1";
const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const HTTP_BAD_REQUEST = 400;
const HTTP_SERVICE_UNAVAILABLE = 503;
const PX_TOLERANCE = 2;
const STEP_TWO = 2;
const STEP_THREE = 3;
const FORM_START_COUNT = 2;
const DESKTOP_SIZE = { height: 900, width: 1440 } as const;
const VIEWPORTS = [
  DESKTOP_SIZE,
  { height: 1024, width: 768 },
  { height: 844, width: 390 },
  { height: 640, width: 320 },
] as const;
const ARMS = ["control", "layers"] as const;
const SCHEMES = ["light", "dark"] as const;
const ORDERED_EVENTS = new Set(
  "cta_clicked,faq_opened,hero_graphic_exposed,outbound_link_clicked,planned_log_opened,scenario_tab_changed,terminal_tab_changed,timeline_control_used".split(
    ",",
  ),
);

const heroFlagPropertySchema = z.union([z.string().trim(), z.boolean()]);
const relayEventSchema = z.object({
  event: z.string().trim(),
  properties: z
    .object({
      "$feature/landing-hero-graphic-v1": heroFlagPropertySchema.optional(),
      $feature_flag: z.string().trim().optional(),
      action: z.string().trim().optional(),
      cta: z.string().trim().optional(),
      error_type: z.string().trim().optional(),
      location: z.string().trim().optional(),
      scenario: z.string().trim().optional(),
      step: z.number().optional(),
    })
    .optional(),
});
const geometrySchema = z.object({
  demoTop: z.number(),
  heroHeight: z.number(),
});
const fullAuditSchema = z.object({
  demoTop: z.number(),
  hasClipped: z.boolean(),
  hasOverflow: z.boolean(),
  heroHeight: z.number(),
  trackDelta: z.number(),
  tracksSideBySide: z.boolean(),
});

const PRE_EXPR =
  '({ demoTop: document.getElementById("comparison")?.getBoundingClientRect().top ?? 0, heroHeight: document.getElementById("hero")?.getBoundingClientRect().height ?? 0 })';
const AUDIT_EXPR =
  '(() => { const w = window.innerWidth; const t = [...document.querySelectorAll(\'[data-layout="timeline-track"]\')].map((n) => n.getBoundingClientRect()); const s = ["header", \'[data-layout="hero-art"]\', \'[role="tablist"]\', \'[role="tab"][aria-selected="true"]\', "#waitlist-form", "footer"]; const hasClipped = s.some((q) => { const r = document.querySelector(q)?.getBoundingClientRect(); return r == null || r.left < -1 || r.right > w + 1; }); return { demoTop: document.getElementById("comparison")?.getBoundingClientRect().top ?? 0, hasClipped, hasOverflow: document.documentElement.scrollWidth > w, heroHeight: document.getElementById("hero")?.getBoundingClientRect().height ?? 0, trackDelta: t.length === 2 ? Math.abs(t[0].width - t[1].width) : 999, tracksSideBySide: t.length === 2 && Math.abs(t[0].top - t[1].top) <= 1 && t[1].left >= t[0].right - 1 }; })()';
const STROKE_EXPR =
  '(() => { const p = document.createElement("div"); p.style.color = "CanvasText"; document.body.append(p); const c = getComputedStyle(p).color; p.remove(); const svg = document.querySelector(\'[data-layout="hero-art"] svg\'); return svg != null && getComputedStyle(svg).stroke === c; })()';
const makeFlags = (value?: unknown) => ({
  errorsWhileComputingFlags: false,
  flags:
    value == null
      ? {}
      : { [HERO_FLAG]: { key: HERO_FLAG, metadata: {}, value } },
});
const FALLBACK_CASES = [
  ["503 failure", { flagsStatus: HTTP_SERVICE_UNAVAILABLE }],
  ["empty disabled", { rawFlags: makeFlags() }],
  ["boolean invalid", { rawFlags: makeFlags(true) }],
  ["aborted blocked", { isFlagsAborted: true }],
] as const;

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

function createGate() {
  const hit = Promise.withResolvers<boolean>();
  const release = Promise.withResolvers<boolean>();
  return {
    hit: hit.promise,
    onHit: hit.resolve,
    release: release.promise,
    unblock: release.resolve,
  };
}

async function fulfillFlags(
  route: Route,
  options: {
    flagsStatus?: number;
    hold?: ReturnType<typeof createGate>;
    isFlagsAborted?: boolean;
    rawFlags?: Record<string, unknown>;
    variant?: "control" | "layers";
  } = {},
) {
  const { flagsStatus, hold, isFlagsAborted, rawFlags, variant } = options;
  if (hold != null) {
    hold.onHit(true);
    await hold.release;
  }
  if (isFlagsAborted === true) return route.abort();
  if (flagsStatus != null) {
    return route.fulfill({ json: {}, status: flagsStatus });
  }
  return route.fulfill({ json: rawFlags ?? makeFlags(variant) });
}

async function stubPostHogRelay(
  page: Page,
  options?: Parameters<typeof fulfillFlags>[1],
) {
  const events: RelayEvent[] = [];
  let flagsV4Count = 0;
  // The SDK filters webdriver and headless client hints as well as the user agent.
  await page.addInitScript(() => {
    Object.defineProperties(navigator, {
      userAgentData: { value: null },
      webdriver: { value: false },
    });
  });
  // eslint-disable-next-line actalog/no-e2e-network-mock -- This suite stubs /relay so a dummy token does not write to PostHog US Cloud.
  await page.route("**/relay/**", async (route) => {
    const url = new URL(route.request().url());
    const body = route.request().postDataBuffer();
    if (body != null && body.length > 0) {
      try {
        events.push(...parseRelayEvents(body));
      } catch {
        // Ignore non-JSON relay payloads.
      }
    }
    if (url.pathname === "/relay/array/phc_test_dummy_token/config") {
      return route.fulfill({ json: { hasFeatureFlags: true } });
    }
    if (url.pathname === "/relay/flags/") {
      if (url.searchParams.get("v") !== "4") {
        return route.fulfill({ status: HTTP_BAD_REQUEST });
      }
      flagsV4Count += 1;
      return fulfillFlags(route, options);
    }
    return route.fulfill({ json: {} });
  });
  return { events, getFlagsV4Count: () => flagsV4Count };
}

function formatOrdered(event: RelayEvent) {
  const props = event.properties ?? {};
  if (event.event === "hero_graphic_exposed") {
    return [event.event, props["$feature/landing-hero-graphic-v1"]];
  }
  if (event.event === "timeline_control_used") {
    return [event.event, props.scenario, props.action, props.step];
  }
  return event.event === "cta_clicked"
    ? [event.event, props.cta, props.location]
    : [event.event, props.scenario];
}

const hasEvent = (events: RelayEvent[], name: string) =>
  events.some((event) => event.event === name);
const countEvents = (events: RelayEvent[], name: string) =>
  events.filter((event) => event.event === name).length;
const hasFormError = (events: RelayEvent[], errorType: string) =>
  events.some(
    (event) =>
      event.event === "form_error" &&
      event.properties?.error_type === errorType,
  );
const hasFlagCalled = (events: RelayEvent[]) =>
  events.some(
    (event) =>
      event.event === "$feature_flag_called" &&
      event.properties?.$feature_flag === HERO_FLAG,
  );
async function expectArt(page: Page, state: string) {
  await expect(page.locator('[data-layout="hero-art"]')).toHaveAttribute(
    "data-hero-art",
    state,
  );
}
function expectClose(actual: number, expected: number) {
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(PX_TOLERANCE);
}

async function assertNoExposure(page: Page, events: RelayEvent[]) {
  await page.getByRole("radio", { name: "Dark" }).check();
  await expect.poll(() => hasEvent(events, "theme_changed")).toBe(true);
  expect(hasEvent(events, "hero_graphic_exposed")).toBe(false);
  expect(hasFlagCalled(events)).toBe(false);
}

async function auditArmGeometry(page: Page, arm: "control" | "layers") {
  const hold = createGate();
  await stubPostHogRelay(page, { hold, variant: arm });
  const nav = page.goto("/");
  await hold.hit;
  const pre = geometrySchema.parse(await page.evaluate(PRE_EXPR));
  hold.unblock(true);
  await nav;
  await expectArt(page, arm);
  const audit = fullAuditSchema.parse(await page.evaluate(AUDIT_EXPR));
  expect(audit.hasOverflow).toBe(false);
  expect(audit.hasClipped).toBe(false);
  expect(audit.trackDelta).toBeLessThanOrEqual(PX_TOLERANCE);
  expect(audit.tracksSideBySide).toBe(true);
  expectClose(audit.demoTop, pre.demoTop);
  expectClose(audit.heroHeight, pre.heroHeight);
  return audit;
}

test("the root provider sends a pageview event through the relay", async ({
  page,
}) => {
  const relay = await stubPostHogRelay(page);
  await page.goto("/");
  await expectArt(page, "fallback");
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

test("the off server renders immediately and emits no hero exposure even when flags return layers", async ({
  page,
}) => {
  const relay = await stubPostHogRelay(page, { variant: "layers" });
  await page.goto("http://127.0.0.1:3000/", { waitUntil: "networkidle" });
  await expect(page.locator('svg[data-hero-art="off"]')).toBeVisible();
  await expect(page.locator('[data-layout="hero-art"]')).toHaveCount(0);
  await assertNoExposure(page, relay.events);
});

test("control arm captures the exact ordered explicit analytics sequence, section views, and form starts", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.setViewportSize(DESKTOP_SIZE);
  const relay = await stubPostHogRelay(page, { variant: "control" });
  await page.goto("/", { waitUntil: "networkidle" });
  await expectArt(page, "control");
  expect(relay.getFlagsV4Count()).toBeGreaterThan(0);
  await expect
    .poll(() => hasEvent(relay.events, "hero_graphic_exposed"))
    .toBe(true);

  const testsTab = page.getByRole("tab", { name: "Trace a test failure" });
  await testsTab.click();
  await testsTab.click();
  await page.locator('button[data-action="back"]').click();
  await page.locator('button[data-action="forward"]').click();
  const slider = page.getByRole("slider", {
    name: "Compare both timelines by step",
  });
  await slider.focus();
  await page.keyboard.press("ArrowRight");
  await expect(slider).toHaveValue("3");
  const runButton = page.locator('button[data-action="run"]');
  await runButton.click();
  await runButton.click();
  const logSummary = page.locator('[data-layout="timeline-log"] summary');
  await logSummary.click();
  await expect(slider).toHaveValue("4");
  await logSummary.click();
  await page.locator("details#security summary").click();
  await page.locator("details#partners summary").click();
  await page
    .locator('[data-layout="hero-actions"] a[href="#waitlist"]')
    .click();

  await expect.poll(() => hasEvent(relay.events, "cta_clicked")).toBe(true);
  const ordered = relay.events
    .filter((event) => ORDERED_EVENTS.has(event.event))
    .map((event) => formatOrdered(event));
  expect(ordered).toStrictEqual([
    ["hero_graphic_exposed", "control"],
    ["scenario_tab_changed", "tests"],
    ["timeline_control_used", "tests", "back", 1],
    ["timeline_control_used", "tests", "forward", STEP_TWO],
    ["timeline_control_used", "tests", "scrub", STEP_THREE],
    ["timeline_control_used", "tests", "run", STEP_THREE],
    ["timeline_control_used", "tests", "pause", STEP_THREE],
    ["planned_log_opened", "tests"],
    ["cta_clicked", "secondary_waitlist", "hero"],
  ]);
  expect(hasFlagCalled(relay.events)).toBe(false);

  await page.locator("#waitlist-email").focus();
  await page.locator("#waitlist-framework").focus();
  await page.locator("#partner-email").focus();
  await page.locator("#partner-framework").focus();
  await expect
    .poll(() => countEvents(relay.events, "form_started"))
    .toBe(FORM_START_COUNT);
  await expect.poll(() => hasEvent(relay.events, "section_viewed")).toBe(true);
});

test("held layers flag transitions from pending to layers and exposes once", async ({
  page,
}) => {
  const hold = createGate();
  const relay = await stubPostHogRelay(page, { hold, variant: "layers" });
  const nav = page.goto("/");
  await hold.hit;
  await expectArt(page, "pending");
  await expect(page.locator('[data-layout="hero-art"] svg')).toBeHidden();
  expect(hasEvent(relay.events, "hero_graphic_exposed")).toBe(false);
  hold.unblock(true);
  await nav;
  await expectArt(page, "layers");
  await expect
    .poll(() => countEvents(relay.events, "hero_graphic_exposed"))
    .toBe(1);
  const exposed = relay.events.find(
    (event) => event.event === "hero_graphic_exposed",
  );
  expect(exposed?.properties?.["$feature/landing-hero-graphic-v1"]).toBe(
    "layers",
  );
});

test("late flag response settles to fallback at the deadline and ignores late arrival", async ({
  page,
}) => {
  const hold = createGate();
  const relay = await stubPostHogRelay(page, { hold, variant: "layers" });
  await page.goto("/");
  await hold.hit;
  await expectArt(page, "fallback");
  hold.unblock(true);
  await assertNoExposure(page, relay.events);
  await expectArt(page, "fallback");
});

for (const [label, config] of FALLBACK_CASES) {
  test(`flag ${label} settles to fallback without exposure`, async ({
    page,
  }) => {
    const relay = await stubPostHogRelay(page, config);
    await page.goto("/");
    await expectArt(page, "fallback");
    await assertNoExposure(page, relay.events);
  });
}

for (const scheme of SCHEMES) {
  for (const size of VIEWPORTS) {
    test(`both arms match geometry at ${String(size.width)}px ${scheme}`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
      await page.setViewportSize(size);
      const control = await auditArmGeometry(page, "control");
      const layers = await auditArmGeometry(page, "layers");
      expectClose(layers.demoTop, control.demoTop);
      expectClose(layers.heroHeight, control.heroHeight);
    });
  }
}

for (const arm of ARMS) {
  test(`${arm} arm passes WCAG, forced colors, and arm controls`, async ({
    page,
  }) => {
    await stubPostHogRelay(page, { variant: arm });
    await page.setViewportSize(DESKTOP_SIZE);
    await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
    await page.goto("/", { waitUntil: "networkidle" });
    await expectArt(page, arm);
    const axe = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
    expect(axe.violations).toEqual([]);
    if (arm === "layers") {
      const cube = page.locator("[data-layer-cube]");
      const button = page.locator('button[data-layer="validation"]');
      await expect(cube).toHaveAttribute("transform", "translate(258 41)");
      await expect(button).toHaveCSS("text-transform", "uppercase");
      await button.click();
      await expect(button).toHaveAttribute("aria-pressed", "true");
      await expect(cube).toHaveCSS("visibility", "hidden");
      await page.keyboard.press("Escape");
      await expect(button).toHaveAttribute("aria-pressed", "false");
      await expect(cube).toHaveCSS("visibility", "visible");
    }
    await page.emulateMedia({
      colorScheme: "light",
      forcedColors: "active",
      reducedMotion: "reduce",
    });
    expect(await page.evaluate(STROKE_EXPR)).toBe(true);
  });
}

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
