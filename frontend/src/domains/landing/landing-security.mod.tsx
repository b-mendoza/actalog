import { SECURITY_NAV_LABEL } from "#/domains/landing/landing-labels.mod";

export function LandingSecurity() {
  return (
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
        {SECURITY_NAV_LABEL}
      </h2>
      <p className="mt-6 max-w-[68ch] text-base leading-[1.625]">
        This section is the plan, not a shipped promise.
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
            The plan is to keep practice copies on your own computer. The exact
            place is not decided yet.
          </dd>
        </div>
        <div className="border-actalog-divider bg-actalog-surface rounded-[10px] border p-6">
          <dt className="flex flex-wrap items-center gap-3 font-medium">
            <span>What we leave out</span>
          </dt>
          <dd className="mt-3 text-base leading-[1.625]">
            The plan is to leave out passwords and secret keys.
          </dd>
        </div>
        <div className="border-actalog-divider bg-actalog-surface rounded-[10px] border p-6">
          <dt className="flex flex-wrap items-center gap-3 font-medium">
            <span>Locks</span>
          </dt>
          <dd className="mt-3 text-base leading-[1.625]">
            The plan is to lock stored copies so other people cannot read them,
            and to mark the record so it cannot be quietly changed.
          </dd>
        </div>
        <div className="border-actalog-divider bg-actalog-surface rounded-[10px] border p-6">
          <dt className="flex flex-wrap items-center gap-3 font-medium">
            <span>How long we keep them</span>
          </dt>
          <dd className="mt-3 text-base leading-[1.625]">
            How long copies stay, and how you change that, is still open.
          </dd>
        </div>
        <div className="border-actalog-divider bg-actalog-surface rounded-[10px] border p-6">
          <dt className="flex flex-wrap items-center gap-3 font-medium">
            <span>Extra time</span>
            <span className="bg-actalog-badge-snapshot-bg text-actalog-snapshot inline-flex min-h-6 items-center rounded-[6px] px-2 text-[length:0.875rem] leading-[1.43]">
              Not measured
            </span>
          </dt>
          <dd className="mt-3 text-base leading-[1.625]">
            A practice run will add time. There is no public number yet.
          </dd>
        </div>
        <div className="border-actalog-divider bg-actalog-surface rounded-[10px] border p-6">
          <dt className="flex flex-wrap items-center gap-3 font-medium">
            <span>Who can attack this</span>
            <span className="bg-actalog-badge-snapshot-bg text-actalog-snapshot inline-flex min-h-6 items-center rounded-[6px] px-2 text-[length:0.875rem] leading-[1.43]">
              Not written
            </span>
          </dt>
          <dd className="mt-3 text-base leading-[1.625]">
            A public write-up does not exist yet.
          </dd>
        </div>
      </dl>
    </section>
  );
}
