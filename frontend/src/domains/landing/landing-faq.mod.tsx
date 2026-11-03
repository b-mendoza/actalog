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
          data-landing-faq="watch_agent"
        >
          <summary className="landing-focusable min-h-6 cursor-pointer list-outside font-medium">
            Do I have to watch the agent?
          </summary>
          <p className="mt-3 text-base leading-[1.625]">
            No. We are not building a watcher&apos;s seat. Actalog builds the
            practice world, the checks, and the locked record for that job. You
            trust the agent enough to let it finish.
          </p>
        </details>
        <details
          className="border-actalog-divider bg-actalog-surface rounded-[10px] border p-4"
          data-landing-faq="approve_each"
        >
          <summary className="landing-focusable min-h-6 cursor-pointer list-outside font-medium">
            Do I approve every action?
          </summary>
          <p className="mt-3 text-base leading-[1.625]">
            No. An approve click on every payment or send means the agent does
            not own the job. The checks are built for that job. We want the
            agent to finish the task.
          </p>
        </details>
        <details
          className="border-actalog-divider bg-actalog-surface rounded-[10px] border p-4"
          data-landing-faq="wrong_send"
        >
          <summary className="landing-focusable min-h-6 cursor-pointer list-outside font-medium">
            What if it emails the wrong person?
          </summary>
          <p className="mt-3 text-base leading-[1.625]">
            A real send cannot be unsent. The plan is a practice send first, in
            a world as real as yours. If a real send still goes out, the locked
            record shows that it happened, and why.
          </p>
        </details>
        <details
          className="border-actalog-divider bg-actalog-surface rounded-[10px] border p-4"
          data-landing-faq="fix_after"
        >
          <summary className="landing-focusable min-h-6 cursor-pointer list-outside font-medium">
            Why not just fix it after?
          </summary>
          <p className="mt-3 text-base leading-[1.625]">
            A paid bill, a sent email, or a deleted folder is often already
            done. Catching the mistake in practice costs less than cleaning it
            up later. Take-back and the locked record are the net when practice
            is not enough.
          </p>
        </details>
        <details
          className="border-actalog-divider bg-actalog-surface rounded-[10px] border p-4"
          data-landing-faq="setup"
        >
          <summary className="landing-focusable min-h-6 cursor-pointer list-outside font-medium">
            Do I have to set this up?
          </summary>
          <p className="mt-3 text-base leading-[1.625]">
            No. Actalog builds the practice world, the checks, and the locked
            record for that agent and that task. You do not write rules. The
            plan is to keep that practice copy on your computer. See the section
            on where your data goes.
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
            point of failure. I will not promise a guaranteed reply time,
            uptime, or a support desk. People who help shape it talk to me
            directly on X or LinkedIn.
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
            Yes. Rubrik{" "}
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
            . It is aimed at large companies. Our idea: Actalog builds a
            practice world, the checks, and the locked record for that agent and
            that job. Then take-back if something still goes wrong. Nobody
            watches. Nobody clicks approve.
          </p>
        </details>
      </div>
    </section>
  );
}
