import {
  FOUNDER_LINKEDIN_HREF,
  FOUNDER_LINKEDIN_LABEL,
  FOUNDER_NAME,
  FOUNDER_X_HREF,
  FOUNDER_X_LABEL,
} from "#/domains/landing/landing-labels.mod";

export function LandingFounder() {
  return (
    <section
      aria-labelledby="founder-heading"
      className="mx-auto w-full max-w-[1200px] px-4 py-16 md:px-6 md:py-24"
      data-landing-section="founder"
      id="founder"
    >
      <h2
        className="text-[length:1.75rem] leading-[1.22] font-semibold tracking-[-0.01em] wrap-anywhere md:text-[length:2.25rem]"
        id="founder-heading"
      >
        Who&apos;s behind this
      </h2>
      <p className="mt-6 max-w-[68ch] text-base leading-[1.625]">
        {FOUNDER_NAME}
      </p>
      <ul className="mt-4 flex flex-wrap items-center gap-4">
        <li>
          <a
            className="landing-focusable landing-inline-link inline-flex min-h-6 items-center text-[length:0.875rem] leading-[1.43]"
            data-landing-outbound="founder_x"
            data-landing-outbound-location="founder"
            href={FOUNDER_X_HREF}
            rel="noreferrer"
          >
            {FOUNDER_X_LABEL}
          </a>
        </li>
        <li>
          <a
            className="landing-focusable landing-inline-link inline-flex min-h-6 items-center text-[length:0.875rem] leading-[1.43]"
            data-landing-outbound="founder_linkedin"
            data-landing-outbound-location="founder"
            href={FOUNDER_LINKEDIN_HREF}
            rel="noreferrer"
          >
            {FOUNDER_LINKEDIN_LABEL}
          </a>
        </li>
      </ul>
    </section>
  );
}
