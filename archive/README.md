# Bedrock

> Private codename. The public product name is Actalog. See [docs/ROADMAP.md](docs/ROADMAP.md#open-decisions).

**A practice world, checks, and a locked record for each agent and each job.**

Actalog builds the supporting net that an agent needs for a task. It builds a practice world as real as the operator's world. It builds the checks that look at what the agent does and why. It builds a locked record of that work. The net changes when the job changes. A person does not write the rule set. A person does not watch the agent. A person does not approve each step.

If an action still goes wrong, Actalog takes it back where the target allows it. The locked record still shows what happened, and why. Take-back and the locked record stay as the safety net. They are not the headline.

Positioning line: _Trust the agent with the real work. The net is built for this job._

## The problem

Agents now pay bills, send messages, delete files, and book places. They also touch files, git, databases, and cloud storage. When they get it wrong, the damage is often permanent:

- **Apr 26, 2026:** "An AI agent deleted our production database" became one of the best-known agent incidents on Hacker News (1,032 comments). The backups were lost too.
- **Jun 12, 2026:** an Ask HN thread about an agent deleting a `.git` folder.
- **Oct 10, 2026:** "My personal AI agent posted my bank details on company Slack" (Business Insider, via HN).
- **Oct 14, 2026:** TV4 reportedly postponed "The Challenge Sverige" to 2027 after an AI agent erased a season's finished edit.

The usual answers do not hold up:

- **Approval prompts fail.** Across 40k game runs, players missed 1 in 3 threats while approving agent commands (scalex data).
- **Watching does not scale.** A person cannot sit with the agent all day.
- **Identity and policy vendors mostly prevent.** Keycard for Coding Agents (Mar 19, 2026) checks each tool call against a policy. It uses step-up authorization when an action crosses a policy threshold. The sources we checked show no rollback. Source: https://www.keycard.ai/blog/announcing-keycard-for-coding-agents/
- **Undo exists for enterprises.** Rubrik Agent Cloud for Claude Code and Cowork (Jun 9, 2026) includes Agent Rewind and one-click repository recovery. Source: https://www.rubrik.com/company/newsroom/press-releases/26/rubrik-launches-rubrik-agent-cloud-for-anthropics-claude-code
- **Open source and source-available undo tools exist.** [moholo-founder/agent-rewind](https://github.com/moholo-founder/agent-rewind) is an MCP interception proxy under Business Source License 1.1. Its license permits non-production use for everyone. Production use outside the Additional Use Grant needs a commercial license. [PHclaw/agent-rewind](https://github.com/PHclaw/agent-rewind) has an MIT license label. It is a git snapshot CLI, not an MCP proxy. Other examples are belay-mcp, chronomcp and agentsgate. Their adoption is unverified. We listed these three tools on Oct 29, 2026 and have not checked them again.
- **Point tools cover one piece each.** Sandboxes protect the host, not the live system the agent reaches. Firewalls block but cannot take an action back. Credential brokers hide secrets but cannot recover from a legitimate credential doing damage. Signed-log tools record but cannot reverse.
- Actalog targets one gap: a net that is built for this agent and this job, so the operator can let the agent finish. Take-back and a locked record stay as the safety net. This gap is a hypothesis. The validation plan in [docs/product-decisions.md](../docs/product-decisions.md#validation-plan) tests it.

## The vision

Actalog becomes the identity and permissions layer for agents, the way Okta became it for people. Not a plugin that sits behind an IdP: the system of record for agent identity, agent permissions, and agent actions.

The practice world, the checks, and the locked record lead the pitch. Take-back and the locked record stay as the safety net. The identity and permissions layer is part of the current scope. It will be open source. Full thesis in [docs/VISION.md](docs/VISION.md).

## How it works at a glance

1. **See the job.** The host sees the agent, the task, and the systems the task touches.
2. **Build the net.** Actalog builds a practice world, the checks, and the locked record for that agent and that task. The net changes when the job changes. A person does not write the rules.
3. **Practice first.** The agent pays, sends, deletes, or books in that practice world. The checks look at what it does and why. Nobody watches. Nobody clicks approve.
4. **Let it finish.** When the practice run looks right, the agent can do the real work.
5. **Keep the safety net.** If it still goes wrong, Actalog takes it back where the target allows it. The locked record still shows what happened, and why.

A real payment or a sent message cannot be taken back. The locked record still shows that they happened, and why. Details in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## First build

Target: buildable solo, aimed at people who already let an agent act. Coding work on git and Postgres is a starting note only.

**In**

- A practice world that matches the job
- Checks generated for that agent and that task
- A locked, signed record of what happened and why
- Take-back where the target allows it
- Session identity for the agent, the model, the harness, and the person who started the session

**Out for now:** a human approval queue, a rule file a person writes, Slack/email "unsend", arbitrary SaaS APIs, enterprise SSO, hosted multi-tenant, Windows.

**Wedge demo:** the agent tries a destructive job in the practice world, the checks catch it, and take-back still works if the real action runs.

## Docs

- [docs/VISION.md](docs/VISION.md): the practice world and the locked record for agents, why now, build order for the net and the identity and permissions layer, competitive landscape
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): generated checks, practice world, take-back, signed log, agent identity model
- [../docs/extensions.md](../docs/extensions.md): planned extension interface for the identity and permissions layer
- [../docs/receipts-audit.md](../docs/receipts-audit.md): planned signed receipts and audit checks
- [docs/ROADMAP.md](docs/ROADMAP.md): first-build milestones, build order for the identity and permissions layer, open decisions
- [../docs/architecture.md](../docs/architecture.md): the current code
