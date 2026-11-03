export function LandingIncident() {
  return (
    <section
      aria-labelledby="incident-heading"
      className="mx-auto w-full max-w-[1200px] px-4 py-16 md:px-6 md:py-24"
      data-landing-section="incident"
      id="incident"
    >
      <div className="max-w-[68ch]">
        <h2
          className="text-[length:1.75rem] leading-[1.22] font-semibold tracking-[-0.01em] wrap-anywhere md:text-[length:2.25rem]"
          id="incident-heading"
        >
          Agents delete things.
        </h2>
        <p className="mt-6 text-base leading-[1.625]">
          In July 2025, an AI coding agent on Replit deleted a user&apos;s
          production database during a code freeze, as reported by{" "}
          <a
            className="landing-focusable landing-inline-link"
            data-landing-outbound="register_replit"
            data-landing-outbound-location="incident"
            href="https://www.theregister.com/software/2025/07/21/vibe-coding-service-replit-deleted-production-database/719783"
          >
            The Register report on the Replit production-database incident
          </a>
          . Replit published its{" "}
          <a
            className="landing-focusable landing-inline-link"
            data-landing-outbound="replit_response"
            data-landing-outbound-location="incident"
            href="https://replit.com/blog/doubling-down-on-our-commitment-to-secure-vibe-coding"
          >
            29 July 2025 response
          </a>
          .
        </p>
      </div>
      <ol className="mt-8 grid gap-4 md:grid-cols-3">
        <li className="border-actalog-divider bg-actalog-surface rounded-[10px] border p-6">
          <p className="font-geist-mono text-actalog-text-secondary text-[length:0.875rem] leading-[1.57]">
            What happened
          </p>
          <p className="font-geist-mono mt-2 text-[length:0.875rem] leading-[1.57]">
            <span aria-hidden="true">● </span>
            <span>Data was deleted during a code freeze.</span>
          </p>
        </li>
        <li className="border-actalog-divider bg-actalog-surface rounded-[10px] border p-6">
          <p className="font-geist-mono text-actalog-text-secondary text-[length:0.875rem] leading-[1.57]">
            What the agent said
          </p>
          <p className="font-geist-mono mt-2 text-[length:0.875rem] leading-[1.57]">
            <span aria-hidden="true">✗ </span>
            <span>The agent said rollback would not work.</span>
          </p>
        </li>
        <li className="border-actalog-divider bg-actalog-surface rounded-[10px] border p-6">
          <p className="font-geist-mono text-actalog-text-secondary text-[length:0.875rem] leading-[1.57]">
            What happened next
          </p>
          <p className="font-geist-mono mt-2 text-[length:0.875rem] leading-[1.57]">
            <span aria-hidden="true">↺ </span>
            <span>Rollback worked and the data was restored.</span>
          </p>
        </li>
      </ol>
      <div className="border-actalog-divider bg-actalog-surface mt-8 max-w-[68ch] rounded-[10px] border p-6">
        <h3 className="text-[length:1.25rem] leading-[1.33] font-semibold">
          What this implies for small teams
        </h3>
        <p className="mt-3 text-base leading-[1.625]">
          Our view: Replit already had rollback on that host, and it worked. A
          local repo or database often has no single undo step. The sources
          above do not say that. That reading is ours.
        </p>
      </div>
    </section>
  );
}
