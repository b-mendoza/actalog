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
            The plan is local snapshots on your machine. The default path is not
            decided yet.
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
            Snapshotting will add time to each risky action. There is no public
            number yet.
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
  );
}
