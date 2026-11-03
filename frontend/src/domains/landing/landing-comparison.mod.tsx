import { COMPARISON_REGION_LABEL } from "#/domains/landing/landing-labels.mod";
import { LandingScrollRegion } from "#/domains/landing/landing-scroll-region.mod";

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
        Watching is not a plan
      </h2>
      <p className="mt-6 max-w-[68ch] text-base leading-[1.625]">
        Most people watch the agent, approve each step, or only let it draft.
        That keeps the agent from owning the job. Here is how those habits
        compare with what we are building.
      </p>
      <LandingScrollRegion label={COMPARISON_REGION_LABEL}>
        <table className="w-full min-w-[720px] border-collapse text-left text-[length:0.875rem] leading-[1.43]">
          <caption className="sr-only">
            Comparison of watching, approving, drafting, fixing after, Rubrik
            Agent Rewind, and Actalog
          </caption>
          <thead>
            <tr className="border-actalog-divider border-b">
              <th
                className="bg-actalog-bg sticky left-0 z-10 p-3 font-medium"
                scope="col"
              >
                Approach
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
                Watch it yourself
              </th>
              <td className="p-3 align-top">You see each step.</td>
              <td className="p-3 align-top">You cannot sit there all day.</td>
              <td className="p-3 align-top">
                Yes, if you want the agent to act while you are away.
              </td>
            </tr>
            <tr className="border-actalog-divider border-b">
              <th
                className="bg-actalog-bg sticky left-0 z-10 p-3 align-top font-medium"
                scope="row"
              >
                Approve every step
              </th>
              <td className="p-3 align-top">
                You click yes before it pays or sends.
              </td>
              <td className="p-3 align-top">The agent does not own the job.</td>
              <td className="p-3 align-top">
                Yes, if you want the agent to finish the task.
              </td>
            </tr>
            <tr className="border-actalog-divider border-b">
              <th
                className="bg-actalog-bg sticky left-0 z-10 p-3 align-top font-medium"
                scope="row"
              >
                Only let it draft
              </th>
              <td className="p-3 align-top">
                You send, pay, or delete yourself.
              </td>
              <td className="p-3 align-top">
                The agent never does the real thing.
              </td>
              <td className="p-3 align-top">
                Yes, if you are ready to let it act.
              </td>
            </tr>
            <tr className="border-actalog-divider border-b">
              <th
                className="bg-actalog-bg sticky left-0 z-10 p-3 align-top font-medium"
                scope="row"
              >
                Fix it after
              </th>
              <td className="p-3 align-top">
                A bank dispute, an email recall, or a backup.
              </td>
              <td className="p-3 align-top">
                A sent email or a paid bill often stays done.
              </td>
              <td className="p-3 align-top">
                Actalog tries to catch the mistake in practice first.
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
                Rewinds after a mistake, for large companies.
              </td>
              <td className="p-3 align-top">
                Aimed at enterprise buyers. The product page routes to sales.
              </td>
              <td className="p-3 align-top">
                If you buy for a large company, Rubrik may cover you.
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
                A practice world, checks, and a locked record built for that
                agent and that job. Then take-back if it still goes wrong.
              </td>
              <td className="p-3 align-top">
                Cannot take back a real payment or a sent email. Early.
              </td>
              <td className="p-3 align-top">
                Yes, if you want the agent to finish without you in the chair.
              </td>
            </tr>
          </tbody>
        </table>
      </LandingScrollRegion>
      <p className="mt-6 max-w-[68ch] text-base leading-[1.625]">
        We are testing whether this gap is real pain. If it is not for you, keep
        doing what you do.
      </p>
      <p className="text-actalog-text-secondary mt-3 text-[length:0.875rem] leading-[1.43]">
        <time dateTime="2026-11-03">Reviewed 3 November 2026</time>. Sources for
        named tools and dated claims are linked in the first column.
      </p>
    </section>
  );
}
