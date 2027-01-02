import { act, screen, within } from "@testing-library/react";
import type { FeatureFlagOptions, FeatureFlagsCallback } from "posthog-js";
import posthog from "posthog-js";
import { afterEach, expect, test, vi } from "vitest";

import { requestEarlyAccess } from "#/domains/landing/early-access.mod";
import {
  LANDING_CTA_IDS,
  LANDING_CTA_LOCATIONS,
  LANDING_SECTION_IDS,
} from "#/domains/landing/landing-analytics.mod";
import { LandingPage } from "#/domains/landing/landing-page.mod";
import { renderComponent } from "#/tests/utils/renderers/renderers.mod";

const LAZY_FORM_TIMEOUT_MS = 4000;
const LAZY_FORM_WAIT = { timeout: LAZY_FORM_TIMEOUT_MS };

vi.mock(import("#/domains/landing/early-access.mod"), () => ({
  requestEarlyAccess: vi.fn(),
}));

const COLLATOR = new Intl.Collator("en");
const HERO_FLAG = "landing-hero-graphic-v1";
const VISIBLE_RATIO = 0.5;
const LOC_IDX = 3;
const WAS_LOADED = posthog.__loaded;
const EXPECTED_SECTIONS =
  "coverage,cta,hero,how_it_works,security,timelines".split(",");
const EXPECTED_CTAS = [
  ["header", "primary_design_partner", "#partners", "header"],
  ["header", "secondary_waitlist", "#waitlist", "header"],
  ["hero", "secondary_waitlist", "#waitlist", "hero"],
  ["hero", "primary_design_partner", "#partners", "hero"],
] as const;
const ALLOWED_ATTRS = new Set([
  "data-landing-cta",
  "data-landing-cta-location",
  "data-landing-section",
]);
const noop = (): void => {
  // No-op unsubscribe handler.
};
const sort = (values: readonly string[]) =>
  values.toSorted((a, b) => COLLATOR.compare(a, b));
function q(selector: string) {
  return document.querySelector(selector);
}
function qAll(selector: string) {
  return [...document.querySelectorAll(selector)];
}
function qDetails(selector: string) {
  const node = q(selector);
  expect.assert(node instanceof HTMLDetailsElement);
  return node;
}
function readSectionMarkers() {
  return sort(
    qAll("[data-landing-section]").map((node) =>
      node instanceof HTMLElement ? (node.dataset["landingSection"] ?? "") : "",
    ),
  );
}
function readCtaTuples() {
  return qAll("[data-landing-cta]").map((node) => [
    node.closest("header") == null ? node.closest("section")?.id : "header",
    node instanceof HTMLElement ? (node.dataset["landingCta"] ?? "") : "",
    node.getAttribute("href"),
    node instanceof HTMLElement
      ? (node.dataset["landingCtaLocation"] ?? "")
      : "",
  ]);
}
function readUnknownLandingAttributes() {
  return qAll("*").flatMap((element) =>
    [...element.attributes]
      .map(({ name }) => name)
      .filter(
        (name) => name.startsWith("data-landing-") && !ALLOWED_ATTRS.has(name),
      ),
  );
}
function readIdIntegrity() {
  const ids = qAll("[id]").map((node) => node.id);
  const uses = qAll("use");
  const bad = uses
    .map((node) => node.getAttribute("href"))
    .filter((href) => href == null || !href.startsWith("#") || q(href) == null);
  return { bad, dupes: ids.length - new Set(ids).size, uses: uses.length };
}
const pickHeroAndSubmit = (calls: unknown[][]) =>
  calls.filter(
    ([name]) => name === "hero_graphic_exposed" || name === "form_submitted",
  );

afterEach(() => {
  posthog.__loaded = WAS_LOADED;
  location.hash = "";
  vi.mocked(requestEarlyAccess).mockReset();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function stubObserver() {
  const BrowserObserver = IntersectionObserver;
  const observer = new BrowserObserver(vi.fn<IntersectionObserverCallback>());
  const listeners: IntersectionObserverCallback[] = [];
  vi.stubGlobal(
    "IntersectionObserver",
    vi.fn(
      // oxlint-disable-next-line prefer-arrow-callback -- IntersectionObserver is invoked with new.
      function (listener: IntersectionObserverCallback) {
        listeners.push(listener);
        return observer;
      },
    ),
  );
  return (target: Element) => {
    const rect = target.getBoundingClientRect();
    const entry = {
      boundingClientRect: rect,
      intersectionRatio: VISIBLE_RATIO,
      intersectionRect: rect,
      isIntersecting: true,
      rootBounds: rect,
      target,
      time: 0,
    };
    act(() => {
      for (const listener of listeners) {
        listener([entry], observer);
      }
    });
  };
}

function stubFlags(
  reader: (
    key: string,
    options?: FeatureFlagOptions,
  ) => boolean | string | undefined,
) {
  posthog.__loaded = true;
  let stored: FeatureFlagsCallback | null = null;
  const capture = vi
    .spyOn(posthog, "capture")
    .mockImplementation(vi.fn<typeof posthog.capture>());
  vi.spyOn(posthog, "is_capturing").mockReturnValue(true);
  vi.spyOn(posthog, "get_explicit_consent_status").mockReturnValue("granted");
  vi.spyOn(posthog, "getFeatureFlag").mockImplementation(reader);
  vi.spyOn(posthog, "onFeatureFlags").mockImplementation((listener) => {
    stored = listener;
    return noop;
  });
  return {
    capture,
    trigger(hasErrorsLoading = false) {
      expect.assert(stored != null);
      const listener = stored;
      act(() => {
        listener([], {}, { errorsLoading: hasErrorsLoading });
      });
    },
  };
}

async function submitWaitlist(
  user: ReturnType<typeof renderComponent>["user"],
  email: string,
  framework?: string,
) {
  const form = await screen.findByRole(
    "form",
    {
      name: "Get notified when it works with your stack",
    },
    LAZY_FORM_WAIT,
  );
  await user.type(within(form).getByLabelText("Email (required)"), email);
  if (framework != null) {
    await user.type(
      within(form).getByLabelText(
        "Which agent or framework do you use? (optional)",
      ),
      framework,
    );
  }
  await user.click(
    within(form).getByRole("button", { name: "Join the waitlist" }),
  );
}

test("the rendered page matches the approved structure, headings, privacy links, and unique SVG references", async () => {
  renderComponent(
    <LandingPage
      heroExperimentArmed={false}
      privacyContactEmail="privacy@actalog.test"
    />,
  );
  expect(screen.getByRole("link", { name: "Skip to content" })).toHaveAttribute(
    "href",
    "#main",
  );
  const main = screen.getByRole("main");
  expect(main).toHaveAttribute("id", "main");
  expect(main).toHaveAttribute("tabindex", "-1");

  const nav = screen.getByRole("navigation", { name: "Main" });
  const footer = screen.getByRole("contentinfo");
  const links: ReadonlyArray<readonly [HTMLElement, string, string]> = [
    [nav, "Actalog home", "#top"],
    [nav, "How it works", "#how-it-works"],
    [nav, "Recovery", "#coverage"],
    [footer, "Actalog", "#top"],
    [footer, "Recovery", "#coverage"],
    [footer, "Snapshot storage and limits", "#security"],
  ];
  for (const [root, name, href] of links) {
    expect(within(root).getByRole("link", { name })).toHaveAttribute(
      "href",
      href,
    );
  }
  expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
    "Trust your agent with the whole task. Fewer approval prompts.",
  );

  const partners = qDetails("#partners");
  expect(partners.open).toBe(false);
  expect(
    within(partners).getByText("Apply as a design partner"),
  ).toBeInTheDocument();
  expect(
    within(partners).getByText(
      "Tell us about an agent mistake that cost you time. We’ll use your experience to decide what to build.",
    ),
  ).toBeInTheDocument();

  partners.open = true;
  const [partner, waitlist] = await Promise.all([
    screen.findByRole("form", { name: "Help shape it" }, LAZY_FORM_WAIT),
    screen.findByRole(
      "form",
      { name: "Get notified when it works with your stack" },
      LAZY_FORM_WAIT,
    ),
  ]);
  expect(waitlist).toHaveAttribute("id", "waitlist-form");
  expect(
    within(waitlist).getByRole("link", { name: "privacy@actalog.test" }),
  ).toHaveAttribute("href", "mailto:privacy@actalog.test");

  expect(partner).toHaveAttribute("id", "design-partner");
  expect(
    within(partner).getByRole("link", { name: "privacy@actalog.test" }),
  ).toHaveAttribute("href", "mailto:privacy@actalog.test");

  const integrity = readIdIntegrity();
  expect(integrity.dupes).toBe(0);
  expect(integrity.uses).toBeGreaterThan(0);
  expect(integrity.bad).toStrictEqual([]);
});

test("rendered analytics markers match the section, CTA, and location contracts without legacy attributes", async () => {
  renderComponent(
    <LandingPage
      heroExperimentArmed={false}
      privacyContactEmail="privacy@actalog.test"
    />,
  );
  await screen.findByRole(
    "form",
    {
      name: "Get notified when it works with your stack",
    },
    LAZY_FORM_WAIT,
  );

  const markers = readSectionMarkers();
  expect(markers).toStrictEqual(EXPECTED_SECTIONS);
  for (const id of markers) {
    expect(LANDING_SECTION_IDS).toContain(id);
  }

  const ctaTuples = readCtaTuples();
  expect(ctaTuples).toStrictEqual(EXPECTED_CTAS.map((tuple) => [...tuple]));
  const ctas = [...new Set(ctaTuples.map((tuple) => String(tuple[1])))];
  const locs = [...new Set(ctaTuples.map((tuple) => String(tuple[LOC_IDX])))];
  expect(sort(ctas)).toStrictEqual(sort(LANDING_CTA_IDS));
  expect(sort(locs)).toStrictEqual(sort(LANDING_CTA_LOCATIONS));
  expect(readUnknownLandingAttributes()).toStrictEqual([]);
});

test("exported LANDING_SECTION_IDS contains only the six rendered sections", () => {
  renderComponent(
    <LandingPage
      heroExperimentArmed={false}
      privacyContactEmail="privacy@actalog.test"
    />,
  );
  expect(sort(LANDING_SECTION_IDS)).toStrictEqual(readSectionMarkers());
});

test("anchor links and hash changes open and reopen the partner and security disclosures", async () => {
  location.hash = "#design-partner";
  const { user } = renderComponent(
    <LandingPage
      heroExperimentArmed={false}
      privacyContactEmail="privacy@actalog.test"
    />,
  );
  const partners = qDetails("#partners");
  const security = qDetails("#security");
  expect(partners.open).toBe(true);
  expect(security.open).toBe(false);

  partners.open = false;
  location.hash = "#partners";
  const hero = q("#hero");
  expect.assert(hero instanceof HTMLElement);
  const heroPartner = within(hero).getByRole("link", {
    name: "Design partners",
  });
  await user.click(heroPartner);
  expect(partners.open).toBe(true);
  partners.open = false;
  await user.click(heroPartner);
  expect(partners.open).toBe(true);

  const secLink = within(screen.getByRole("contentinfo")).getByRole("link", {
    name: "Snapshot storage and limits",
  });
  await user.click(secLink);
  expect(security.open).toBe(true);
  security.open = false;
  location.hash = "#security";
  await user.click(secLink);
  expect(security.open).toBe(true);

  security.open = false;
  partners.open = false;
  location.hash = "#coverage";
  act(() => {
    dispatchEvent(new HashChangeEvent("hashchange"));
  });
  expect(security.open).toBe(false);
  expect(partners.open).toBe(false);
});

test("the page emits a theme change for each explicit choice", async () => {
  const capture = vi
    .spyOn(posthog, "capture")
    .mockImplementation(vi.fn<typeof posthog.capture>());
  const { user } = renderComponent(
    <LandingPage
      heroExperimentArmed={false}
      privacyContactEmail="owner@actalog.test"
    />,
  );
  const group = screen.getByRole("group", { name: "Theme" });
  await user.click(within(group).getByRole("radio", { name: "Dark" }));
  await user.click(within(group).getByRole("radio", { name: "Light" }));
  expect(
    capture.mock.calls.filter(([name]) => name === "theme_changed"),
  ).toStrictEqual([
    ["theme_changed", { theme: "dark" }],
    ["theme_changed", { theme: "light" }],
  ]);
});

test("armed eligible exposure precedes stored form_submitted without adding a variant to form events", async () => {
  const emitVisible = stubObserver();
  const flags = stubFlags((key) => (key === HERO_FLAG ? "layers" : undefined));
  vi.mocked(requestEarlyAccess).mockResolvedValue({ stored: true });

  const { user } = renderComponent(
    <LandingPage
      heroExperimentArmed
      privacyContactEmail="owner@actalog.test"
    />,
  );
  await act(async () => {
    await Promise.resolve();
  });
  flags.trigger();

  const slot = q('[data-layout="hero-art"]');
  expect.assert(slot != null);
  expect(slot).toHaveAttribute("data-hero-art", "layers");
  emitVisible(slot);

  await submitWaitlist(user, "dev@actalog.test", "Claude Code");

  qDetails("#partners").open = true;
  const partner = await screen.findByRole(
    "form",
    { name: "Help shape it" },
    LAZY_FORM_WAIT,
  );
  const partnerFields: ReadonlyArray<readonly [string, string]> = [
    ["Email (required)", "partner@actalog.test"],
    ["Which agent or framework do you use? (required)", "Cursor"],
    [
      "What was the last agent mistake that cost you time? (required)",
      "Dropped staging orders.",
    ],
  ];
  for (const [label, value] of partnerFields) {
    // oxlint-disable-next-line no-await-in-loop -- Sequential typing into distinct form fields.
    await user.type(within(partner).getByLabelText(label), value);
  }
  await user.click(
    within(partner).getByRole("button", { name: "Send my application" }),
  );

  expect(pickHeroAndSubmit(flags.capture.mock.calls)).toStrictEqual([
    ["hero_graphic_exposed", { "$feature/landing-hero-graphic-v1": "layers" }],
    ["form_submitted", { form: "waitlist", framework: "claude_code" }],
    ["form_submitted", { form: "design_partner", framework: "cursor" }],
  ]);
});

test("off and failed armed evaluations allow sign-up without hero exposure", async () => {
  const emitVisible = stubObserver();
  const flags = stubFlags((key) => (key === HERO_FLAG ? "layers" : undefined));
  vi.mocked(requestEarlyAccess).mockResolvedValue({ stored: true });

  const { unmount, user } = renderComponent(
    <LandingPage
      heroExperimentArmed={false}
      privacyContactEmail="owner@actalog.test"
    />,
  );
  await submitWaitlist(user, "off@actalog.test");
  expect(pickHeroAndSubmit(flags.capture.mock.calls)).toStrictEqual([
    ["form_submitted", { form: "waitlist", framework: "none" }],
  ]);
  unmount();
  flags.capture.mockClear();

  const view = renderComponent(
    <LandingPage
      heroExperimentArmed
      privacyContactEmail="owner@actalog.test"
    />,
  );
  await act(async () => {
    await Promise.resolve();
  });
  flags.trigger(true);
  const slot = q('[data-layout="hero-art"]');
  expect.assert(slot != null);
  expect(slot).toHaveAttribute("data-hero-art", "fallback");
  emitVisible(slot);

  await submitWaitlist(view.user, "fallback@actalog.test");
  expect(pickHeroAndSubmit(flags.capture.mock.calls)).toStrictEqual([
    ["form_submitted", { form: "waitlist", framework: "none" }],
  ]);
});
