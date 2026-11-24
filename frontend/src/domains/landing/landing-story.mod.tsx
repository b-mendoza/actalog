const HOW_IT_WORKS_COMMAND = "actalog run -- <your-agent>";
const HOW_IT_WORKS_UNDO_COMMAND = "actalog undo <snapshot-id>";
const HOW_IT_WORKS_PRE_TAB_INDEX = 0;

type Events = ReadonlyArray<
  Readonly<{
    id: string;
    title: string;
    icon: string;
    text: string;
  }>
>;

const DEFAULT_STORY_EVENTS: Events = [
  {
    id: "data_deleted",
    title: "What happened",
    icon: "● ",
    text: "Data was deleted during a code freeze.",
  },
  {
    id: "agent_response",
    title: "What the agent said",
    icon: "✗ ",
    text: "The agent said rollback would not work.",
  },
  {
    id: "data_restored",
    title: "What happened next",
    icon: "↺ ",
    text: "Rollback worked and the data was restored.",
  },
];

export function LandingStory({
  events = DEFAULT_STORY_EVENTS,
}: Readonly<{ events?: Events }>) {
  return (
    <>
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
          {events.map((event) => (
            <li
              key={event.id}
              className="border-actalog-divider bg-actalog-surface rounded-[10px] border p-6"
            >
              <p className="font-geist-mono text-actalog-text-secondary text-[length:0.875rem] leading-[1.57]">
                {event.title}
              </p>
              <p className="font-geist-mono mt-2 text-[length:0.875rem] leading-[1.57]">
                <span aria-hidden="true">{event.icon}</span>
                <span>{event.text}</span>
              </p>
            </li>
          ))}
        </ol>
        <div className="border-actalog-divider bg-actalog-surface mt-8 max-w-[68ch] rounded-[10px] border p-6">
          <h3 className="text-[length:1.25rem] leading-[1.33] font-semibold">
            What this implies for teams
          </h3>
          <p className="mt-3 text-base leading-[1.625]">
            Our view: Replit already had rollback on that host, and it worked. A
            local repo or database often has no single undo step. The sources
            above do not say that. That reading is ours.
          </p>
        </div>
      </section>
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
                Illustrative, name not final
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
    </>
  );
}
