# Product decisions

This file defines product intent, scope, and decisions. Its text rules apply to all product text. Update it when a decision changes. See [planned design](design.md) for technical requirements.

## Purpose and problem

Actalog builds undo for AI agent actions, with a signed log of what happened. Coding and operations agents act with real credentials. Mistakes can cause permanent loss. Approval prompts do not scale.

The goal is a system of record for agent identity, permissions, and actions, not an add-on behind an IdP. It must answer who acted, what the task permits, what happened, and how to reverse a supported action. Agents act for humans across tools that no single vendor owns. Revoking a token alone does not reverse an action. The identity and permissions layer is part of the current scope.

## Product focus

- Actalog is not a firewall. Blocking is not its main control. It builds guardrails that reduce the risk and the impact of destructive or irreversible actions.
- Actalog holds payments and other irreversible actions for approval. It also builds controls that are specific to payments.
- Payment providers have their own checks. Actalog does not depend on those checks. Stripe Link Agent Wallet asks the customer to approve a spend request before the agent gets a payment credential. Source: https://docs.stripe.com/agentic-commerce/agents/link-agent-wallet/use-link-wallet-pay-online
- Actalog builds a sandbox where an agent can run destructive or irreversible tasks in a safe and controlled way. For these tasks, prevention is better than recovery.
- Do not write "nobody does undo". Name Rubrik and the open source and source-available tools in [Alternatives](#alternatives).

## Open source boundary

- These parts are open source from the first commit: the identity and permissions layer, the signed log specification and the verifier.
- These parts are closed source: undo, extensions and their interface contract, the integrations that Actalog builds, and the engine that runs and manages them.
- Only Actalog builds extensions.
- Reason for the open parts: open trust layers help people trust Actalog from the start. Competitors such as Keycard and Agent Fabriq already exist. A closed version of these layers adds no value. Open layers let companies and individuals build on Actalog instead of paying for a competitor service.
- Reason for the closed parts: open extensions and integrations give other people what they need to build a replacement. The tested integrations are the hard part.

## Names and term changes

The public name is Actalog, decided on Nov 1, 2026. "Bedrock" was the codename.

These term rules date from Nov 3, 2026:
- Write "signed log". Do not write "signed record".
- Write "identity and permissions layer". Do not write "identity and access layer".
- Write "signed log specification". Do not write "signed records specification".
- Call an Actalog extension package an "extension". Do not call it a "plugin".

## Text rules

- Pitch and application text describes what Actalog does and what Actalog builds.
- Do not write that Actalog has no code. Do not write that undo works before it works.
- Factual references, such as `docs/architecture.md`, stay exact with the code. Never copy their status lines into pitch text.
- Sign outreach with "Bryan" only. Write "teams", not "small teams".
- Do not describe a destructive action as easy to reverse. A database restore can lose data and cause downtime. Do not rank a database delete as less serious than an unwanted payment.

## MVP scope

In scope:
- MCP proxy and CLI shim for Claude Code with hooks and MCP, Codex CLI, and Cursor with MCP.
- Pre-action snapshots and reversal for local files, git, Postgres on Neon/Supabase, and S3/R2.
- Project or user policy, a timeline UI, and a per-session signed log.

Out of scope:
- Payment and message adapters, including Slack/email "unsend".
- Arbitrary SaaS APIs, enterprise SSO, hosted multi-tenant operation, and Windows.

The [approval rule](#product-focus) still applies to each action classified as irreversible. The MVP does not claim reversal for such actions.

## Build order

Start with recovery that developers can use. Bundled identity offers such as AWS AgentCore and Microsoft Agent 365 make identity alone a poor first offer. Bundled identity also competes with the later phases. This order does not remove identity from scope.

### Phase 0: Interview gate and stack

Complete 10 to 15 interviews before more build work. Apply the [validation plan](#validation-plan).

The MVP stack decision is Go for the backend/CLI and TypeScript/React for the frontend. This choice can change. It must support a fast local CLI and proxy, solid SQL parsing, and easy distribution on macOS and Linux.

### Phase 1: MVP, about 4 to 6 weeks solo

1. **Session and interception, week 1.** Build the [interception flow](design.md#interception) for Cursor and Claude Code, including Claude Code shell hooks and [session identity](design.md#agent-identity). Write every intercepted action to a local log. An unsigned log is enough at this milestone.
2. **Policy engine, week 2.** Build the `actalog.yaml` parser and the [policy rules and defaults](design.md#policy). Add an approval queue in the CLI. Classify filesystem, git, SQL, and S3 actions.
3. **Local filesystem and git snapshots, week 3.** Build [local snapshots and git protection](design.md#local-filesystem-and-git) and [CLI rollback](design.md#timeline-and-rollback) for these targets.
4. **Postgres and S3/R2, weeks 4 to 5.** Build the [database](design.md#postgres) and [object storage](design.md#s3--r2) snapshot and restore mechanisms.
5. **Signed log, timeline, and demo, weeks 5 to 6.** Complete the [signed log](design.md#signed-log), local verify command, and [timeline UI](design.md#timeline-and-rollback). Add Codex CLI integration. Replay the "agent deleted prod DB" scenario and reverse it in one command. A planned local cutover design for that replay is in the [hot-swap database demo](hot-swap-database-demo.md).

Exit only when every in-scope harness and target works, including reversal of destructive actions. Check the [local verification guarantees and limits](design.md#local-verification-mvp). Apply the irreversible-action rule above.

### Phase 2: Developers and teams

- Add a hosted timeline, Postgres/S3 snapshots, 30-day retention, and access from multiple machines.
- Give teams hosted access to the signed log.
- Add shared team policies, Slack/mobile approval routing, signed audit export, and 1-year retention.
- Start with 10 design partners on one stack: Claude Code, git, and Postgres.
- Write guides and examples for the signed log specification so other harnesses can write the log.

### Phase 3: Agent identity

- Issue, rotate, and revoke persistent agent identities. Make them portable across harnesses, clouds, and SaaS, rather than tied to one vendor's directory.
- Record and enforce human-to-agent-to-sub-agent delegation chains. Design against the IETF drafts Attenuating Agent Tokens and OAuth Actor Chain. IETF delegation drafts and MCP authorization changes can invalidate early designs. Keep the design flexible while the drafts change.
- Act as the authorization layer for MCP servers, across clients. Track Client ID Metadata Documents, which replaced Dynamic Client Registration in the July 28, 2026 MCP specification.

### Phase 4: Access management

- Add intent-scoped grants. A human approves an intent once, such as deleting rows older than 30 days in a table. Check each concrete call against that intent.
- Broker short-lived, task-scoped credentials so agents never hold raw secrets. This removes the found-token failure mode.
- Revocation during a session stops further actions and offers to reverse what that identity already did. Add a kill switch that works across tools.

### Phase 5: System of record for agents

Offer an API for sandbox and agent-SaaS vendors to embed identity and undo, with company-wide identity, policy, approvals, and audit. Address enterprise SSO, SOC 2, longer retention, and compliance exports. Enterprise work also has long sales cycles.

## Segments

These are hypotheses, in the proposed order. The [validation plan](#validation-plan) chooses one. Developers expect near-free tools. Validate price with interviews rather than treat a pricing model as decided.

| Segment | Problem | Proposed role |
| --- | --- | --- |
| Solo developers and side projects using Claude Code, Codex, or Cursor | Lost files, git history, and local databases | Adoption and community |
| Startups with 2 to 50 engineers that give agents cloud and database credentials | Deleted production data and leaked secrets | First paying segment |
| Agent platform builders, including sandboxes and agent SaaS | Their customers' agents break things and the platform takes the blame | Embedded API and usage-based OEM offering |
| Media, fintech, and regulated organizations | Irreplaceable assets and compliance audits | Later, high-value contracts with long sales cycles |

## Alternatives

- [Rubrik Agent Cloud](https://www.rubrik.com/company/newsroom/press-releases/26/rubrik-launches-rubrik-agent-cloud-for-anthropics-claude-code), announced June 9, 2026, includes Agent Rewind for Claude Code and Cowork. It offers one-click repository recovery and organization recovery. The sources checked did not describe external database or SaaS recovery.
- [Keycard for Coding Agents](https://www.keycard.ai/blog/announcing-keycard-for-coding-agents/), announced March 19, 2026, checks each tool call against policy. It uses step-up authorization at policy thresholds. The sources checked showed no rollback.
- [moholo-founder/agent-rewind](https://github.com/moholo-founder/agent-rewind) is an MCP interception proxy under Business Source License 1.1. Everyone can use it for non-production work. Production use outside the Additional Use Grant needs a commercial license.
- [PHclaw/agent-rewind](https://github.com/PHclaw/agent-rewind) has an MIT license label. It is a git snapshot CLI, not an MCP proxy.
- Other examples are belay-mcp, chronomcp, and agentsgate. Their adoption is unverified. They were listed on Oct 29, 2026 and have not been checked again.

Actalog targets a readable, cross-vendor log with the state before each action, for teams that Rubrik does not serve. This market gap is a hypothesis. The [validation plan](#validation-plan) tests it.

## Risks

- Harness vendors may cover recovery themselves. Reports of Claude Code `/rewind` and Cursor checkpoints remain unverified here. Cover external systems across vendors, rather than one harness's files. The enterprise recovery offer is listed in [Alternatives](#alternatives).
- Bundled identity competes with the later phases. Use the [build order](#build-order) rather than identity alone as the first offer.
- Tilde.run could expand beyond its sandbox.
- Irreversible actions limit recovery. Apply the [approval and prevention decisions](#product-focus).
- Snapshot storage can be costly for large data. Use the [target-native storage design](design.md#pre-action-snapshots).
- IETF delegation drafts and MCP authorization changes can invalidate early designs. Track them and keep the design flexible.
- Enterprise work needs SOC 2, SSO, and long sales cycles. Start with developers and teams.
- Developers expect near-free tools. Validate price with interviews rather than treat a pricing model as decided.

## Validation plan

- Interview 10 teams. Ask what the agent may do without asking. Ask what it may not do. Ask what happened the last time it failed.
- A qualifying incident is a real incident in the last 30 days that the team fixed by hand.
- Extra questions: did an approval or permission control apply to the action? If yes, did the agent follow the control or bypass it? Count a team when one of its qualifying incidents had no control or a bypassed control. Do not count an incident where the agent followed the control.
- Go: choose this outcome only if all three conditions hold and no Kill or pivot condition holds. At least 3 of 10 teams had a qualifying incident. At least 2 of 10 name a price or accept to be design partners. At least 3 of 10 had a qualifying incident with no control or a bypassed control.
- Kill or pivot: fewer than 3 of 10 teams had a qualifying incident, or most teams say existing approvals or limits are enough.
- Continue: choose this outcome for any other result. Interview 5 more teams. Then decide again for all 15 teams.
- After 15 interviews, check all three conditions. At least 5 of 15 teams had a qualifying incident. At least 3 of 15 name a price or accept to be design partners. At least 5 of 15 had a qualifying incident with no control or a bypassed control. Choose Kill or pivot if any condition fails or most teams say existing approvals or limits are enough. Otherwise, choose Go. Do not choose Continue again.
- Contact goal: 20 to 100 people, starting with 5. Stop rule: on Wed Nov 4, 0 conversations and fewer than 5 messages sent.

## Open decisions

| Decision | Status and question |
| --- | --- |
| License | Open. The [source boundary](#open-source-boundary) is decided, but the license is not. |
| First paying segment | Leaning toward the startup segment above. Which single segment should Actalog serve first? |
| Capture before action | Which surfaces let Actalog capture state before an action without blocking the action? |

Technical questions stay with the [planned design](design.md#open-questions) and the [extension contract](extensions.md#open-questions).
