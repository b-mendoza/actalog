# Bedrock

> Codename. The public product name is not decided yet (see [docs/ROADMAP.md](docs/ROADMAP.md#open-decisions)).

**Undo for AI agent actions, with a signed log of what happened.**

Bedrock records what an agent did. It helps you recover when a risky action goes wrong. It takes a snapshot before the action. It reverses the action in one command where the target allows it. It holds actions that cannot be undone for approval.

Positioning line: _Firewalls say no. We say "go ahead, it's reversible," and prove what happened._

## The problem

Coding and ops agents (Claude Code, Codex, Cursor) now touch files, git, databases and cloud storage with real credentials. When they get it wrong, the damage is often permanent:

- **Apr 26, 2026:** "An AI agent deleted our production database" became one of the best-known agent incidents on Hacker News (1,032 comments). The backups were lost too.
- **Jun 12, 2026:** an Ask HN thread about an agent deleting a `.git` folder.
- **Oct 10, 2026:** "My personal AI agent posted my bank details on company Slack" (Business Insider, via HN).
- **Oct 14, 2026:** TV4 reportedly postponed "The Challenge Sverige" to 2027 after an AI agent erased a season's finished edit.

The usual answers do not hold up:

- **Approval prompts fail.** Across 40k game runs, players missed 1 in 3 threats while approving agent commands (scalex data).
- **Identity and policy vendors mostly prevent.** Keycard for Coding Agents (Mar 19, 2026) checks each tool call against a policy. It uses step-up authorization when an action crosses a policy threshold. The sources we checked show no rollback. Source: https://www.keycard.ai/blog/announcing-keycard-for-coding-agents/
- **Undo exists for enterprises.** Rubrik Agent Cloud for Claude Code and Cowork (Jun 9, 2026) includes Agent Rewind and one-click repository recovery. Source: https://www.rubrik.com/company/newsroom/press-releases/26/rubrik-launches-rubrik-agent-cloud-for-anthropics-claude-code
- **Open source and source-available undo tools exist.** [moholo-founder/agent-rewind](https://github.com/moholo-founder/agent-rewind) is an MCP interception proxy under Business Source License 1.1. Its license permits non-production use for everyone. Production use outside the Additional Use Grant needs a commercial license. [PHclaw/agent-rewind](https://github.com/PHclaw/agent-rewind) has an MIT license label. It is a git snapshot CLI, not an MCP proxy. Other examples are belay-mcp, chronomcp and agentsgate. Their adoption is unverified. We listed these three tools on Oct 29, 2026 and have not checked them again.
- **Point tools cover one piece each.** Sandboxes protect the host, not the prod database. MCP firewalls block but cannot undo. Credential brokers hide secrets but cannot recover from a legitimate credential doing damage. Signed-log tools record but cannot reverse.
- Bedrock targets one gap: a single readable log with the state before each action, for teams that Rubrik does not serve. This gap is a hypothesis. The validation plan in [docs/product-decisions.md](../docs/product-decisions.md#validation-plan) tests it.

## The vision

Bedrock becomes the identity and permissions layer for agents, the way Okta became it for people. Not a plugin that sits behind an IdP: the system of record for agent identity, agent permissions and agent actions.

Undo and a signed log lead the pitch. Reversibility makes broad access safe. The identity and permissions layer is part of the current scope. It will be open source. The build order starts with undo. Full thesis in [docs/VISION.md](docs/VISION.md).

## How it works at a glance

1. **Intercept.** An MCP proxy and a CLI shim (`bedrock run -- claude ...`) sit between the agent and the world and see every tool call and shell command.
2. **Decide.** A policy file (`bedrock.yaml`) maps each action to `allow`, `snapshot-then-allow` or `require-approval`, with safe defaults.
3. **Snapshot.** Before a risky action runs, Bedrock snapshots the target: local files and git, Postgres (via Neon/Supabase branching), S3/R2 (via enforced versioning).
4. **Log.** Every action is appended to a hash-chained log, signed with a per-session key bound to the agent ID, model, harness and the human who started the session.
5. **Roll back.** A per-session timeline shows each action with a diff. `bedrock rollback <id>` reverts it.

Actions that cannot be undone (payments, sent messages, external side effects) are never "rolled back." They are held for approval. Details in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## MVP scope

Target: buildable solo in about 4 to 6 weeks, aimed at developers and teams that run coding agents.

**In**

- MCP proxy plus CLI shim for Claude Code (hooks plus MCP), Codex CLI and Cursor (MCP)
- Pre-action snapshots for local filesystem and git (including `.git` protection), Postgres on Neon/Supabase, and S3/R2
- `bedrock.yaml` policy with safe defaults
- Timeline UI plus `bedrock rollback <id>`
- Hash-chained, signed per-session action log

**Out for now:** Slack/email "unsend" (held for approval instead), arbitrary SaaS APIs, enterprise SSO, hosted multi-tenant, Windows.

**Wedge demo:** replay the "agent deleted prod DB" scenario and roll it back in one command.

## Docs

- [docs/VISION.md](docs/VISION.md): undo and a signed log for agents, why now, build order for undo and the identity and permissions layer, competitive landscape
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): interception, snapshots, policy, rollback, signed log, agent identity model
- [../docs/extensions.md](../docs/extensions.md): planned extension interface for the identity and permissions layer
- [../docs/receipts-audit.md](../docs/receipts-audit.md): planned signed receipts and audit checks
- [docs/ROADMAP.md](docs/ROADMAP.md): MVP milestones, build order for the identity and permissions layer, open decisions
- [../docs/architecture.md](../docs/architecture.md): the current code
