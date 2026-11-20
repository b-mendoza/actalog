export function LandingAudience(): React.JSX.Element {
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
        Who this is for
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
                You already run coding agents with write access, and you touch a
                real database.
              </span>
            </li>
            <li>
              <span aria-hidden="true">✓ </span>
              <span>
                You want one place to snapshot a risky action, roll it back, and
                keep a signed log.
              </span>
            </li>
            <li>
              <span aria-hidden="true">✓ </span>
              <span>
                You want to set what the agent may do, and which actions wait
                for your approval.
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
                You only edit files in git and your editor checkpoints are
                enough.
              </span>
            </li>
            <li>
              <span aria-hidden="true">✗ </span>
              <span>
                You need enterprise agent governance. Look at{" "}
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
