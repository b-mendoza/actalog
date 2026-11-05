import {
  COVERAGE_LINK_LABEL,
  PAGE_UPDATED_DATETIME,
  PAGE_UPDATED_LABEL,
  readPrimaryCtaHref,
  readPrimaryCtaLabel,
  SECONDARY_CTA_LABEL,
} from "#/domains/landing/landing-labels.mod";
import { ProposedTerminal } from "#/domains/landing/proposed-terminal.mod";

export function LandingHero(props: Readonly<{ contactUrl: string }>) {
  return (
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
          We&apos;re building undo for the AI coding agents teams already run:
          snapshot before a risky action, roll it back when it goes wrong, and
          keep a signed log of what happened.
        </p>
        <p className="text-actalog-text-secondary max-w-[68ch] text-[length:0.875rem] leading-[1.43]">
          Early stage: the undo layer is in design. We are looking for design
          partners.
        </p>
        <div className="flex flex-wrap items-center gap-4">
          <a
            className="landing-focusable bg-actalog-accent text-actalog-primary-fg inline-flex min-h-11 min-w-11 items-center justify-center rounded-[6px] px-5 text-[length:0.875rem] leading-[1.43] font-medium"
            data-landing-cta="primary_design_partner"
            data-landing-cta-location="hero"
            href={readPrimaryCtaHref(props.contactUrl)}
            rel="noreferrer"
          >
            {readPrimaryCtaLabel(props.contactUrl)}
          </a>
          <a
            className="landing-focusable landing-inline-link inline-flex min-h-6 items-center text-[length:0.875rem] leading-[1.43] font-medium"
            data-landing-cta="secondary_waitlist"
            data-landing-cta-location="hero"
            href="#waitlist"
          >
            {SECONDARY_CTA_LABEL}
          </a>
        </div>
        <p className="text-actalog-text-secondary max-w-[68ch] text-[length:0.875rem] leading-[1.43]">
          <a className="landing-focusable landing-inline-link" href="#coverage">
            {COVERAGE_LINK_LABEL}
          </a>
          .
        </p>
        <p className="text-actalog-text-secondary text-[length:0.875rem] leading-[1.43]">
          <time dateTime={PAGE_UPDATED_DATETIME}>{PAGE_UPDATED_LABEL}</time>
        </p>
      </div>
      <div className="min-h-[20rem] min-w-0 lg:col-span-5">
        <ProposedTerminal />
      </div>
    </section>
  );
}
