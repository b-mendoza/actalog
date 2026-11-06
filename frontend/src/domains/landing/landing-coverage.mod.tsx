const TABLE_TAB_INDEX = 0;
const LAST_ROW_OFFSET = -1;

export function LandingCoverage() {
  const rows = [
    { name: "Local files in the project", status: "Planned" },
    { name: "Git state", status: "Planned" },
    { name: "Postgres databases on Neon or Supabase", status: "Planned" },
    { name: "Objects in S3 or Cloudflare R2", status: "Planned" },
    {
      name: "Sent emails, payments, calls to external APIs",
      status: "Planned: held for approval, then logged. Not undone.",
    },
  ];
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
        These are planned targets for the first release.
      </p>
      <section
        aria-label="Coverage matrix"
        className="landing-focusable mt-8 overflow-x-auto"
        tabIndex={TABLE_TAB_INDEX}
      >
        <table className="w-full min-w-[480px] border-collapse text-left text-[length:0.875rem] leading-[1.43]">
          <caption className="sr-only">
            Planned coverage for local files, git state, Postgres databases, S3
            or Cloudflare R2 objects, and outside effects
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
            {rows.map((row) => (
              <tr
                key={row.name}
                className={
                  row === rows.at(LAST_ROW_OFFSET)
                    ? ""
                    : "border-actalog-divider border-b"
                }
              >
                <th className="p-3 align-top font-medium" scope="row">
                  {row.name}
                </th>
                <td className="p-3 align-top">{row.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <p className="mt-6 max-w-[68ch] text-base leading-[1.625]">
        A database restore can lose data and cause downtime.
      </p>
      <p className="mt-3 max-w-[68ch] text-base leading-[1.625]">
        If an action cannot be undone, such as a payment, the plan is to hold it
        for your approval before it runs. The signed log would then record it.
      </p>
      <p className="text-actalog-text-secondary mt-3 text-[length:0.875rem] leading-[1.43]">
        <time dateTime="2026-11-05">Last updated 5 November 2026</time>.
      </p>
    </section>
  );
}
