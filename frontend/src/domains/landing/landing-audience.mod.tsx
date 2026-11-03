export function LandingAudience() {
  return (
    <section
      aria-labelledby="audience-heading"
      className="mx-auto w-full max-w-[1200px] px-4 py-16 md:px-6 md:py-24"
      data-landing-section="audience"
      id="audience"
    >
      <h2
        className="text-[length:1.75rem] leading-[1.22] font-semibold tracking-[-0.01em] wrap-anywhere md:text-[length:2.25rem]"
        id="audience-heading"
      >
        This is for people who want the agent to finish
      </h2>
      <div className="mt-8 grid gap-6 md:grid-cols-2">
        <div className="border-actalog-divider bg-actalog-surface rounded-[10px] border p-6">
          <h3 className="text-[length:1.25rem] leading-[1.33] font-semibold md:text-[length:1.5rem]">
            For you if
          </h3>
          <ul className="mt-4 flex flex-col gap-3 text-base leading-[1.625]">
            <li>
              <span aria-hidden="true">✓ </span>
              <span>
                You want an agent that pays a bill, places an order, sends a
                message, deletes files, or books a place without you in the
                chair.
              </span>
            </li>
            <li>
              <span aria-hidden="true">✓ </span>
              <span>
                You want to trust it before it touches the real thing, without
                writing rules.
              </span>
            </li>
          </ul>
        </div>
        <div className="border-actalog-divider bg-actalog-surface rounded-[10px] border p-6">
          <h3 className="text-[length:1.25rem] leading-[1.33] font-semibold md:text-[length:1.5rem]">
            Not for you if
          </h3>
          <ul className="mt-4 flex flex-col gap-3 text-base leading-[1.625]">
            <li>
              <span aria-hidden="true">✗ </span>
              <span>
                You want a person to write rules or approve every action. That
                is not what we build.
              </span>
            </li>
            <li>
              <span aria-hidden="true">✗ </span>
              <span>You want someone watching the agent all day.</span>
            </li>
            <li>
              <span aria-hidden="true">✗ </span>
              <span>
                You need a big-company control room. Look at{" "}
                <a
                  className="landing-focusable landing-inline-link"
                  data-landing-outbound="rubrik_agent_rewind"
                  data-landing-outbound-location="audience"
                  href="https://www.rubrik.com/products/agent-rewind"
                >
                  Rubrik Agent Rewind
                </a>
                .
              </span>
            </li>
          </ul>
        </div>
      </div>
    </section>
  );
}
