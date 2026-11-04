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
        What Actalog can and can&apos;t undo
      </h2>
      <p className="mt-6 max-w-[68ch] text-base leading-[1.625]">
        These rows are the planned matrix. First release scope is in design.
      </p>
      <LandingScrollRegion label={COVERAGE_REGION_LABEL}>
        <table className="w-full min-w-[480px] border-collapse text-left text-[length:0.875rem] leading-[1.43]">
          <caption className="sr-only">
            Planned coverage for files, database rows, git state, and outside
            effects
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
                Local files in the project
              </th>
              <td className="p-3 align-top">Planned</td>
            </tr>
            <tr className="border-actalog-divider border-b">
              <th className="p-3 align-top font-medium" scope="row">
                Local database rows
              </th>
              <td className="p-3 align-top">Planned</td>
            </tr>
            <tr className="border-actalog-divider border-b">
              <th className="p-3 align-top font-medium" scope="row">
                Git state
              </th>
              <td className="p-3 align-top">Planned</td>
            </tr>
            <tr>
              <th className="p-3 align-top font-medium" scope="row">
                Sent emails, payments, calls to external APIs
              </th>
              <td className="p-3 align-top">
                Planned: held for approval, then logged. Not undone.
              </td>
            </tr>
          </tbody>
        </table>
      </LandingScrollRegion>
      <p className="mt-6 max-w-[68ch] text-base leading-[1.625]">
        The first supported database is not decided yet.
      </p>
      <p className="mt-3 max-w-[68ch] text-base leading-[1.625]">
        If an action cannot be undone, such as a payment, the plan is to hold it
        for your approval before it runs. The signed log would then record it.
      </p>
      <p className="text-actalog-text-secondary mt-3 text-[length:0.875rem] leading-[1.43]">
        <time dateTime="2026-11-01">Last updated 1 November 2026</time>.
      </p>
    </section>
  );
}
