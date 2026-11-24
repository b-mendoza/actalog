const TABLE_TAB_INDEX = 0;

type ComparisonRows = ReadonlyArray<
  Readonly<{
    id: string;
    name: React.ReactNode;
    strength: string;
    limit: string;
    need: string;
  }>
>;

const DEFAULT_COMPARISON_ROWS: ComparisonRows = [
  {
    id: "git",
    name: (
      <a
        className="landing-focusable landing-inline-link"
        data-landing-outbound="git"
        data-landing-outbound-location="comparison"
        href="https://git-scm.com/docs/git"
      >
        Git
      </a>
    ),
    strength: "Versions code you commit.",
    limit:
      "Does not see database changes, API calls, or what the agent did between commits.",
    need: "No, if the agent only touches files and you commit often.",
  },
  {
    id: "claude_checkpoints",
    name: (
      <a
        className="landing-focusable landing-inline-link"
        data-landing-outbound="claude_checkpoints"
        data-landing-outbound-location="comparison"
        href="https://code.claude.com/docs/en/checkpointing"
      >
        Claude Code checkpoints
      </a>
    ),
    strength: "Snapshot files before each prompt and rewind those edits.",
    limit:
      "Their docs say a file that only Bash changed is not tracked, most subagent edits are not restored, external edits are not captured, and checkpoints are not a replacement for version control.",
    need: "No, for simple file-edit sessions. Maybe, if you also use the shell or a database.",
  },
  {
    id: "postgres_pitr",
    name: (
      <a
        className="landing-focusable landing-inline-link"
        data-landing-outbound="postgres_pitr"
        data-landing-outbound-location="comparison"
        href="https://www.postgresql.org/docs/current/continuous-archiving.html"
      >
        Database backups / PITR
      </a>
    ),
    strength: "Restore a whole database to a point in time.",
    limit:
      "Coarse. The restore is not tied to the single agent action that caused the change.",
    need: "No, if point-in-time restore is enough and you accept broader loss.",
  },
  {
    id: "rubrik_agent_rewind",
    name: (
      <>
        <p>Rubrik Agent Rewind</p>
        <p className="mt-2 font-normal">
          <a
            className="landing-focusable landing-inline-link"
            data-landing-outbound="rubrik_agent_rewind_announced"
            data-landing-outbound-location="comparison"
            href="https://www.rubrik.com/company/newsroom/press-releases/25/rubrik-unveils-agent-rewind-for-when-ai-agents-go-awry"
          >
            announced 12 August 2025
          </a>
        </p>
        <p className="mt-2 font-normal">
          <a
            className="landing-focusable landing-inline-link"
            data-landing-outbound="rubrik_agent_cloud"
            data-landing-outbound-location="comparison"
            href="https://www.rubrik.com/company/newsroom/press-releases/26/rubrik-launches-rubrik-agent-cloud-for-anthropics-claude-code"
          >
            Agent Cloud for Claude Code and Cowork, 9 June 2026
          </a>
        </p>
      </>
    ),
    strength:
      "Rewinds agent actions after they go wrong, as enterprise AI resilience.",
    limit:
      "Aimed at enterprise buyers. The product page routes to sales. Price and self-serve setup are not listed there.",
    need: "If you are an enterprise buyer, Rubrik may cover you. Our hypothesis: Actalog is self-serve, developer-first, and scoped to the repo or database a coding agent touches.",
  },
  {
    id: "keycard",
    name: (
      <a
        className="landing-focusable landing-inline-link"
        data-landing-outbound="keycard"
        data-landing-outbound-location="comparison"
        href="https://www.keycard.ai"
      >
        Keycard
      </a>
    ),
    strength:
      "Identity and permissions for agents: just-in-time scoped credentials and Cedar policy.",
    limit: "Keycard limits access. It does not undo an action.",
    need: "Maybe. Actalog plans an identity and permissions layer next to undo and the signed log. Keycard is an alternative for that layer.",
  },
  {
    id: "actalog",
    name: "Actalog (early)",
    strength:
      "Hypothesis: one snapshot per risky action, one-command rollback, and a signed log. Self-serve and scoped to the repo or database a coding agent touches.",
    limit:
      "Cannot undo outside effects such as a sent email. The plan is to hold those actions for approval. The planned first stack is Claude Code, git, and Postgres.",
    need: "Only if the gap between the tools above is a real pain for you.",
  },
];

export function LandingComparison({
  rows = DEFAULT_COMPARISON_ROWS,
}: Readonly<{ rows?: ComparisonRows }>) {
  return (
    <section
      aria-labelledby="comparison-heading"
      className="mx-auto w-full max-w-[1200px] px-4 py-16 md:px-6 md:py-24"
      data-landing-section="comparison"
      id="comparison"
    >
      <h2
        className="text-[length:1.75rem] leading-[1.22] font-semibold tracking-[-0.01em] wrap-anywhere md:text-[length:2.25rem]"
        id="comparison-heading"
      >
        You may already have part of this
      </h2>
      <p className="mt-6 max-w-[68ch] text-base leading-[1.625]">
        Git, your framework&apos;s checkpoints, and database backups each solve
        part of it. Here is what each one covers and where we think a gap
        remains for teams that ship AI coding agents with write access.
      </p>
      <section
        aria-label="Honest comparison"
        className="landing-focusable mt-8 overflow-x-auto"
        tabIndex={TABLE_TAB_INDEX}
      >
        <table className="w-full min-w-[720px] border-collapse text-left text-[length:0.875rem] leading-[1.43]">
          <caption className="sr-only">
            Comparison of git, framework checkpoints, database backups, Rubrik
            Agent Rewind, Keycard, and Actalog
          </caption>
          <thead>
            <tr className="border-actalog-divider border-b">
              <th
                className="bg-actalog-bg sticky left-0 z-10 p-3 font-medium"
                scope="col"
              >
                Tool
              </th>
              <th className="p-3 font-medium" scope="col">
                What it does well
              </th>
              <th className="p-3 font-medium" scope="col">
                Where it stops
              </th>
              <th className="p-3 font-medium" scope="col">
                Do you need Actalog?
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={row.id}
                className="border-actalog-divider border-b last:border-b-0"
              >
                <th
                  className="bg-actalog-bg sticky left-0 z-10 p-3 align-top font-medium"
                  scope="row"
                >
                  {row.name}
                </th>
                <td className="p-3 align-top">{row.strength}</td>
                <td className="p-3 align-top">{row.limit}</td>
                <td className="p-3 align-top">{row.need}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <p className="mt-6 max-w-[68ch] text-base leading-[1.625]">
        We are testing whether that gap is a real pain. If it is not for you,
        keep using what you have.
      </p>
      <p className="text-actalog-text-secondary mt-3 text-[length:0.875rem] leading-[1.43]">
        <time dateTime="2026-11-01">Reviewed 1 November 2026</time>. Sources for
        named tools and dated claims are linked in the first column.
      </p>
    </section>
  );
}
