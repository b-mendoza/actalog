import { lazy, Suspense, useEffect } from "react";

import { LandingAbout } from "#/domains/landing/landing-about.mod";
import { LandingAudience } from "#/domains/landing/landing-audience.mod";
import { LandingComparison } from "#/domains/landing/landing-comparison.mod";
import { LandingLimits } from "#/domains/landing/landing-limits.mod";
import type { LandingPageData } from "#/domains/landing/landing-page-data.mod.server";
import { LandingStory } from "#/domains/landing/landing-story.mod";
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

const PAGE_UPDATE_NOTICE = (
  <time dateTime="2026-11-01">Last updated 1 November 2026</time>
);

const PARTNER_DISCLOSURE_ID = "partners";
const SECURITY_DISCLOSURE_ID = "security";

function openDisclosure(
  id: typeof PARTNER_DISCLOSURE_ID | typeof SECURITY_DISCLOSURE_ID,
): void {
  const element = document.querySelector(`#${id}`);
  if (element instanceof HTMLDetailsElement) {
    element.open = true;
  }
}

function syncDisclosureFromHash(): void {
  const { hash } = location;
  if (hash === "#partners" || hash === "#design-partner") {
    openDisclosure(PARTNER_DISCLOSURE_ID);
  } else if (hash === "#security") {
    openDisclosure(SECURITY_DISCLOSURE_ID);
  }
}

function useLandingDisclosures(): void {
  useEffect(() => {
    syncDisclosureFromHash();
    addEventListener("hashchange", syncDisclosureFromHash);
    return () => {
      removeEventListener("hashchange", syncDisclosureFromHash);
    };
  }, []);
}

const LANDING_SYMBOL_SPRITE = (
  <svg
    aria-hidden="true"
    className="pointer-events-none absolute"
    height={0}
    width={0}
  >
    <defs>
      <symbol id="landing-mark" viewBox="0 0 32 32">
        <path d="M.5 28 13 4h6.3L6.8 28zm9.7 0 10.8-21 3.2 6.2L16.5 28zm9.7 0 5.9-11.6 6 11.6z" />
      </symbol>
      <symbol id="landing-right" viewBox="0 0 20 20">
        <path d="m7 4 6 6-6 6" />
      </symbol>
      <symbol id="landing-arrow" viewBox="0 0 20 20">
        <path d="M3 10h14m-6-6 6 6-6 6" />
      </symbol>
      <symbol id="landing-glyph" viewBox="0 0 36 36">
        <path d="m2 15 16-8 16 8-16 8zM2 20l16 8 16-8M2 25l16 8 16-8" />
        <path d="m10 11 16 8m-16 0 16-8" opacity="0.5" />
      </symbol>
      <symbol id="landing-grid" viewBox="0 0 200 100">
        <path d="M0 50 100 0l100 50-100 50z" />
        <path
          d="M10 45l100 50M20 40l100 50M30 35l100 50M40 30l100 50M50 25l100 50M60 20l100 50M70 15l100 50M80 10l100 50M90 5l100 50M10 55 110 5M20 60 120 10M30 65 130 15M40 70 140 20M50 75 150 25M60 80 160 30M70 85 170 35M80 90 180 40M90 95 190 45"
          opacity="0.35"
        />
      </symbol>
      <symbol id="landing-plate" viewBox="0 0 200 108">
        <path d="M0 50 100 0l100 50-100 50zM0 50v8l100 50 100-50v-8m-100 50v8" />
      </symbol>
      <symbol id="landing-cube" viewBox="0 0 60 64">
        <path d="m0 16 30-15 30 15-30 15zM0 16v32l30 15 30-15V16M30 31v32" />
        <path
          d="m0 48 30-15 30 15M30 1v32"
          opacity="0.35"
          strokeDasharray="2 3"
        />
      </symbol>
      <symbol id="landing-ok" viewBox="0 0 24 24">
        <circle cx="12" cy="12" r="9.5" />
        <path d="m7.5 12 3 3 6-6" />
      </symbol>
      <symbol id="landing-alert" viewBox="0 0 24 24">
        <circle cx="12" cy="12" r="9.5" />
        <path d="M12 7v6m0 3.5v.1" />
      </symbol>
      <symbol id="landing-restore" viewBox="0 0 24 24">
        <path d="M4 4v6h6M4 10a8.5 8.5 0 1 1 7 7" />
      </symbol>
      <symbol id="landing-lock" viewBox="0 0 24 24">
        <rect height="12" rx="2.5" width="16" x="4" y="10" />
        <path d="M7 10V7a5 5 0 0 1 10 0v3m-5 5v2" />
      </symbol>
    </defs>
  </svg>
);

function WaitlistFallback(props: Readonly<{ privacyContactEmail: string }>) {
  return (
    <div className="min-h-[18rem]">
      <div className="text-actalog-quiet text-landing-small hidden space-y-3 noscript:block">
        <p>Enable JavaScript to send this form.</p>
        <p>
          We store your email and optional tool name only for this notice. We do
          not sell this data. We keep it until you request deletion. For
          removal, email{" "}
          <a
            className="landing-inline-link"
            href={`mailto:${props.privacyContactEmail}`}
          >
            {props.privacyContactEmail}
          </a>
          .
        </p>
      </div>
    </div>
  );
}

function DesignPartnerFallback(
  props: Readonly<{ privacyContactEmail: string }>,
) {
  return (
    <div className="min-h-[28rem]">
      <div className="text-actalog-quiet text-landing-small hidden space-y-3 pb-6 noscript:block">
        <p>Enable JavaScript to send this form.</p>
        <p>
          We store your email, tool name and incident description only to run
          the design-partner program. We do not sell this data. We keep it until
          you request deletion. For removal, email{" "}
          <a
            className="landing-inline-link"
            href={`mailto:${props.privacyContactEmail}`}
          >
            {props.privacyContactEmail}
          </a>
          .
        </p>
      </div>
    </div>
  );
}

export function LandingPage(props: Readonly<Omit<LandingPageData, "siteUrl">>) {
  useLandingDisclosures();

  return (
    <div className="landing min-h-dvh" id="top">
      <Suspense fallback={null}>
        <LandingAnalyticsRuntime />
      </Suspense>
      <a
        className="landing-skip-link landing-focusable bg-actalog-surface rounded-[6px] px-3 py-2 text-[length:0.875rem] leading-[1.43] font-medium"
        href="#main"
      >
        Skip to content
      </a>
      {LANDING_SYMBOL_SPRITE}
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
              Check agent actions before they run.
            </h1>
            <p className="max-w-[68ch] text-[length:1.125rem] leading-[1.5] md:text-[length:1.25rem]">
              We&apos;re building validation for the AI agents teams already
              run. Before an agent acts, the plan is to check two things: does
              the action match your task, and is it likely to get the result you
              need? The goal is to reduce the risk when you hand an agent
              destructive or irreversible work without watching each step. The
              signed log would record what happened. If something still goes
              wrong, undo is Actalog&apos;s planned safety net for the actions
              it can reverse.
            </p>
            <p className="text-actalog-text-secondary max-w-[68ch] text-[length:0.875rem] leading-[1.43]">
              Early stage: validation and undo are in design. We are looking for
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
              {PAGE_UPDATE_NOTICE}
            </p>
          </div>
          <div className="min-h-[20rem] min-w-0 lg:col-span-5">
            <ProposedTerminal />
          </div>
        </section>
        <LandingStory />
        <LandingAudience />
        <LandingComparison />
        <LandingLimits />
        <LandingAbout />
        <section
          aria-labelledby="waitlist-heading"
          data-landing-section="cta"
          id="waitlist"
        >
          <div className="landing-shell" data-layout="signup" id="cta">
            <div>
              <div>
                <svg aria-hidden="true" viewBox="0 0 36 36">
                  <use href="#landing-glyph" />
                </svg>
                <h2 id="waitlist-heading">
                  Get notified when it works with your stack
                </h2>
              </div>
              <p>
                Tell us which agent you use, or leave the second field blank.
              </p>
            </div>
            <div>
              <Suspense
                fallback={
                  <WaitlistFallback
                    privacyContactEmail={props.privacyContactEmail}
                  />
                }
              >
                <WaitlistForm privacyContactEmail={props.privacyContactEmail} />
              </Suspense>
              <details id={PARTNER_DISCLOSURE_ID}>
                <summary>Apply as a design partner</summary>
                <h3 id="design-partner-heading">Help shape it</h3>
                <p>
                  Tell us about an agent mistake that cost you time. We’ll use
                  your experience to decide what to build.
                </p>
                <Suspense
                  fallback={
                    <DesignPartnerFallback
                      privacyContactEmail={props.privacyContactEmail}
                    />
                  }
                >
                  <DesignPartnerForm
                    privacyContactEmail={props.privacyContactEmail}
                  />
                </Suspense>
              </details>
            </div>
          </div>
        </section>
      </main>
      <footer className="landing-shell" data-layout="footer">
        <a href="#top">
          <svg aria-hidden="true" viewBox="0 0 32 32">
            <use href="#landing-mark" />
          </svg>
          Actalog
        </a>
        <a href="#coverage">Recovery</a>
        <a
          href="#security"
          onClick={() => {
            openDisclosure(SECURITY_DISCLOSURE_ID);
          }}
        >
          Snapshot storage and limits
        </a>
      </footer>
    </div>
  );
}

const LandingAnalyticsRuntime = lazy(async () => {
  const module =
    await import("#/domains/landing/landing-analytics-runtime.mod");
  return { default: module.LandingAnalyticsRuntime };
});
