import { UNDO_COMMAND_CAPTION } from "#/domains/landing/landing-labels.mod";

const HOW_IT_WORKS_COMMAND = "actalog run -- <your-agent>";
const HOW_IT_WORKS_UNDO_COMMAND = "actalog undo <snapshot-id>";
const HOW_IT_WORKS_PRE_TAB_INDEX = 0;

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
        How Actalog works
      </h2>
      <p className="mt-6 max-w-[68ch] text-base leading-[1.625]">
        This is the planned flow. The CLI is not shipped.
      </p>
      <ol className="mt-8 grid gap-6 md:grid-cols-3">
        <li className="border-actalog-divider bg-actalog-surface rounded-[10px] border p-6">
          <p className="font-geist-mono text-actalog-text-secondary text-[length:0.875rem] leading-[1.57]">
            1
          </p>
          <h3 className="mt-3 text-[length:1.25rem] leading-[1.33] font-semibold wrap-anywhere md:text-[length:1.5rem]">
            Snapshot
          </h3>
          <p className="mt-3 text-base leading-[1.625]">
            We&apos;re building a capture step that runs before a risky file
            write, SQL statement, or shell command.
          </p>
        </li>
        <li className="border-actalog-divider bg-actalog-surface rounded-[10px] border p-6">
          <p className="font-geist-mono text-actalog-text-secondary text-[length:0.875rem] leading-[1.57]">
            2
          </p>
          <h3 className="mt-3 text-[length:1.25rem] leading-[1.33] font-semibold wrap-anywhere md:text-[length:1.5rem]">
            Roll back
          </h3>
          <p className="mt-3 text-base leading-[1.625]">
            The plan is one command that returns the state to that snapshot.
          </p>
          <figure className="mt-3">
            <figcaption
              className="text-actalog-text-secondary text-[length:0.875rem] leading-[1.43]"
              id="how-it-works-undo-caption"
            >
              {UNDO_COMMAND_CAPTION}
            </figcaption>
            <p className="font-geist-mono mt-2 text-[length:0.875rem] leading-[1.57]">
              {HOW_IT_WORKS_UNDO_COMMAND}
            </p>
          </figure>
        </li>
        <li className="border-actalog-divider bg-actalog-surface rounded-[10px] border p-6">
          <p className="font-geist-mono text-actalog-text-secondary text-[length:0.875rem] leading-[1.57]">
            3
          </p>
          <h3 className="mt-3 text-[length:1.25rem] leading-[1.33] font-semibold wrap-anywhere md:text-[length:1.5rem]">
            Keep the log
          </h3>
          <p className="mt-3 text-base leading-[1.625]">
            Each action would go into a log: what ran, when, and what changed.
            The plan is to sign that log.
          </p>
        </li>
      </ol>
      <figure className="mt-8 max-w-[680px]">
        <figcaption
          className="text-actalog-text-secondary text-[length:0.875rem] leading-[1.43]"
          id="how-it-works-command-caption"
        >
          Proposed wrap command. This is not a real recording.
        </figcaption>
        <section
          aria-labelledby="how-it-works-command-caption"
          className="landing-focusable-terminal border-terminal-border bg-terminal-bg text-terminal-text mt-3 overflow-x-auto rounded-[10px] border p-4"
          tabIndex={HOW_IT_WORKS_PRE_TAB_INDEX}
        >
          <pre className="font-geist-mono text-[length:0.875rem] leading-[1.57]">
            <code>{HOW_IT_WORKS_COMMAND}</code>
          </pre>
        </section>
      </figure>
      <p className="mt-8 max-w-[68ch] text-base leading-[1.625]">
        Sent emails, payments, and other outside effects cannot be undone. The
        plan is to hold those actions for your approval before they run. The
        signed log would record them.
      </p>
    </section>
  );
}
