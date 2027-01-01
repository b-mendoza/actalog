import { lazy, Loading } from "solid-js";

import { LandingAbout } from "#/domains/landing/landing-about.mod";
import { LandingAudience } from "#/domains/landing/landing-audience.mod";
import { LandingComparison } from "#/domains/landing/landing-comparison.mod";
import { LandingLimits } from "#/domains/landing/landing-limits.mod";
import type { LandingPageData } from "#/domains/landing/landing-page-data.mod.server";
import { LandingStory } from "#/domains/landing/landing-story.mod";
import { LandingThemeToggle } from "#/domains/landing/landing-theme-toggle.mod";
import { ProposedTerminal } from "#/domains/landing/proposed-terminal.mod";

const DesignPartnerForm = lazy(
  async () => import("#/domains/landing/design-partner-form.mod"),
  { export: "DesignPartnerForm" },
);
const WaitlistForm = lazy(
  async () => import("#/domains/landing/waitlist-form.mod"),
  { export: "WaitlistForm" },
);

const PageUpdateNotice = () => (
  <time datetime="2026-11-01">Last updated 1 November 2026</time>
);

export function LandingPage(props: Readonly<Omit<LandingPageData, "siteUrl">>) {
  return (
    <div class="landing min-h-dvh">
      <Loading fallback={null}>
        <LandingAnalyticsRuntime />
      </Loading>
      <a
        class="landing-skip-link landing-focusable bg-actalog-surface rounded-[6px] px-3 py-2 text-[length:0.875rem] leading-[1.43] font-medium"
        href="#main"
      >
        Skip to content
      </a>
      <header class="border-actalog-divider border-b">
        <div class="mx-auto flex w-full max-w-[1200px] flex-col gap-4 px-4 py-4 md:flex-row md:items-center md:px-6">
          <a
            aria-label="Actalog home"
            class="landing-focusable text-base leading-[1.625] font-semibold"
            href="/"
          >
            Actalog
          </a>
          <nav aria-label="Primary" class="w-full md:flex-1">
            <ul class="flex flex-wrap items-center gap-x-4 gap-y-2">
              <li>
                <a
                  class="landing-focusable inline-flex min-h-6 items-center text-[length:0.875rem] leading-[1.43]"
                  href="#how-it-works"
                >
                  How it works
                </a>
              </li>
              <li>
                <a
                  class="landing-focusable inline-flex min-h-6 items-center text-[length:0.875rem] leading-[1.43]"
                  href="#coverage"
                >
                  Coverage
                </a>
              </li>
              <li>
                <a
                  class="landing-focusable inline-flex min-h-6 items-center text-[length:0.875rem] leading-[1.43]"
                  data-landing-cta="secondary_waitlist"
                  data-landing-cta-location="header"
                  href="#waitlist"
                >
                  Join the waitlist
                </a>
              </li>
            </ul>
          </nav>
          <div class="flex items-center gap-3">
            <LandingThemeToggle />
            <a
              class="landing-focusable bg-actalog-accent text-actalog-primary-fg inline-flex min-h-11 min-w-11 items-center justify-center rounded-[6px] px-5 text-[length:0.875rem] leading-[1.43] font-medium"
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
      <main class="landing" id="main" tabindex={-1}>
        <section
          aria-labelledby="hero-heading"
          class="mx-auto grid w-full max-w-[1200px] grid-cols-1 items-center gap-8 px-4 py-16 md:px-6 md:py-24 lg:grid-cols-12"
          data-landing-section="hero"
        >
          <div class="flex max-w-[760px] min-w-0 flex-col gap-6 lg:col-span-7">
            <h1
              class="min-h-[4.8rem] text-[length:2.25rem] leading-[1.07] font-semibold tracking-[-0.02em] wrap-anywhere md:min-h-[7.5rem] md:text-[length:3.5rem]"
              id="hero-heading"
            >
              Check agent actions before they run.
            </h1>
            <p class="max-w-[68ch] text-[length:1.125rem] leading-[1.5] md:text-[length:1.25rem]">
              We&apos;re building validation for the AI agents teams already
              run. Before an agent acts, the plan is to check two things: does
              the action match your task, and is it likely to get the result you
              need? The goal is to reduce the risk when you hand an agent
              destructive or irreversible work without watching each step. The
              signed log would record what happened. If something still goes
              wrong, undo is Actalog&apos;s planned safety net for the actions
              it can reverse.
            </p>
            <p class="text-actalog-text-secondary max-w-[68ch] text-[length:0.875rem] leading-[1.43]">
              Early stage: validation and undo are in design. We are looking for
              design partners.
            </p>
            <div class="flex flex-wrap items-center gap-4">
              <a
                class="landing-focusable bg-actalog-accent text-actalog-primary-fg inline-flex min-h-11 min-w-11 items-center justify-center rounded-[6px] px-5 text-[length:0.875rem] leading-[1.43] font-medium"
                data-landing-cta="primary_design_partner"
                data-landing-cta-location="hero"
                href={props.contactUrl}
                rel="noreferrer"
              >
                Talk about your last incident
              </a>
              <a
                class="landing-focusable landing-inline-link inline-flex min-h-6 items-center text-[length:0.875rem] leading-[1.43] font-medium"
                data-landing-cta="secondary_waitlist"
                data-landing-cta-location="hero"
                href="#waitlist"
              >
                Join the waitlist
              </a>
            </div>
            <p class="text-actalog-text-secondary max-w-[68ch] text-[length:0.875rem] leading-[1.43]">
              <a class="landing-focusable landing-inline-link" href="#coverage">
                Read what it cannot undo
              </a>
              .
            </p>
            <p class="text-actalog-text-secondary text-[length:0.875rem] leading-[1.43]">
              <PageUpdateNotice />
            </p>
          </div>
          <div class="min-h-[20rem] min-w-0 lg:col-span-5">
            <ProposedTerminal />
          </div>
        </section>
        <LandingStory />
        <LandingAudience />
        <LandingComparison />
        <LandingLimits />
        <LandingAbout />
        <section
          aria-labelledby="cta-heading"
          class="mx-auto flex w-full max-w-[1200px] flex-col gap-12 px-4 py-16 md:px-6 md:py-24"
          data-landing-section="cta"
          id="cta"
        >
          <h2 class="sr-only" id="cta-heading">
            Design partner and waitlist
          </h2>
          <Loading fallback={<div aria-hidden="true" class="min-h-[48rem]" />}>
            <DesignPartnerForm
              privacyContactEmail={props.privacyContactEmail}
            />
          </Loading>
          <Loading fallback={<div aria-hidden="true" class="min-h-[32rem]" />}>
            <WaitlistForm privacyContactEmail={props.privacyContactEmail} />
          </Loading>
        </section>
      </main>
      <footer class="border-actalog-divider border-t">
        <div class="mx-auto flex w-full max-w-[1200px] flex-wrap items-center justify-between gap-4 px-4 py-8 md:px-6">
          <p class="text-actalog-text-secondary text-[length:0.875rem] leading-[1.43]">
            Actalog is early stage. <PageUpdateNotice />.
          </p>
          <nav aria-label="Footer">
            <ul class="flex flex-wrap items-center gap-4">
              <li>
                <a
                  class="landing-focusable inline-flex min-h-6 items-center text-[length:0.875rem] leading-[1.43]"
                  href="#coverage"
                >
                  Read what it cannot undo
                </a>
              </li>
              <li>
                <a
                  class="landing-focusable inline-flex min-h-6 items-center text-[length:0.875rem] leading-[1.43]"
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

const LandingAnalyticsRuntime = lazy(
  async () => import("#/domains/landing/landing-analytics-runtime.mod"),
  { export: "LandingAnalyticsRuntime" },
);
