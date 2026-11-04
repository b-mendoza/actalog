import { COMPARISON_REGION_LABEL } from "#/domains/landing/landing-labels.mod";
import { LandingScrollRegion } from "#/domains/landing/landing-scroll-region.mod";

const CLAUDE_CHECKPOINTS_HREF = "https://code.claude.com/docs/en/checkpointing";
const GIT_HREF = "https://git-scm.com/docs/git";
const KEYCARD_HREF = "https://www.keycard.ai";
const POSTGRES_PITR_HREF =
  "https://www.postgresql.org/docs/current/continuous-archiving.html";
const RUBRIK_AGENT_CLOUD_HREF =
  "https://www.rubrik.com/company/newsroom/press-releases/26/rubrik-launches-rubrik-agent-cloud-for-anthropics-claude-code";
const RUBRIK_AGENT_REWIND_ANNOUNCED_HREF =
  "https://www.rubrik.com/company/newsroom/press-releases/25/rubrik-unveils-agent-rewind-for-when-ai-agents-go-awry";

export function LandingComparison() {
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
      <LandingScrollRegion label={COMPARISON_REGION_LABEL}>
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
            <tr className="border-actalog-divider border-b">
              <th
                className="bg-actalog-bg sticky left-0 z-10 p-3 align-top font-medium"
                scope="row"
              >
                <a
                  className="landing-focusable landing-inline-link"
                  data-landing-outbound="git"
                  data-landing-outbound-location="comparison"
                  href={GIT_HREF}
                >
                  Git
                </a>
              </th>
              <td className="p-3 align-top">Versions code you commit.</td>
              <td className="p-3 align-top">
                Does not see database changes, API calls, or what the agent did
                between commits.
              </td>
              <td className="p-3 align-top">
                No, if the agent only touches files and you commit often.
              </td>
            </tr>
            <tr className="border-actalog-divider border-b">
              <th
                className="bg-actalog-bg sticky left-0 z-10 p-3 align-top font-medium"
                scope="row"
              >
                <a
                  className="landing-focusable landing-inline-link"
                  data-landing-outbound="claude_checkpoints"
                  data-landing-outbound-location="comparison"
                  href={CLAUDE_CHECKPOINTS_HREF}
                >
                  Claude Code checkpoints
                </a>
              </th>
              <td className="p-3 align-top">
                Snapshot files before each prompt and rewind those edits.
              </td>
              <td className="p-3 align-top">
                Their docs say a file that only Bash changed is not tracked,
                most subagent edits are not restored, external edits are not
                captured, and checkpoints are not a replacement for version
                control.
              </td>
              <td className="p-3 align-top">
                No, for simple file-edit sessions. Maybe, if you also use the
                shell or a database.
              </td>
            </tr>
            <tr className="border-actalog-divider border-b">
              <th
                className="bg-actalog-bg sticky left-0 z-10 p-3 align-top font-medium"
                scope="row"
              >
                <a
                  className="landing-focusable landing-inline-link"
                  data-landing-outbound="postgres_pitr"
                  data-landing-outbound-location="comparison"
                  href={POSTGRES_PITR_HREF}
                >
                  Database backups / PITR
                </a>
              </th>
              <td className="p-3 align-top">
                Restore a whole database to a point in time.
              </td>
              <td className="p-3 align-top">
                Coarse. The restore is not tied to the single agent action that
                caused the change.
              </td>
              <td className="p-3 align-top">
                No, if point-in-time restore is enough and you accept broader
                loss.
              </td>
            </tr>
            <tr className="border-actalog-divider border-b">
              <th
                className="bg-actalog-bg sticky left-0 z-10 p-3 align-top font-medium"
                scope="row"
              >
                <p>Rubrik Agent Rewind</p>
                <p className="mt-2 font-normal">
                  <a
                    className="landing-focusable landing-inline-link"
                    data-landing-outbound="rubrik_agent_rewind_announced"
                    data-landing-outbound-location="comparison"
                    href={RUBRIK_AGENT_REWIND_ANNOUNCED_HREF}
                  >
                    announced 12 August 2025
                  </a>
                </p>
                <p className="mt-2 font-normal">
                  <a
                    className="landing-focusable landing-inline-link"
                    data-landing-outbound="rubrik_agent_cloud"
                    data-landing-outbound-location="comparison"
                    href={RUBRIK_AGENT_CLOUD_HREF}
                  >
                    Agent Cloud for Claude Code and Cowork, 9 June 2026
                  </a>
                </p>
              </th>
              <td className="p-3 align-top">
                Rewinds agent actions after they go wrong, as enterprise AI
                resilience.
              </td>
              <td className="p-3 align-top">
                Aimed at enterprise buyers. The product page routes to sales.
                Price and self-serve setup are not listed there.
              </td>
              <td className="p-3 align-top">
                If you are an enterprise buyer, Rubrik may cover you. Our
                hypothesis: Actalog is self-serve, developer-first, and scoped
                to the repo or database a coding agent touches.
              </td>
            </tr>
            <tr className="border-actalog-divider border-b">
              <th
                className="bg-actalog-bg sticky left-0 z-10 p-3 align-top font-medium"
                scope="row"
              >
                <a
                  className="landing-focusable landing-inline-link"
                  data-landing-outbound="keycard"
                  data-landing-outbound-location="comparison"
                  href={KEYCARD_HREF}
                >
                  Keycard
                </a>
              </th>
              <td className="p-3 align-top">
                Identity and permissions for agents: just-in-time scoped
                credentials and Cedar policy.
              </td>
              <td className="p-3 align-top">
                Keycard limits access. It does not undo an action.
              </td>
              <td className="p-3 align-top">
                Maybe. Actalog plans an identity and permissions layer next to
                undo and the signed log. Keycard is an alternative for that
                layer.
              </td>
            </tr>
            <tr>
              <th
                className="bg-actalog-bg sticky left-0 z-10 p-3 align-top font-medium"
                scope="row"
              >
                Actalog (early)
              </th>
              <td className="p-3 align-top">
                Hypothesis: one snapshot per risky action, one-command rollback,
                and a signed log. Self-serve and scoped to the repo or database
                a coding agent touches.
              </td>
              <td className="p-3 align-top">
                Cannot undo outside effects such as a sent email. The plan is to
                hold those actions for approval. Early. The first stacks are not
                decided yet.
              </td>
              <td className="p-3 align-top">
                Only if the gap between the tools above is a real pain for you.
              </td>
            </tr>
          </tbody>
        </table>
      </LandingScrollRegion>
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
