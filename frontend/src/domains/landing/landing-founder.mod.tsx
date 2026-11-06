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
        Bryan Mendoza
      </p>
      <ul className="mt-4 flex flex-wrap items-center gap-4">
        <li>
          <a
            className="landing-focusable landing-inline-link inline-flex min-h-6 items-center text-[length:0.875rem] leading-[1.43]"
            data-landing-outbound="founder_x"
            data-landing-outbound-location="founder"
            href="https://x.com/beMendoza_"
            rel="noreferrer"
          >
            Bryan on X
          </a>
        </li>
        <li>
          <a
            className="landing-focusable landing-inline-link inline-flex min-h-6 items-center text-[length:0.875rem] leading-[1.43]"
            data-landing-outbound="founder_linkedin"
            data-landing-outbound-location="founder"
            href="https://linkedin.com/in/bemendoza"
            rel="noreferrer"
          >
            Bryan on LinkedIn
          </a>
        </li>
      </ul>
    </section>
  );
}
