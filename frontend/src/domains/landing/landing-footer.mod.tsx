import {
  COVERAGE_LINK_LABEL,
  FOOTER_STATUS,
  PAGE_UPDATED_DATETIME,
  PAGE_UPDATED_LABEL,
  SECURITY_NAV_LABEL,
} from "#/domains/landing/landing-labels.mod";

export function LandingFooter() {
  return (
    <footer className="border-actalog-divider border-t">
      <div className="mx-auto flex w-full max-w-[1200px] flex-wrap items-center justify-between gap-4 px-4 py-8 md:px-6">
        <p className="text-actalog-text-secondary text-[length:0.875rem] leading-[1.43]">
          {FOOTER_STATUS}{" "}
          <time dateTime={PAGE_UPDATED_DATETIME}>{PAGE_UPDATED_LABEL}</time>.
        </p>
        <nav aria-label="Footer">
          <ul className="flex flex-wrap items-center gap-4">
            <li>
              <a
                className="landing-focusable inline-flex min-h-6 items-center text-[length:0.875rem] leading-[1.43]"
                href="#coverage"
              >
                {COVERAGE_LINK_LABEL}
              </a>
            </li>
            <li>
              <a
                className="landing-focusable inline-flex min-h-6 items-center text-[length:0.875rem] leading-[1.43]"
                href="#security"
              >
                {SECURITY_NAV_LABEL}
              </a>
            </li>
          </ul>
        </nav>
      </div>
    </footer>
  );
}
