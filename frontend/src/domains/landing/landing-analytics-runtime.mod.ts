import { use, useEffect } from "react";

import type {
  LandingCtaId,
  LandingCtaLocation,
  LandingFaqId,
  LandingOutboundId,
  LandingOutboundLocation,
  LandingScrollDepth,
  LandingSectionId,
} from "#/domains/landing/landing-analytics.mod";
import {
  beginLandingAnalytics,
  readLandingAttribution,
  resetLandingAnalytics,
  SCROLL_DEPTH_END,
  SCROLL_DEPTH_HALF,
  SCROLL_DEPTH_QUARTER,
  SCROLL_DEPTH_THREE_QUARTERS,
  trackLandingEvent,
} from "#/domains/landing/landing-analytics.mod";
import { startLandingPostHog } from "#/domains/landing/landing-analytics-client.mod";
import { LandingAnalyticsConfigContext } from "#/domains/landing/landing-analytics-config.mod";
import type { LandingBrowserAnalyticsConfig } from "#/shared/config/posthog/landing-browser-analytics-config.mod";
import { setPostHogBrowserInstance } from "#/shared/config/posthog/posthog-browser-instance.mod";

const IDLE_TIMEOUT_MS = 2000;
const SECTION_VIEW_START = 0;
const SCROLL_LOAD_DEBOUNCE_MS = 250;
const SCROLL_PERCENT_BASE = 100;
const ZERO_SCROLL = 0;
const NEXT_TASK_MS = 0;
const LANDING_SCROLL_MARKS: readonly LandingScrollDepth[] = [
  SCROLL_DEPTH_QUARTER,
  SCROLL_DEPTH_HALF,
  SCROLL_DEPTH_THREE_QUARTERS,
  SCROLL_DEPTH_END,
];
const LANDING_SECTION_IDS: readonly LandingSectionId[] = [
  "audience",
  "comparison",
  "coverage",
  "cta",
  "faq",
  "founder",
  "hero",
  "how_it_works",
  "incident",
  "security",
];
const LANDING_CTA_IDS: readonly LandingCtaId[] = [
  "primary_design_partner",
  "secondary_waitlist",
];
const LANDING_CTA_LOCATIONS: readonly LandingCtaLocation[] = [
  "design_partner",
  "header",
  "hero",
];
const LANDING_OUTBOUND_IDS: readonly LandingOutboundId[] = [
  "claude_checkpoints",
  "founder_linkedin",
  "founder_x",
  "git",
  "keycard",
  "postgres_pitr",
  "register_replit",
  "replit_response",
  "rubrik_agent_cloud",
  "rubrik_agent_rewind",
  "rubrik_agent_rewind_announced",
];
const LANDING_OUTBOUND_LOCATIONS: readonly LandingOutboundLocation[] = [
  "audience",
  "comparison",
  "cta",
  "design_partner",
  "faq",
  "founder",
  "incident",
  "waitlist",
];
const LANDING_FAQ_IDS: readonly LandingFaqId[] = [
  "agent_overhead",
  "framework_checkpoints",
  "git_enough",
  "one_person",
  "other_tools",
  "sent_email",
  "snapshot_location",
];

export function LandingAnalyticsRuntime() {
  const config = use(LandingAnalyticsConfigContext);
  useLandingPostHogClient(config);
  useLandingPageSignals(config);
  return null;
}

function useLandingPostHogClient(
  config: LandingBrowserAnalyticsConfig | null,
): void {
  useEffect(() => {
    if (config == null) {
      return;
    }
    beginLandingAnalytics();
    trackLandingViewed(config);
    const stopIdle = runWhenIdle(() => {
      void startLandingPostHog(config);
    });
    return () => {
      stopIdle();
      resetLandingAnalytics();
      setPostHogBrowserInstance(null);
    };
  }, [config]);
}

function useLandingPageSignals(
  config: LandingBrowserAnalyticsConfig | null,
): void {
  useEffect(() => {
    if (config == null) {
      return;
    }
    if (config.apiKey === "" && !config.debug) {
      return;
    }
    const stopClicks = listenLandingClicks();
    const stopFaqs = listenLandingFaqs();
    const stopSections = observeLandingSections();
    const stopScroll = observeLandingScroll();
    return () => {
      stopClicks();
      stopFaqs();
      stopSections();
      stopScroll();
    };
  }, [config]);
}

function trackLandingViewed(config: LandingBrowserAnalyticsConfig): void {
  trackLandingEvent({
    name: "landing_viewed",
    properties: {
      ...readLandingAttribution(location.search, document.referrer),
      hero_variant: config.heroVariant,
      site_env: config.siteEnvironment,
    },
  });
}

function listenLandingClicks(): () => void {
  document.addEventListener("click", onLandingClick);
  return () => {
    document.removeEventListener("click", onLandingClick);
  };
}

function onLandingClick(event: MouseEvent): void {
  const { target } = event;
  if (!(target instanceof Element)) {
    return;
  }
  captureLandingCta(target);
  captureLandingOutbound(target);
}

function captureLandingCta(target: Element): void {
  const ctaNode = target.closest("[data-landing-cta]");
  if (!(ctaNode instanceof HTMLElement)) {
    return;
  }
  const cta = readListedValue(ctaNode.dataset["landingCta"], LANDING_CTA_IDS);
  const locationName = readListedValue(
    ctaNode.dataset["landingCtaLocation"],
    LANDING_CTA_LOCATIONS,
  );
  if (cta == null || locationName == null) {
    return;
  }
  trackLandingEvent({
    name: "cta_clicked",
    properties: { cta, location: locationName },
  });
}

function captureLandingOutbound(target: Element): void {
  const outboundNode = target.closest("[data-landing-outbound]");
  if (!(outboundNode instanceof HTMLAnchorElement)) {
    return;
  }
  const linkId = readListedValue(
    outboundNode.dataset["landingOutbound"],
    LANDING_OUTBOUND_IDS,
  );
  const destinationHost = readDestinationHost(outboundNode.href);
  const locationName = readListedValue(
    outboundNode.dataset["landingOutboundLocation"],
    LANDING_OUTBOUND_LOCATIONS,
  );
  if (linkId == null || destinationHost == null || locationName == null) {
    return;
  }
  trackLandingEvent({
    name: "outbound_link_clicked",
    properties: {
      destination_host: destinationHost,
      link_id: linkId,
      location: locationName,
    },
  });
}

function listenLandingFaqs(): () => void {
  document.addEventListener("toggle", onLandingFaqToggle, { capture: true });
  return () => {
    document.removeEventListener("toggle", onLandingFaqToggle, {
      capture: true,
    });
  };
}

function onLandingFaqToggle(event: Event): void {
  const { target } = event;
  if (!(target instanceof HTMLDetailsElement) || !target.open) {
    return;
  }
  const questionId = readListedValue(
    target.dataset["landingFaq"],
    LANDING_FAQ_IDS,
  );
  if (questionId == null) {
    return;
  }
  trackLandingEvent({
    name: "faq_opened",
    properties: { question_id: questionId },
  });
}

function observeLandingSections(): () => void {
  const seen = new Set<LandingSectionId>();
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        captureSectionEntry(entry, seen);
      }
    },
    {
      threshold: [SECTION_VIEW_START],
    },
  );
  const sections = document.querySelectorAll("[data-landing-section]");
  for (const section of sections) {
    observer.observe(section);
  }
  return () => {
    observer.disconnect();
  };
}

function captureSectionEntry(
  entry: IntersectionObserverEntry,
  seen: Set<LandingSectionId>,
): void {
  if (
    !isSectionVisibleEnough(entry) ||
    !(entry.target instanceof HTMLElement)
  ) {
    return;
  }
  const section = readListedValue(
    entry.target.dataset["landingSection"],
    LANDING_SECTION_IDS,
  );
  if (section == null || seen.has(section)) {
    return;
  }
  seen.add(section);
  trackLandingEvent({
    name: "section_viewed",
    properties: { section },
  });
}

function isSectionVisibleEnough(entry: IntersectionObserverEntry): boolean {
  return entry.isIntersecting;
}

function observeLandingScroll(): () => void {
  const seen = new Set<LandingScrollDepth>();
  let isArmed = false;
  const onScroll = (): void => {
    if (!isArmed) {
      return;
    }
    captureScrollMarks(seen);
  };
  // eslint-disable-next-line unicorn/prefer-observer-apis -- Scroll percent is a document metric. IntersectionObserver watches elements.
  window.addEventListener("scroll", onScroll, { passive: true });
  const armId = setTimeout(() => {
    isArmed = true;
    captureScrollMarks(seen);
  }, SCROLL_LOAD_DEBOUNCE_MS);
  return () => {
    clearTimeout(armId);
    window.removeEventListener("scroll", onScroll);
  };
}

function captureScrollMarks(seen: Set<LandingScrollDepth>): void {
  const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
  if (maxScroll <= ZERO_SCROLL) {
    return;
  }
  const percent = Math.floor(
    (window.scrollY / maxScroll) * SCROLL_PERCENT_BASE,
  );
  for (const mark of LANDING_SCROLL_MARKS) {
    if (percent < mark || seen.has(mark)) {
      continue;
    }
    seen.add(mark);
    trackLandingEvent({
      name: "scroll_depth",
      properties: { depth: mark },
    });
  }
}

function runWhenIdle(work: () => void): () => void {
  if (typeof requestIdleCallback === "function") {
    const idleId = requestIdleCallback(work, { timeout: IDLE_TIMEOUT_MS });
    return () => {
      cancelIdleCallback(idleId);
    };
  }
  const timeoutId = setTimeout(work, NEXT_TASK_MS);
  return () => {
    clearTimeout(timeoutId);
  };
}

function readListedValue<Value extends string>(
  value: string | undefined,
  allowed: readonly Value[],
): Value | null {
  if (value == null) {
    return null;
  }
  for (const candidate of allowed) {
    if (candidate === value) {
      return candidate;
    }
  }
  return null;
}

function readDestinationHost(href: string): string | null {
  try {
    return new URL(href).hostname;
  } catch (error: unknown) {
    if (error instanceof TypeError) {
      return null;
    }
    return null;
  }
}
