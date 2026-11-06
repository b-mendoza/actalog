# Product decisions

This file defines product intent, scope, and decisions. Its text rules apply to all product text. Update it when a decision changes. See [planned design](design.md) for technical requirements.

## Purpose and problem

Actalog validates AI agent actions before they run, with a signed log of what happened. Coding and operations agents act with real credentials. Mistakes can cause permanent loss. Approval prompts and human monitoring do not scale.

The goal is a system of record for agent identity, permissions, and actions, not an add-on behind an IdP. It must answer who acted, what the task permits, what happened, whether the next action matches the delegated task, and how to reverse a supported action. Agents act for humans across tools that no single vendor owns. Revoking a token alone does not reverse an action. The identity and permissions layer is part of the current scope. The signed log records the delegated task and validation evidence. This evidence shows why the agent erred and why validation did not stop it.

## Validation and ownership

- Actalog leads with prevention and validation. Before the agent acts, it checks task match. It judges the likelihood of success or failure for the operator. Teams and individuals can then delegate destructive or irreversible tasks to an agent. They can give the agent more ownership. The agent can act without active supervision. Actalog is not a firewall. Blocking is not its main control. It builds validation that reduces the risk and the impact of destructive or irreversible actions.
- Judge risk by impact and the likelihood of success or failure. Reversibility does not lower risk. A database migration rollback can cause data loss or downtime.
- Validation judges a simple file or database table read as low risk and lets it run.
- Validation escalates. It starts with a fast, low-cost check. When that check cannot reach a confident decision, a slower and more expensive check runs. Improve the checks when user data shows gaps.
- Validation asks a human only when risk is high or the outcome is uncertain. If validation cannot run, returns an error, or cannot reach a confident decision, hold the action for human approval. Constant approval prompts cause decision fatigue and mistakes.
- A correct, on-task action can still be a failure. Buying the requested domain at a price that is too high is a failure for the operator. Validation must hold that purchase and ask a human.
- Undo is the safety net. Recover if something still fails.
- Actalog provides validation as a service to agents already in use. It fills gaps in their checks against the delegated task. It does not require a new frontier model. This work happens after launch. It is not model training or pre-launch testing.
- Playgrounds, environments, and sandboxes are internal fidelity tools. A sandbox can support validation by running a destructive or irreversible task in a controlled way.
- Actalog builds controls that are specific to payments. Payment providers have their own checks. Actalog does not depend on those checks. Stripe Link Agent Wallet asks the customer to approve a spend request before the agent gets a payment credential. Source: https://docs.stripe.com/agentic-commerce/agents/link-agent-wallet/use-link-wallet-pay-online

## Open source boundary

- These parts are open source from the first commit: the identity and permissions layer, the signed log specification and the verifier.
- These parts are closed source: undo, extensions and their interface contract, the integrations that Actalog builds, and the engine that runs and manages them.
- Only Actalog builds extensions.
- Reason for the open parts: open trust layers help people trust Actalog from the start. Competitors such as Keycard and Agent Fabriq already exist. A closed version of these layers adds no value. Open layers let companies and individuals build on Actalog instead of paying for a competitor service.
- Reason for the closed parts: open extensions and integrations give other people what they need to build a replacement. The tested integrations are the hard part.

The source boundary is decided. The license is not.

## Recovery decisions

These decisions define the recovery product.
See [Git recovery](../cli/docs/architecture.md#git-recovery), the [JSON result contract](../cli/docs/architecture.md#json-result-contract), and the [Postgres demo](../cli/docs/architecture.md#postgres-recovery-demo) for current behavior and limits.

1. Use native Git stash objects, refs, and bundles instead of custom snapshot trees. Reuse Git's tested behavior.
2. Apply Git rollback on top of current state. Never move HEAD or force an overwrite of conflicting work. Do not delete files to clear a conflict. Let Git report conflicts for the agent or user to resolve. This protects current work from data loss. Agents can resolve conflicts well. Native apply can update or remove clean tracked files as part of the saved change.
3. Never capture Git-ignored untracked files. Honor Git defaults. A tracked file remains in scope even if an ignore pattern matches its name.
4. Keep durable snapshots outside the project's Git directory. They must survive project deletion. Add paid remote or cloud storage later so users can restore on another device. Remote storage is planned, not built.
5. Use a random UUID v4 as the snapshot ID. Name the private ref `refs/actalog/snapshots/<uuid>` and the bundle `<uuid>.bundle`. The bundle pins the stash commit SHA as the integrity check. This separates snapshot identity from Git content identity.
6. Treat agents as first-class callers. Return one stable JSON result with error codes and structured next actions. Agents must not need to parse prose to choose the next action.
7. Apply dashboard defaults first. Let repository or directory settings override those defaults. This gives users shared defaults and local control. This hierarchy is planned, not built.
8. Limit Postgres demo targets to `actalog_demo_*` databases. Refuse database-level attributes that the demo cannot restore. This limits destructive tests to named demo targets and avoids silent loss of those attributes. Maintenance and snapshot databases remain necessary for recovery.

## Names and terms

The public name is Actalog. "Bedrock" was the codename.

- Write "signed log". Do not write "signed record".
- Write "identity and permissions layer". Do not write "identity and access layer".
- Write "signed log specification". Do not write "signed records specification".
- Call an Actalog extension package an "extension". Do not call it a "plugin".

## Text rules

- Pitch and application text describes what Actalog does and what Actalog builds. Describe the validation outcome.
- Do not write that Actalog has no code. Do not write that undo works before it works.
- Do not write that human approval gates are the main control.
- Do not present playgrounds, environments, or sandboxes as the sold headline.
- Do not write "nobody does undo". Name Rubrik and the open source and source-available tools in [Alternatives](#alternatives).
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

## Build order

The product offer leads with validation. Early build work still starts with recovery that developers can use. Bundled identity offers such as AWS AgentCore and Microsoft Agent 365 make identity alone a poor first offer. Bundled identity also competes with the later phases. This order does not remove identity or validation from scope.

The MVP stack decision is Go for the backend/CLI and TypeScript/React for the frontend. This choice can change. It must support a fast local CLI and proxy, solid SQL parsing, and easy distribution on macOS and Linux.

One constraint remains open: which surfaces let Actalog capture state before an action without blocking the action?

### Phase 1: MVP, about 4 to 6 weeks solo

1. **Session and interception, week 1.** Build the [interception flow](design.md#interception) for Cursor and Claude Code, including Claude Code shell hooks and [session identity](design.md#agent-identity). Write every intercepted action to a local log. An unsigned log is enough at this milestone.
2. **Policy engine, week 2.** Build the [settings hierarchy](design.md#settings-hierarchy) and [policy rules and defaults](design.md#policy). Add an approval queue in the CLI. Classify filesystem, git, SQL, and S3 actions.
3. **Local filesystem and git snapshots, week 3.** Build [local snapshots and git protection](design.md#local-filesystem-and-git) and [CLI rollback](design.md#timeline-and-rollback) for these targets.
4. **Postgres and S3/R2, weeks 4 to 5.** Build the [database](design.md#postgres) and [object storage](design.md#s3--r2) snapshot and restore mechanisms.
5. **Signed log, timeline, and demo, weeks 5 to 6.** Complete the [signed log](design.md#signed-log), local verify command, and [timeline UI](design.md#timeline-and-rollback). Add Codex CLI integration. Replay the "agent deleted prod DB" scenario and reverse it in one command. A planned local cutover design for that replay is in the [hot-swap database demo](hot-swap-database-demo.md).

Exit only when every in-scope harness and target works, including reversal of destructive actions. Check the [local verification guarantees and limits](design.md#local-verification-mvp).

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

Offer an API for sandbox and agent-SaaS vendors to embed identity, validation, and undo, with company-wide identity, policy, approvals, and audit. Address enterprise SSO, SOC 2, longer retention, and compliance exports. Enterprise work also has long sales cycles.

## Alternatives

- [Rubrik Agent Cloud](https://www.rubrik.com/company/newsroom/press-releases/26/rubrik-launches-rubrik-agent-cloud-for-anthropics-claude-code) includes Agent Rewind for Claude Code and Cowork. It offers one-click repository recovery and organization recovery. The sources checked did not describe external database or SaaS recovery.
- [Keycard for Coding Agents](https://www.keycard.ai/blog/announcing-keycard-for-coding-agents/) checks each tool call against policy. It uses step-up authorization at policy thresholds. The sources checked showed no rollback.
- [moholo-founder/agent-rewind](https://github.com/moholo-founder/agent-rewind) is an MCP interception proxy under Business Source License 1.1. Everyone can use it for non-production work. Production use outside the Additional Use Grant needs a commercial license.
- [PHclaw/agent-rewind](https://github.com/PHclaw/agent-rewind) has an MIT license label. It is a git snapshot CLI, not an MCP proxy.
- Other examples are belay-mcp, chronomcp, and agentsgate. Their adoption is unverified. They were listed on Oct 29, 2026 and have not been checked again.

Actalog targets validation before action, plus a readable, cross-vendor log with the state before each action, for teams that Rubrik does not serve. This market gap is a hypothesis. The [interview plan](#interview-plan) tests it.

- Harness vendors may cover recovery themselves. Reports of Claude Code `/rewind` and Cursor checkpoints remain unverified here. Cover external systems across vendors, rather than one harness's files.
- Tilde.run could expand beyond its sandbox.

## Interview plan

Complete 10 to 15 interviews before more build work.

These segments are hypotheses, in the proposed order. Choose one through this interview plan. Developers expect near-free tools. Test price with interviews rather than treat a pricing model as decided.

| Segment                                                                         | Problem                                                               | Proposed role                                      |
| ------------------------------------------------------------------------------- | --------------------------------------------------------------------- | -------------------------------------------------- |
| Solo developers and side projects using Claude Code, Codex, or Cursor           | Lost files, git history, and local databases                          | Adoption and community                             |
| Startups with 2 to 50 engineers that give agents cloud and database credentials | Deleted production data and leaked secrets                            | First paying segment                               |
| Agent platform builders, including sandboxes and agent SaaS                     | Their customers' agents break things and the platform takes the blame | Embedded API and usage-based OEM offering          |
| Media, fintech, and regulated organizations                                     | Irreplaceable assets and compliance audits                            | Later, high-value contracts with long sales cycles |

The startup segment is the current preference. Which single segment should Actalog serve first?

- Interview 10 teams. Ask what the agent may do without asking. Ask what it may not do. Ask what happened the last time it failed.
- A qualifying incident is a real incident in the last 30 days that the team fixed by hand.
- Extra questions: did an approval or permission control apply to the action? If yes, did the agent follow the control or bypass it? Count a team when one of its qualifying incidents had no control or a bypassed control. Do not count an incident where the agent followed the control.
- After 10 interviews, choose Kill or pivot if fewer than 3 of 10 teams had a qualifying incident. Also choose it if most teams say existing approvals or limits are enough. Otherwise, Go needs both conditions. At least 3 of 10 had a qualifying incident with no control or a bypassed control. At least 2 of 10 name a price or accept to be design partners. For any other result, choose Continue. Interview 5 more teams, then decide for all 15.
- After 15 interviews, Go needs all three conditions. At least 5 of 15 teams had a qualifying incident with no control or a bypassed control. At least 3 of 15 name a price or accept to be design partners. No majority says existing approvals or limits are enough. Otherwise, choose Kill or pivot. Never choose Continue after 15.
- Contact goal: 20 to 100 people, starting with 5.

Technical questions stay with the [planned design](design.md#open-questions) and the [extension contract](extensions.md#open-questions).
