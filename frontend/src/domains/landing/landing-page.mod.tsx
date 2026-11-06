import { lazy, Suspense } from "react";

import { LandingAudience } from "#/domains/landing/landing-audience.mod";
import { LandingComparison } from "#/domains/landing/landing-comparison.mod";
import { LandingCoverage } from "#/domains/landing/landing-coverage.mod";
import { LandingFaq } from "#/domains/landing/landing-faq.mod";
import { LandingFounder } from "#/domains/landing/landing-founder.mod";
import { LandingHowItWorks } from "#/domains/landing/landing-how-it-works.mod";
import { LandingIncident } from "#/domains/landing/landing-incident.mod";
import type { LandingPageData } from "#/domains/landing/landing-page-data.mod.server";
import { LandingSecurity } from "#/domains/landing/landing-security.mod";
import { LandingThemeToggle } from "#/domains/landing/landing-theme-toggle.mod";
import { ProposedTerminal } from "#/domains/landing/proposed-terminal.mod";

const DesignPartnerForm = lazy(async () => {
  const module = await import("#/domains/landing/design-partner-form.mod");
  return { default: module.DesignPartnerForm };
});
const WaitlistForm = lazy(async () => {
  const module = await import("#/domains/landing/waitlist-form.mod");
  return { default: module.WaitlistForm };
});

export function LandingPage(props: Readonly<Omit<LandingPageData, "siteUrl">>) {
  return (
    <div className="landing min-h-dvh">
      {props.analytics == null ? null : (
        <Suspense fallback={null}>
          <LandingAnalyticsRuntime config={props.analytics} />
        </Suspense>
      )}
      <a
        className="landing-skip-link landing-focusable bg-actalog-surface rounded-[6px] px-3 py-2 text-[length:0.875rem] leading-[1.43] font-medium"
        href="#main"
      >
        Skip to content
      </a>
      <header className="border-actalog-divider border-b">
        <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-4 px-4 py-4 md:flex-row md:items-center md:px-6">
          <a
            aria-label="Actalog home"
            className="landing-focusable text-base leading-[1.625] font-semibold"
            href="/"
          >
            Actalog
          </a>
          <nav aria-label="Primary" className="w-full md:flex-1">
            <ul className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <li>
                <a
                  className="landing-focusable inline-flex min-h-6 items-center text-[length:0.875rem] leading-[1.43]"
                  href="#how-it-works"
                >
                  How it works
                </a>
              </li>
              <li>
                <a
                  className="landing-focusable inline-flex min-h-6 items-center text-[length:0.875rem] leading-[1.43]"
                  href="#coverage"
                >
                  Coverage
                </a>
              </li>
              <li>
                <a
                  className="landing-focusable inline-flex min-h-6 items-center text-[length:0.875rem] leading-[1.43]"
                  data-landing-cta="secondary_waitlist"
                  data-landing-cta-location="header"
                  href="#waitlist"
                >
                  Join the waitlist
                </a>
              </li>
            </ul>
          </nav>
          <div className="flex items-center gap-3">
            <LandingThemeToggle />
            <a
              className="landing-focusable bg-actalog-accent text-actalog-primary-fg inline-flex min-h-11 min-w-11 items-center justify-center rounded-[6px] px-5 text-[length:0.875rem] leading-[1.43] font-medium"
              data-landing-cta="primary_design_partner"
              data-landing-cta-location="header"
              href={props.contactUrl}
              rel="noreferrer"
            >
              Talk about your last incident
            </a>
          </div>
        </div>
      </header>
      <main className="landing" id="main" tabIndex={-1}>
        <section
          aria-labelledby="hero-heading"
          className="mx-auto grid w-full max-w-[1200px] grid-cols-1 items-center gap-8 px-4 py-16 md:px-6 md:py-24 lg:grid-cols-12"
          data-landing-section="hero"
        >
          <div className="flex max-w-[760px] min-w-0 flex-col gap-6 lg:col-span-7">
            <h1
              className="min-h-[4.8rem] text-[length:2.25rem] leading-[1.07] font-semibold tracking-[-0.02em] wrap-anywhere md:min-h-[7.5rem] md:text-[length:3.5rem]"
              id="hero-heading"
            >
              Undo for your AI agents.
            </h1>
            <p className="max-w-[68ch] text-[length:1.125rem] leading-[1.5] md:text-[length:1.25rem]">
              We&apos;re building undo for the AI coding agents teams already
              run: snapshot before a risky action, roll it back when it goes
              wrong, and keep a signed log of what happened.
            </p>
            <p className="text-actalog-text-secondary max-w-[68ch] text-[length:0.875rem] leading-[1.43]">
              Early stage: the undo layer is in design. We are looking for
              design partners.
            </p>
            <div className="flex flex-wrap items-center gap-4">
              <a
                className="landing-focusable bg-actalog-accent text-actalog-primary-fg inline-flex min-h-11 min-w-11 items-center justify-center rounded-[6px] px-5 text-[length:0.875rem] leading-[1.43] font-medium"
                data-landing-cta="primary_design_partner"
                data-landing-cta-location="hero"
                href={props.contactUrl}
                rel="noreferrer"
              >
                Talk about your last incident
              </a>
              <a
                className="landing-focusable landing-inline-link inline-flex min-h-6 items-center text-[length:0.875rem] leading-[1.43] font-medium"
                data-landing-cta="secondary_waitlist"
                data-landing-cta-location="hero"
                href="#waitlist"
              >
                Join the waitlist
              </a>
            </div>
            <p className="text-actalog-text-secondary max-w-[68ch] text-[length:0.875rem] leading-[1.43]">
              <a
                className="landing-focusable landing-inline-link"
                href="#coverage"
              >
                Read what it cannot undo
              </a>
              .
            </p>
            <p className="text-actalog-text-secondary text-[length:0.875rem] leading-[1.43]">
              <time dateTime="2026-11-01">Last updated 1 November 2026</time>
            </p>
          </div>
          <div className="min-h-[20rem] min-w-0 lg:col-span-5">
            <ProposedTerminal />
          </div>
        </section>
        <LandingIncident />
        <LandingHowItWorks />
        <LandingAudience />
        <LandingComparison />
        <LandingCoverage />
        <LandingSecurity />
        <LandingFaq />
        <LandingFounder />
        <section
          aria-labelledby="cta-heading"
          className="mx-auto w-full max-w-[1200px] px-4 py-16 md:px-6 md:py-24"
          data-landing-section="cta"
          id="cta"
        >
          <h2 className="sr-only" id="cta-heading">
            Design partner and waitlist
          </h2>
          <div className="flex max-w-[680px] flex-col gap-12">
            <Suspense
              fallback={<div aria-hidden="true" className="min-h-[48rem]" />}
            >
              <DesignPartnerForm
                privacyContactEmail={props.privacyContactEmail}
              />
            </Suspense>
            <Suspense
              fallback={<div aria-hidden="true" className="min-h-[32rem]" />}
            >
              <WaitlistForm privacyContactEmail={props.privacyContactEmail} />
            </Suspense>
          </div>
        </section>
      </main>
      <footer className="border-actalog-divider border-t">
        <div className="mx-auto flex w-full max-w-[1200px] flex-wrap items-center justify-between gap-4 px-4 py-8 md:px-6">
          <p className="text-actalog-text-secondary text-[length:0.875rem] leading-[1.43]">
            Actalog is early stage.{" "}
            <time dateTime="2026-11-01">Last updated 1 November 2026</time>.
          </p>
          <nav aria-label="Footer">
            <ul className="flex flex-wrap items-center gap-4">
              <li>
                <a
                  className="landing-focusable inline-flex min-h-6 items-center text-[length:0.875rem] leading-[1.43]"
                  href="#coverage"
                >
                  Read what it cannot undo
                </a>
              </li>
              <li>
                <a
                  className="landing-focusable inline-flex min-h-6 items-center text-[length:0.875rem] leading-[1.43]"
                  href="#security"
                >
                  Snapshot storage and limits
                </a>
              </li>
            </ul>
          </nav>
        </div>
      </footer>
    </div>
  );
}

const LandingAnalyticsRuntime = lazy(async () => {
  const module =
    await import("#/domains/landing/landing-analytics-runtime.mod");
  return { default: module.LandingAnalyticsRuntime };
});
