import { COVERAGE_REGION_LABEL } from "#/domains/landing/landing-labels.mod";
import { LandingScrollRegion } from "#/domains/landing/landing-scroll-region.mod";

export function LandingCoverage() {
  return (
    <section
      aria-labelledby="coverage-heading"
      className="mx-auto w-full max-w-[1200px] px-4 py-16 md:px-6 md:py-24"
      data-landing-section="coverage"
      id="coverage"
    >
      <h2
        className="text-[length:1.75rem] leading-[1.22] font-semibold tracking-[-0.01em] wrap-anywhere md:text-[length:2.25rem]"
        id="coverage-heading"
      >
        The agent should own all of this
      </h2>
      <p className="mt-6 max-w-[68ch] text-base leading-[1.625]">
        These rows are the plan. First release is in design.
      </p>
      <LandingScrollRegion label={COVERAGE_REGION_LABEL}>
        <table className="w-full min-w-[480px] border-collapse text-left text-[length:0.875rem] leading-[1.43]">
          <caption className="sr-only">
            Planned coverage for paying, sending, deleting, booking, and a
            coding start
          </caption>
          <thead>
            <tr className="border-actalog-divider border-b">
              <th className="p-3 font-medium" scope="col">
                Type of action
              </th>
              <th className="p-3 font-medium" scope="col">
                Status
              </th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-actalog-divider border-b">
              <th className="p-3 align-top font-medium" scope="row">
                Paying a bill or placing an order
              </th>
              <td className="p-3 align-top">
                Practice run first. A real payment cannot be taken back.
              </td>
            </tr>
            <tr className="border-actalog-divider border-b">
              <th className="p-3 align-top font-medium" scope="row">
                Sending a message
              </th>
              <td className="p-3 align-top">
                Practice run first. A real send cannot be unsent.
              </td>
            </tr>
            <tr className="border-actalog-divider border-b">
              <th className="p-3 align-top font-medium" scope="row">
                Deleting files
              </th>
              <td className="p-3 align-top">
                Practice run first. We help you recover what we can.
              </td>
            </tr>
            <tr className="border-actalog-divider border-b">
              <th className="p-3 align-top font-medium" scope="row">
                Booking a place or a ticket
              </th>
              <td className="p-3 align-top">Practice run first.</td>
            </tr>
            <tr>
              <th className="p-3 align-top font-medium" scope="row">
                Coding work
              </th>
              <td className="p-3 align-top">
                A starting point only. Not the whole product.
              </td>
            </tr>
          </tbody>
        </table>
      </LandingScrollRegion>
      <p className="mt-6 max-w-[68ch] text-base leading-[1.625]">
        If an action cannot be reversed, the locked record still shows that it
        happened, and why. That record is built for the job. It is not a
        checklist you write.
      </p>
      <p className="text-actalog-text-secondary mt-3 text-[length:0.875rem] leading-[1.43]">
        <time dateTime="2026-11-03">Last updated 3 November 2026</time>.
      </p>
    </section>
  );
}
