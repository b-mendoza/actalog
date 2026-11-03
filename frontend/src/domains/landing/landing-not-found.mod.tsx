import {
  MAIN_ELEMENT_ID,
  MAIN_TAB_INDEX,
  NOT_FOUND_HEADING,
  PRODUCT_NAME,
} from "#/domains/landing/landing-labels.mod";

export function LandingNotFound() {
  return (
    <div className="landing min-h-dvh">
      <main
        aria-labelledby="not-found-heading"
        className="mx-auto flex w-full max-w-[680px] flex-col gap-6 px-4 py-16 md:px-6 md:py-24"
        id={MAIN_ELEMENT_ID}
        tabIndex={MAIN_TAB_INDEX}
      >
        <h1
          className="text-[length:2.25rem] leading-[1.07] font-semibold tracking-[-0.02em] wrap-anywhere"
          id="not-found-heading"
        >
          {NOT_FOUND_HEADING}
        </h1>
        <p className="max-w-[68ch] text-base leading-[1.625]">
          That URL is not part of this site.
        </p>
        <a
          className="landing-focusable landing-inline-link inline-flex min-h-6 items-center text-[length:0.875rem] leading-[1.43] font-medium"
          href="/"
        >
          Back to {PRODUCT_NAME}
        </a>
      </main>
    </div>
  );
}
