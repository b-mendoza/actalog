const KEYCARD_HREF = "https://www.keycard.ai";
const RUBRIK_AGENT_CLOUD_HREF =
  "https://www.rubrik.com/company/newsroom/press-releases/26/rubrik-launches-rubrik-agent-cloud-for-anthropics-claude-code";
const RUBRIK_AGENT_REWIND_ANNOUNCED_HREF =
  "https://www.rubrik.com/company/newsroom/press-releases/25/rubrik-unveils-agent-rewind-for-when-ai-agents-go-awry";

export function LandingFaq() {
  return (
    <section
      aria-labelledby="faq-heading"
      className="mx-auto w-full max-w-[1200px] px-4 py-16 md:px-6 md:py-24"
      data-landing-section="faq"
      id="faq"
    >
      <h2
        className="text-[length:1.75rem] leading-[1.22] font-semibold tracking-[-0.01em] wrap-anywhere md:text-[length:2.25rem]"
        id="faq-heading"
      >
        Questions we expect
      </h2>
      <div className="mt-8 flex max-w-[760px] flex-col gap-3">
        <details
          className="border-actalog-divider bg-actalog-surface rounded-[10px] border p-4"
          data-landing-faq="framework_checkpoints"
        >
          <summary className="landing-focusable min-h-6 cursor-pointer list-outside font-medium">
            My framework already has checkpoints.
          </summary>
          <p className="mt-3 text-base leading-[1.625]">
            Use them. Check their limits first. See the comparison above.
            Actalog is aimed at what falls between tools. If that gap does not
            bother you, you may not need us.
          </p>
        </details>
        <details
          className="border-actalog-divider bg-actalog-surface rounded-[10px] border p-4"
          data-landing-faq="git_enough"
        >
          <summary className="landing-focusable min-h-6 cursor-pointer list-outside font-medium">
            Git is enough for me.
          </summary>
          <p className="mt-3 text-base leading-[1.625]">
            Git versions the code you commit. It does not see your database or
            API calls. Actalog does not replace git. It sits next to it.
          </p>
        </details>
        <details
          className="border-actalog-divider bg-actalog-surface rounded-[10px] border p-4"
          data-landing-faq="agent_overhead"
        >
          <summary className="landing-focusable min-h-6 cursor-pointer list-outside font-medium">
            Will it slow my agent down?
          </summary>
          <p className="mt-3 text-base leading-[1.625]">
            We have not measured it. A snapshot before a risky action will add
            time. There is no public number yet.
          </p>
        </details>
        <details
          className="border-actalog-divider bg-actalog-surface rounded-[10px] border p-4"
          data-landing-faq="snapshot_location"
        >
          <summary className="landing-focusable min-h-6 cursor-pointer list-outside font-medium">
            Where do my snapshots go, and who can read them?
          </summary>
          <p className="mt-3 text-base leading-[1.625]">
            The plan is local snapshots on your machine, with secrets excluded.
            See the security section.
          </p>
        </details>
        <details
          className="border-actalog-divider bg-actalog-surface rounded-[10px] border p-4"
          data-landing-faq="sent_email"
        >
          <summary className="landing-focusable min-h-6 cursor-pointer list-outside font-medium">
            Can it undo a sent email?
          </summary>
          <p className="mt-3 text-base leading-[1.625]">
            No. Actalog cannot unsend an email. The plan is to hold the send for
            your approval before it runs. The signed log would record it.
          </p>
        </details>
        <details
          className="border-actalog-divider bg-actalog-surface rounded-[10px] border p-4"
          data-landing-faq="one_person"
        >
          <summary className="landing-focusable min-h-6 cursor-pointer list-outside font-medium">
            Why should I rely on a one-person project?
          </summary>
          <p className="mt-3 text-base leading-[1.625]">
            One person is building it. That means slower releases and a single
            point of failure. I will not promise an SLA, uptime, or a support
            desk. Design partners talk to me directly on X or LinkedIn.
          </p>
        </details>
        <details
          className="border-actalog-divider bg-actalog-surface rounded-[10px] border p-4"
          data-landing-faq="other_tools"
        >
          <summary className="landing-focusable min-h-6 cursor-pointer list-outside font-medium">
            Aren&apos;t there other tools for this?
          </summary>
          <p className="mt-3 text-base leading-[1.625]">
            Yes, in different areas. Rubrik{" "}
            <a
              className="landing-focusable landing-inline-link"
              data-landing-outbound="rubrik_agent_rewind_announced"
              data-landing-outbound-location="faq"
              href={RUBRIK_AGENT_REWIND_ANNOUNCED_HREF}
            >
              announced Agent Rewind on 12 August 2025
            </a>
            . On 9 June 2026 Rubrik launched{" "}
            <a
              className="landing-focusable landing-inline-link"
              data-landing-outbound="rubrik_agent_cloud"
              data-landing-outbound-location="faq"
              href={RUBRIK_AGENT_CLOUD_HREF}
            >
              Rubrik Agent Cloud for Claude Code and Cowork
            </a>
            . It is aimed at enterprises.{" "}
            <a
              className="landing-focusable landing-inline-link"
              data-landing-outbound="keycard"
              data-landing-outbound-location="faq"
              href={KEYCARD_HREF}
            >
              Keycard
            </a>{" "}
            does identity and permissions for agents. Actalog plans its own
            identity and permissions layer, next to undo and the signed log. Our
            hypothesis: Actalog is self-serve, developer-first, and scoped to
            the repo or database a coding agent touches.
          </p>
        </details>
      </div>
    </section>
  );
}
