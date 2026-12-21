import { useEffect } from "react";

import type {
  LandingScrollDepth,
  LandingSectionId,
} from "#/domains/landing/landing-analytics.mod";
import {
  LANDING_CTA_IDS,
  LANDING_CTA_LOCATIONS,
  LANDING_SECTION_IDS,
  SCROLL_DEPTH_END,
  SCROLL_DEPTH_HALF,
  SCROLL_DEPTH_QUARTER,
  SCROLL_DEPTH_THREE_QUARTERS,
  trackLandingEvent,
} from "#/domains/landing/landing-analytics.mod";

const PASSIVE_SCROLL_OPTIONS = { passive: true };
const SCROLL_LOAD_DEBOUNCE_MS = 250;
const SCROLL_PERCENT_BASE = 100;
const ZERO_SCROLL = 0;
const LANDING_SCROLL_MARKS: readonly LandingScrollDepth[] = [
  SCROLL_DEPTH_QUARTER,
  SCROLL_DEPTH_HALF,
  SCROLL_DEPTH_THREE_QUARTERS,
  SCROLL_DEPTH_END,
];
export function LandingAnalyticsRuntime() {
  useLandingPageSignals();
  return null;
}

function useLandingPageSignals(): void {
  useEffect(() => {
    document.addEventListener("click", onLandingClick);
    const stopSections = observeLandingSections();
    const stopScroll = observeLandingScroll();
    return () => {
      document.removeEventListener("click", onLandingClick);
      stopSections();
      stopScroll();
    };
  }, []);
}

function onLandingClick(event: MouseEvent): void {
  const { target } = event;
  if (!(target instanceof Element)) {
    return;
  }
  captureLandingCta(target);
}

function captureLandingCta(target: Element): void {
  const ctaNode = target.closest("[data-landing-cta]");
  if (!(ctaNode instanceof HTMLElement)) {
    return;
  }
  const cta = LANDING_CTA_IDS.find(
    (id) => id === ctaNode.dataset["landingCta"],
  );
  const locationName = LANDING_CTA_LOCATIONS.find(
    (id) => id === ctaNode.dataset["landingCtaLocation"],
  );
  if (cta == null || locationName == null) {
    return;
  }
  trackLandingEvent("cta_clicked", { cta, location: locationName });
}

function observeLandingSections(): () => void {
  const seen = new Set<LandingSectionId>();
  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting || !(entry.target instanceof HTMLElement)) {
        continue;
      }
      const sectionId = entry.target.dataset["landingSection"];
      const section = LANDING_SECTION_IDS.find((id) => id === sectionId);
      if (section == null || seen.has(section)) {
        continue;
      }
      seen.add(section);
      trackLandingEvent("section_viewed", { section });
    }
  });
  const sections = document.querySelectorAll("[data-landing-section]");
  for (const section of sections) {
    observer.observe(section);
  }
  return () => {
    observer.disconnect();
  };
}

function observeLandingScroll(): () => void {
  const seen = new Set<LandingScrollDepth>();
  const onScroll = (): void => {
    const maxScroll =
      document.documentElement.scrollHeight - window.innerHeight;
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
      trackLandingEvent("scroll_depth", { depth: mark });
    }
  };
  const armId = setTimeout(() => {
    // eslint-disable-next-line unicorn/prefer-observer-apis -- Scroll percent is a document metric. IntersectionObserver watches elements.
    window.addEventListener("scroll", onScroll, PASSIVE_SCROLL_OPTIONS);
    onScroll();
  }, SCROLL_LOAD_DEBOUNCE_MS);
  return () => {
    clearTimeout(armId);
    window.removeEventListener("scroll", onScroll);
  };
}
