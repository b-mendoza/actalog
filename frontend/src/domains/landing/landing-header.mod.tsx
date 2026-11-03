import {
  COVERAGE_NAV_LABEL,
  HOME_LINK_LABEL,
  HOW_IT_WORKS_NAV_LABEL,
  PRIMARY_NAV_LABEL,
  PRODUCT_NAME,
  readPrimaryCtaHref,
  readPrimaryCtaLabel,
  SECONDARY_CTA_LABEL,
} from "#/domains/landing/landing-labels.mod";
import { LandingThemeToggle } from "#/domains/landing/landing-theme-toggle.mod";

export function LandingHeader(props: Readonly<{ contactUrl: string }>) {
  return (
    <header className="border-actalog-divider border-b">
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-4 px-4 py-4 md:flex-row md:items-center md:px-6">
        <a
          aria-label={HOME_LINK_LABEL}
          className="landing-focusable text-base leading-[1.625] font-semibold"
          href="/"
        >
          {PRODUCT_NAME}
        </a>
        <nav aria-label={PRIMARY_NAV_LABEL} className="w-full md:flex-1">
          <ul className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <li>
              <a
                className="landing-focusable inline-flex min-h-6 items-center text-[length:0.875rem] leading-[1.43]"
                href="#how-it-works"
              >
                {HOW_IT_WORKS_NAV_LABEL}
              </a>
            </li>
            <li>
              <a
                className="landing-focusable inline-flex min-h-6 items-center text-[length:0.875rem] leading-[1.43]"
                href="#coverage"
              >
                {COVERAGE_NAV_LABEL}
              </a>
            </li>
            <li>
              <a
                className="landing-focusable inline-flex min-h-6 items-center text-[length:0.875rem] leading-[1.43]"
                data-landing-cta="secondary_waitlist"
                data-landing-cta-location="header"
                href="#waitlist"
              >
                {SECONDARY_CTA_LABEL}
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
            href={readPrimaryCtaHref(props.contactUrl)}
            rel="noreferrer"
          >
            {readPrimaryCtaLabel(props.contactUrl)}
          </a>
        </div>
      </div>
    </header>
  );
}
