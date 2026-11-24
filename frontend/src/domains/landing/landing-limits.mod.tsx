const TABLE_TAB_INDEX = 0;

type LimitRows = ReadonlyArray<
  Readonly<{ id: string; name: string; status: string }>
>;

const DEFAULT_LIMIT_ROWS: LimitRows = [
  { id: "local_files", name: "Local files in the project", status: "Planned" },
  { id: "git_state", name: "Git state", status: "Planned" },
  {
    id: "postgres_databases",
    name: "Postgres databases on Neon or Supabase",
    status: "Planned",
  },
  {
    id: "object_storage",
    name: "Objects in S3 or Cloudflare R2",
    status: "Planned",
  },
  {
    id: "outside_effects",
    name: "Sent emails, payments, calls to external APIs",
    status: "Planned: held for approval, then logged. Not undone.",
  },
];

export function LandingLimits({
  rows = DEFAULT_LIMIT_ROWS,
}: Readonly<{ rows?: LimitRows }>) {
  return (
    <>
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
              Planned coverage for local files, git state, Postgres databases,
              S3 or Cloudflare R2 objects, and outside effects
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
                  key={row.id}
                  className="border-actalog-divider border-b last:border-b-0"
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
          If an action cannot be undone, such as a payment, the plan is to hold
          it for your approval before it runs. The signed log would then record
          it.
        </p>
        <p className="text-actalog-text-secondary mt-3 text-[length:0.875rem] leading-[1.43]">
          <time dateTime="2026-11-05">Last updated 5 November 2026</time>.
        </p>
      </section>
      <section
        aria-labelledby="security-heading"
        className="mx-auto w-full max-w-[1200px] px-4 py-16 md:px-6 md:py-24"
        data-landing-section="security"
        id="security"
      >
        <h2
          className="text-[length:1.75rem] leading-[1.22] font-semibold tracking-[-0.01em] wrap-anywhere md:text-[length:2.25rem]"
          id="security-heading"
        >
          Snapshot storage and limits
        </h2>
        <p className="mt-6 max-w-[68ch] text-base leading-[1.625]">
          This section is the planned design, not a shipped guarantee.
        </p>
        <dl className="mt-8 grid max-w-[760px] gap-6">
          <div className="border-actalog-divider bg-actalog-surface rounded-[10px] border p-6">
            <dt className="flex flex-wrap items-center gap-3 font-medium">
              <span>Where</span>
              <span className="bg-actalog-badge-rollback-bg text-actalog-badge-rollback-fg inline-flex min-h-6 items-center rounded-[6px] px-2 text-[length:0.875rem] leading-[1.43]">
                In design
              </span>
            </dt>
            <dd className="mt-3 text-base leading-[1.625]">
              The plan is local snapshots on your machine. The default path is
              not decided yet.
            </dd>
          </div>
          <div className="border-actalog-divider bg-actalog-surface rounded-[10px] border p-6">
            <dt className="flex flex-wrap items-center gap-3 font-medium">
              <span>What is excluded</span>
            </dt>
            <dd className="mt-3 text-base leading-[1.625]">
              The plan is to exclude secrets and{" "}
              <code className="font-geist-mono">.env</code> files.
            </dd>
          </div>
          <div className="border-actalog-divider bg-actalog-surface rounded-[10px] border p-6">
            <dt className="flex flex-wrap items-center gap-3 font-medium">
              <span>Encryption and signing</span>
            </dt>
            <dd className="mt-3 text-base leading-[1.625]">
              The plan is to encrypt snapshots at rest and sign the log.
            </dd>
          </div>
          <div className="border-actalog-divider bg-actalog-surface rounded-[10px] border p-6">
            <dt className="flex flex-wrap items-center gap-3 font-medium">
              <span>Retention</span>
            </dt>
            <dd className="mt-3 text-base leading-[1.625]">
              How long snapshots stay, and how you change that, is still open.
            </dd>
          </div>
          <div className="border-actalog-divider bg-actalog-surface rounded-[10px] border p-6">
            <dt className="flex flex-wrap items-center gap-3 font-medium">
              <span>Overhead</span>
              <span className="bg-actalog-badge-snapshot-bg text-actalog-snapshot inline-flex min-h-6 items-center rounded-[6px] px-2 text-[length:0.875rem] leading-[1.43]">
                Not measured
              </span>
            </dt>
            <dd className="mt-3 text-base leading-[1.625]">
              Snapshotting will add time to each risky action. There is no
              public number yet.
            </dd>
          </div>
          <div className="border-actalog-divider bg-actalog-surface rounded-[10px] border p-6">
            <dt className="flex flex-wrap items-center gap-3 font-medium">
              <span>Threat model</span>
              <span className="bg-actalog-badge-snapshot-bg text-actalog-snapshot inline-flex min-h-6 items-center rounded-[6px] px-2 text-[length:0.875rem] leading-[1.43]">
                Not written
              </span>
            </dt>
            <dd className="mt-3 text-base leading-[1.625]">
              A public threat-model document does not exist yet.
            </dd>
          </div>
        </dl>
      </section>
    </>
  );
}
