import { For } from "solid-js";

const TABLE_TAB_INDEX = 0;

const LIMIT_ROWS = [
  { name: "Local files in the project", status: "Planned" },
  { name: "Git state", status: "Planned" },
  {
    name: "Postgres databases on Neon or Supabase",
    status: "Planned",
  },
  {
    name: "Objects in S3 or Cloudflare R2",
    status: "Planned",
  },
  {
    name: "Sent emails, payments, calls to external APIs",
    status: "Planned: held for approval, then logged. Not undone.",
  },
];

export function LandingLimits() {
  return (
    <>
      <section
        aria-labelledby="coverage-heading"
        class="mx-auto w-full max-w-[1200px] px-4 py-16 md:px-6 md:py-24"
        data-landing-section="coverage"
        id="coverage"
      >
        <h2
          class="text-[length:1.75rem] leading-[1.22] font-semibold tracking-[-0.01em] wrap-anywhere md:text-[length:2.25rem]"
          id="coverage-heading"
        >
          What Actalog can and can&apos;t undo
        </h2>
        <p class="mt-6 max-w-[68ch] text-base leading-[1.625]">
          These are planned targets for the first release.
        </p>
        <section
          aria-label="Coverage matrix"
          class="landing-focusable mt-8 overflow-x-auto"
          tabindex={TABLE_TAB_INDEX}
        >
          <table class="w-full min-w-[480px] border-collapse text-left text-[length:0.875rem] leading-[1.43]">
            <caption class="sr-only">
              Planned coverage for local files, git state, Postgres databases,
              S3 or Cloudflare R2 objects, and outside effects
            </caption>
            <thead>
              <tr class="border-actalog-divider border-b">
                <th class="p-3 font-medium" scope="col">
                  Type of action
                </th>
                <th class="p-3 font-medium" scope="col">
                  Status
                </th>
              </tr>
            </thead>
            <tbody>
              <For each={LIMIT_ROWS}>
                {(row) => (
                  <tr class="border-actalog-divider border-b last:border-b-0">
                    <th class="p-3 align-top font-medium" scope="row">
                      {row.name}
                    </th>
                    <td class="p-3 align-top">{row.status}</td>
                  </tr>
                )}
              </For>
            </tbody>
          </table>
        </section>
        <p class="mt-6 max-w-[68ch] text-base leading-[1.625]">
          A database restore can lose data and cause downtime.
        </p>
        <p class="mt-3 max-w-[68ch] text-base leading-[1.625]">
          If an action cannot be undone, such as a payment, the plan is to hold
          it for your approval before it runs. The signed log would then record
          it.
        </p>
        <p class="text-actalog-text-secondary mt-3 text-[length:0.875rem] leading-[1.43]">
          <time datetime="2026-11-05">Last updated 5 November 2026</time>.
        </p>
      </section>
      <section
        aria-labelledby="security-heading"
        class="mx-auto w-full max-w-[1200px] px-4 py-16 md:px-6 md:py-24"
        data-landing-section="security"
        id="security"
      >
        <h2
          class="text-[length:1.75rem] leading-[1.22] font-semibold tracking-[-0.01em] wrap-anywhere md:text-[length:2.25rem]"
          id="security-heading"
        >
          Snapshot storage and limits
        </h2>
        <p class="mt-6 max-w-[68ch] text-base leading-[1.625]">
          This section is the planned design, not a shipped guarantee.
        </p>
        <dl class="mt-8 grid max-w-[760px] gap-6">
          <div class="border-actalog-divider bg-actalog-surface rounded-[10px] border p-6">
            <dt class="flex flex-wrap items-center gap-3 font-medium">
              <span>Where</span>
              <span class="bg-actalog-badge-rollback-bg text-actalog-badge-rollback-fg inline-flex min-h-6 items-center rounded-[6px] px-2 text-[length:0.875rem] leading-[1.43]">
                In design
              </span>
            </dt>
            <dd class="mt-3 text-base leading-[1.625]">
              The plan is local snapshots on your machine. The default path is
              not decided yet.
            </dd>
          </div>
          <div class="border-actalog-divider bg-actalog-surface rounded-[10px] border p-6">
            <dt class="flex flex-wrap items-center gap-3 font-medium">
              <span>What is excluded</span>
            </dt>
            <dd class="mt-3 text-base leading-[1.625]">
              The plan is to exclude secrets and{" "}
              <code class="font-geist-mono">.env</code> files.
            </dd>
          </div>
          <div class="border-actalog-divider bg-actalog-surface rounded-[10px] border p-6">
            <dt class="flex flex-wrap items-center gap-3 font-medium">
              <span>Encryption and signing</span>
            </dt>
            <dd class="mt-3 text-base leading-[1.625]">
              The plan is to encrypt snapshots at rest and sign the log.
            </dd>
          </div>
          <div class="border-actalog-divider bg-actalog-surface rounded-[10px] border p-6">
            <dt class="flex flex-wrap items-center gap-3 font-medium">
              <span>Retention</span>
            </dt>
            <dd class="mt-3 text-base leading-[1.625]">
              How long snapshots stay, and how you change that, is still open.
            </dd>
          </div>
          <div class="border-actalog-divider bg-actalog-surface rounded-[10px] border p-6">
            <dt class="flex flex-wrap items-center gap-3 font-medium">
              <span>Overhead</span>
              <span class="bg-actalog-badge-snapshot-bg text-actalog-snapshot inline-flex min-h-6 items-center rounded-[6px] px-2 text-[length:0.875rem] leading-[1.43]">
                Not measured
              </span>
            </dt>
            <dd class="mt-3 text-base leading-[1.625]">
              Snapshotting will add time to each risky action. There is no
              public number yet.
            </dd>
          </div>
          <div class="border-actalog-divider bg-actalog-surface rounded-[10px] border p-6">
            <dt class="flex flex-wrap items-center gap-3 font-medium">
              <span>Threat model</span>
              <span class="bg-actalog-badge-snapshot-bg text-actalog-snapshot inline-flex min-h-6 items-center rounded-[6px] px-2 text-[length:0.875rem] leading-[1.43]">
                Not written
              </span>
            </dt>
            <dd class="mt-3 text-base leading-[1.625]">
              A public threat-model document does not exist yet.
            </dd>
          </div>
        </dl>
      </section>
    </>
  );
}
