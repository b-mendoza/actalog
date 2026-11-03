export function LandingHowItWorks() {
  return (
    <section
      aria-labelledby="how-it-works-heading"
      className="mx-auto w-full max-w-[1200px] px-4 py-16 md:px-6 md:py-24"
      data-landing-section="how_it_works"
      id="how-it-works"
    >
      <h2
        className="text-[length:1.75rem] leading-[1.22] font-semibold tracking-[-0.01em] wrap-anywhere md:text-[length:2.25rem]"
        id="how-it-works-heading"
      >
        How we earn that trust
      </h2>
      <p className="mt-6 max-w-[68ch] text-base leading-[1.625]">
        This is the plan. It is not built yet. Actalog builds a new net for each
        agent and each job. The net changes when the job changes. You do not
        write rules.
      </p>
      <ol className="mt-8 grid gap-6 md:grid-cols-3">
        <li className="border-actalog-divider bg-actalog-surface rounded-[10px] border p-6">
          <p className="font-geist-mono text-actalog-text-secondary text-[length:0.875rem] leading-[1.57]">
            1
          </p>
          <h3 className="mt-3 text-[length:1.25rem] leading-[1.33] font-semibold wrap-anywhere md:text-[length:1.5rem]">
            Built for this job
          </h3>
          <p className="mt-3 text-base leading-[1.625]">
            Actalog builds a practice world, the checks, and the locked record
            for that agent and that task. Bills, inbox, files, bookings. The net
            changes when the job changes. You do not set it up.
          </p>
        </li>
        <li className="border-actalog-divider bg-actalog-surface rounded-[10px] border p-6">
          <p className="font-geist-mono text-actalog-text-secondary text-[length:0.875rem] leading-[1.57]">
            2
          </p>
          <h3 className="mt-3 text-[length:1.25rem] leading-[1.33] font-semibold wrap-anywhere md:text-[length:1.5rem]">
            The agent owns the step
          </h3>
          <p className="mt-3 text-base leading-[1.625]">
            The agent pays, sends, or deletes in that practice world. The checks
            look at what it does and why. Nobody watches. Nobody clicks approve.
            You let the agent finish.
          </p>
        </li>
        <li className="border-actalog-divider bg-actalog-surface rounded-[10px] border p-6">
          <p className="font-geist-mono text-actalog-text-secondary text-[length:0.875rem] leading-[1.57]">
            3
          </p>
          <h3 className="mt-3 text-[length:1.25rem] leading-[1.33] font-semibold wrap-anywhere md:text-[length:1.5rem]">
            Then the safety net
          </h3>
          <p className="mt-3 text-base leading-[1.625]">
            Catching a bad payment in practice costs less than fighting a real
            one. If it still goes wrong, we take it back where we can. A locked
            record shows why and how the error happened. That record is built
            for this job too.
          </p>
        </li>
      </ol>
      <p className="mt-8 max-w-[68ch] text-base leading-[1.625]">
        A real email, payment, or order cannot be taken back. The locked record
        still shows that they happened, and why.
      </p>
    </section>
  );
}
