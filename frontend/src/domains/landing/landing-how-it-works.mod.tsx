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
        This is the plan. It is not built yet.
      </p>
      <ol className="mt-8 grid gap-6 md:grid-cols-3">
        <li className="border-actalog-divider bg-actalog-surface rounded-[10px] border p-6">
          <p className="font-geist-mono text-actalog-text-secondary text-[length:0.875rem] leading-[1.57]">
            1
          </p>
          <h3 className="mt-3 text-[length:1.25rem] leading-[1.33] font-semibold wrap-anywhere md:text-[length:1.5rem]">
            A world as real as yours
          </h3>
          <p className="mt-3 text-base leading-[1.625]">
            We are building a practice copy of your bills, inbox, files, and
            bookings. Close enough to real life that a practice run means
            something.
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
            The agent pays, sends, or deletes in that practice world. Nobody
            watches. Nobody clicks approve. You let the agent finish.
          </p>
        </li>
        <li className="border-actalog-divider bg-actalog-surface rounded-[10px] border p-6">
          <p className="font-geist-mono text-actalog-text-secondary text-[length:0.875rem] leading-[1.57]">
            3
          </p>
          <h3 className="mt-3 text-[length:1.25rem] leading-[1.33] font-semibold wrap-anywhere md:text-[length:1.5rem]">
            Stop it first
          </h3>
          <p className="mt-3 text-base leading-[1.625]">
            Catching a bad payment in practice costs less than fighting a real
            one. If a real action still goes wrong, we help you get back what we
            can.
          </p>
        </li>
      </ol>
      <p className="mt-8 max-w-[68ch] text-base leading-[1.625]">
        A real email, payment, or order cannot be taken back. Those would be
        written down so you know they happened.
      </p>
    </section>
  );
}
