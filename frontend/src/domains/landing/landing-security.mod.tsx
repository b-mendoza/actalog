export function LandingSecurity() {
  const entries = [
    {
      name: "Where",
      heading: (
        <>
          <span>Where</span>
          <span className="bg-actalog-badge-rollback-bg text-actalog-badge-rollback-fg inline-flex min-h-6 items-center rounded-[6px] px-2 text-[length:0.875rem] leading-[1.43]">
            In design
          </span>
        </>
      ),
      description:
        "The plan is local snapshots on your machine. The default path is not decided yet.",
    },
    {
      name: "What is excluded",
      heading: <span>What is excluded</span>,
      description: (
        <>
          The plan is to exclude secrets and{" "}
          <code className="font-geist-mono">.env</code> files.
        </>
      ),
    },
    {
      name: "Encryption and signing",
      heading: <span>Encryption and signing</span>,
      description: "The plan is to encrypt snapshots at rest and sign the log.",
    },
    {
      name: "Retention",
      heading: <span>Retention</span>,
      description:
        "How long snapshots stay, and how you change that, is still open.",
    },
    {
      name: "Overhead",
      heading: (
        <>
          <span>Overhead</span>
          <span className="bg-actalog-badge-snapshot-bg text-actalog-snapshot inline-flex min-h-6 items-center rounded-[6px] px-2 text-[length:0.875rem] leading-[1.43]">
            Not measured
          </span>
        </>
      ),
      description:
        "Snapshotting will add time to each risky action. There is no public number yet.",
    },
    {
      name: "Threat model",
      heading: (
        <>
          <span>Threat model</span>
          <span className="bg-actalog-badge-snapshot-bg text-actalog-snapshot inline-flex min-h-6 items-center rounded-[6px] px-2 text-[length:0.875rem] leading-[1.43]">
            Not written
          </span>
        </>
      ),
      description: "A public threat-model document does not exist yet.",
    },
  ];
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
        Snapshot storage and limits
      </h2>
      <p className="mt-6 max-w-[68ch] text-base leading-[1.625]">
        This section is the planned design, not a shipped guarantee.
      </p>
      <dl className="mt-8 grid max-w-[760px] gap-6">
        {entries.map((entry) => (
          <div
            key={entry.name}
            className="border-actalog-divider bg-actalog-surface rounded-[10px] border p-6"
          >
            <dt className="flex flex-wrap items-center gap-3 font-medium">
              {entry.heading}
            </dt>
            <dd className="mt-3 text-base leading-[1.625]">
              {entry.description}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
