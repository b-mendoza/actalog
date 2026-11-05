import { lazy, Suspense } from "react";

import { LandingAudience } from "#/domains/landing/landing-audience.mod";
import { LandingComparison } from "#/domains/landing/landing-comparison.mod";
import { LandingCoverage } from "#/domains/landing/landing-coverage.mod";
import { LandingCta } from "#/domains/landing/landing-cta.mod";
import { LandingFaq } from "#/domains/landing/landing-faq.mod";
import { LandingFooter } from "#/domains/landing/landing-footer.mod";
import { LandingFounder } from "#/domains/landing/landing-founder.mod";
import { LandingHeader } from "#/domains/landing/landing-header.mod";
import { LandingHero } from "#/domains/landing/landing-hero.mod";
import { LandingHowItWorks } from "#/domains/landing/landing-how-it-works.mod";
import { LandingIncident } from "#/domains/landing/landing-incident.mod";
import {
  MAIN_ELEMENT_ID,
  MAIN_TAB_INDEX,
} from "#/domains/landing/landing-labels.mod";
import type { LandingPageData } from "#/domains/landing/landing-page-data.mod.server";
import { LandingSecurity } from "#/domains/landing/landing-security.mod";

export function LandingPage(props: Readonly<Omit<LandingPageData, "siteUrl">>) {
  return (
    <div className="landing min-h-dvh">
      <LandingAnalyticsRuntimeSlot config={props.analytics} />
      <a
        className="landing-skip-link landing-focusable bg-actalog-surface rounded-[6px] px-3 py-2 text-[length:0.875rem] leading-[1.43] font-medium"
        href="#main"
      >
        Skip to content
      </a>
      <LandingHeader contactUrl={props.contactUrl} />
      <main className="landing" id={MAIN_ELEMENT_ID} tabIndex={MAIN_TAB_INDEX}>
        <LandingHero contactUrl={props.contactUrl} />
        <LandingIncident />
        <LandingHowItWorks />
        <LandingAudience />
        <LandingComparison />
        <LandingCoverage />
        <LandingSecurity />
        <LandingFaq />
        <LandingFounder />
        <LandingCta
          contactUrl={props.contactUrl}
          isEarlyAccessAvailable={props.isEarlyAccessAvailable}
          privacyContactEmail={props.privacyContactEmail}
        />
      </main>
      <LandingFooter />
    </div>
  );
}

const LandingAnalyticsRuntime = lazy(async () => {
  const module =
    await import("#/domains/landing/landing-analytics-runtime.mod");
  return { default: module.LandingAnalyticsRuntime };
});

function LandingAnalyticsRuntimeSlot(
  props: Readonly<{ config: LandingPageData["analytics"] }>,
) {
  return (
    <Suspense fallback={null}>
      <LandingAnalyticsRuntime config={props.config} />
    </Suspense>
  );
}
