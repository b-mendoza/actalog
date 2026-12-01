# Product decisions

This file defines product intent, scope, and decisions. Its text rules apply to all product text. Update it when a decision changes. See [planned design](design.md) for technical requirements.

## Purpose and problem

The broader product goal is to validate AI agent actions before they run, with a signed log of what happened. ACT-6 covers capture, correlated records, and a feedback channel. ACT-8 owns classification, validation, qualification, judging, and evaluation. Coding and operations agents act with real credentials. Mistakes can cause permanent loss. Approval prompts and human monitoring do not scale.

The goal is a system of record for agent identity, permissions, and actions, not an add-on behind an IdP. It must answer who acted, what the task permits, what happened, whether the next action matches the delegated task, and how to reverse a supported action. Agents act for humans across tools that no single vendor owns. Revoking a token alone does not reverse an action. The identity and permissions layer remains a later product goal, outside ACT-6. The signed log will record the delegated task and validation evidence. This evidence will show why the agent erred and why validation did not stop it.

ACT-6 session keys provide deterministic correlation, not authentication or reusable identity. Native session IDs identify sessions. Agent IDs identify agents within those sessions. Unknown bindings remain unbound.

## Validation and ownership

These validation goals belong to ACT-8, not ACT-6. ACT-6 supplies only a block capability tied to one pending event. It does not supply a session hold or a hold/resume product.

The judges run in the hosted system. A judge that uses the user's own Claude Code subscription or a local model is a later option.

- Actalog leads with prevention and validation. Before the agent acts, it checks task match. It judges the likelihood of success or failure for the operator. Teams and individuals can then delegate destructive or irreversible tasks to an agent. They can give the agent more ownership. The agent can act without active supervision. Actalog is not a firewall. It builds validation that reduces the risk and the impact of destructive or irreversible actions.
- Judge risk by impact and the likelihood of success or failure. Reversibility does not lower risk. A database migration rollback can cause data loss or downtime.
- Validation judges a simple file or database table read as low risk and lets it run.
- When a check cannot reach a confident decision, use the [next validation step](design.md#policy). Improve the checks when user data shows gaps.
- Use blocking and human escalation only as a last resort. Constant approval prompts cause decision fatigue and mistakes. Uncertainty or a failed check does not automatically require human approval. Fail open and report the gap on Actalog errors, timeouts, relay failure, record-write failure, or judge unavailability. ACT-8 must assess risk even when the action matches the task. Buying the requested domain at too high a price is a failure for the operator, but ACT-8 does not automatically hold purchases.
- Undo is the safety net. Recover if something still fails.
- Actalog provides validation as a service to agents already in use. It fills gaps in their checks against the delegated task. It does not require a new frontier model. This work happens after launch. It is not model training or pre-launch testing.
- Playgrounds, environments, and sandboxes are internal fidelity tools. A sandbox can support validation by running a destructive or irreversible task in a controlled way.
- Actalog builds controls that are specific to payments. Payment providers have their own checks. Actalog does not depend on those checks. Stripe Link Agent Wallet asks the customer to approve a spend request before the agent gets a payment credential. Source: https://docs.stripe.com/agentic-commerce/agents/link-agent-wallet/use-link-wallet-pay-online

## Open source boundary

- Build first and publish source later, not at the first release. Later publication includes the thin local hook, relay, MCP server, redaction, identity and permissions layer, records, reports, signed log specification, and verifier.
- These parts remain closed source: undo, extensions and their interface contract, Actalog-built integrations outside the parts listed above, and the engine that runs and manages them.
- Only Actalog builds extensions.
- Reason for the open parts: open trust layers help people trust Actalog. Competitors such as Keycard and Agent Fabriq already exist. A closed version of these layers adds no value. Open layers let companies and individuals build on Actalog instead of paying for a competitor service.
- Reason for the closed parts: open extensions and the other closed integrations give other people what they need to build a replacement. Those tested integrations are the hard part.

The source boundary is decided. The license is not.

## Recovery decisions

See the [architecture decision records](adr/) and the [JSON result contract](../cli/docs/architecture.md#json-result-contract).
See [Git recovery](../cli/docs/architecture.md#git-recovery) for current behavior and limits.

1. Never capture Git-ignored untracked files. Honor Git defaults. A tracked file remains in scope even if an ignore pattern matches its name. See [capture rules](../cli/docs/architecture.md#supported-repositories-and-safety).
2. Add paid remote or cloud storage later so users can restore on another device. Remote storage is planned, not built.
3. Apply dashboard defaults first. Let repository or directory settings override those defaults. This gives users shared defaults and local control. This hierarchy is planned, not built.
4. Accept only `actalog_demo_*` databases in the [Postgres demo](../cli/docs/architecture.md#postgres-recovery-demo) to limit destructive tests to named targets. Refuse targets with database-level attributes the demo cannot restore to prevent silent loss.

## Engineering decisions

- Follow the [guidance for local end-to-end tests and feature flags](agent/testing.md#local-end-to-end-tests).
- Follow the [design rules for third-party integrations](agent/code-design.md#third-party-integrations) and the [OpenTelemetry GenAI integration guidance](../cli/docs/capture-contract.md#opentelemetry-genai-mapping).
- Follow the [Go database access convention](../cli/docs/conventions.md#database-access).

## Text rules

- Use the terms in the [glossary](../GLOSSARY.md). Do not write a word that the glossary lists under _Avoid_.
- Pitch and application text describes what Actalog does and what Actalog builds. Describe the validation outcome.
- Do not write that Actalog has no code. Do not write that undo works before it works.
- Do not write that human approval gates are the main control.
- Do not present playgrounds, environments, or sandboxes as the sold headline.
- Do not write "nobody does undo". Name Rubrik and the open source and source-available tools in [Alternatives](#alternatives).
- Factual references, such as `docs/architecture.md`, stay exact with the code. Never copy their status lines into pitch text.
- Sign outreach with "Bryan" only. Write "teams", not "small teams".
- Do not describe a destructive action as easy to reverse. A database restore can lose data and cause downtime. Do not rank a database delete as less serious than an unwanted payment.

## First release

ACT-6 is the current experiment. Its planned first-release scope is the list below. The [build order](#build-order) adds no requirement to ACT-6.

- The hook connects to the relay through one shared private Unix path. Thin adapters and one-time native setup use this path. Normal launch commands stay unchanged. No wrapper is required.
- Claude Code and cooperative Grok Bot. Complete coverage of the agreed Claude Code event set remains a delivery requirement. Adapters for Codex CLI and Cursor come later.
- Teams, organizations, and individuals connect remotely through the hosted GUI or the hosted Actalog MCP server. The hosted timeline is the first GUI. Clerk is the OAuth 2.1 authorization provider. The Actalog MCP server is not an MCP proxy. The optional proxy is deferred.
- Grok Bot is an explicit exception to the requirement for complete coverage of an integration's event set. A skill asks the Bot to report before and after high-impact actions through the hosted MCP server. The server returns feedback in the same turn. Skipped calls are invisible. This path does not provide independent complete capture, an individual-plan pre-action hook, automatic next-turn injection, or skill-enforced blocking.
- The relay bundles only SQLite (`modernc.org/sqlite`, pure Go), as a local durable outbox. A sender pushes queued events to the hosted system. The hosted system persists the events in hosted Postgres. It then returns the response that steers the agent.
- The GUI and the hosted MCP server read records only from hosted Postgres. They do not read the relay or its SQLite outbox.
- A record exists only when it is durable in the hosted store and reachable through every interface. An event that is only in the outbox is queued. It does not exist as a record.
- Signed releases, published checksums, and install hash pinning are approved ACT-6 requirements. They are not yet delivered or published.

Out of scope for the first release and the MVP:

- Payment and message adapters, including Slack/email "unsend".
- Arbitrary SaaS APIs, enterprise SSO, and Windows.

## Build order

The broader product offer leads with validation. The roadmap below starts with recovery that developers can use. Bundled identity offers such as AWS AgentCore and Microsoft Agent 365 make identity alone a poor first offer. Bundled identity also competes with the later phases. This order does not remove identity or validation from the broader product scope.

The MVP stack decision is Go for the backend/CLI and TypeScript/React for the frontend. This choice can change. It must support a fast local CLI and proxy, solid SQL parsing, and easy distribution on macOS and Linux.

### Phase 1: MVP, about 4 to 6 weeks solo

1. **[Session identity](design.md#agent-identity) and [interception](design.md#interception), week 1.** Support Cursor and Claude Code, including Claude Code shell hooks. Send every intercepted action to the hosted system. An unsigned record is enough at this milestone.
2. **[Policy engine](design.md#policy), week 2.** Implement the rules and defaults for project or user policy with the [settings hierarchy](design.md#settings-hierarchy). Add an approval queue in the CLI. Classify filesystem, git, SQL, and S3 actions.
3. **[Local filesystem and git pre-action snapshots](design.md#local-filesystem-and-git), week 3.** Protect git and support [CLI rollback](design.md#timeline-and-rollback) for both targets.
4. **[Postgres](design.md#postgres) on Neon/Supabase and [S3/R2](design.md#s3--r2), weeks 4 to 5.** Support pre-action snapshots and restores for both targets.
5. **[Signed log](design.md#signed-log), [hosted timeline](design.md#timeline-and-rollback), and [demo](hot-swap-database-demo.md), weeks 5 to 6.** Give teams hosted access to the signed log. Add the local verify command and Codex CLI integration. Replay the "agent deleted prod DB" scenario and reverse it in one command. The demo design specifies the planned local cutover.

Exit the MVP only when every in-scope harness and target works, including reversal of destructive actions. Check the [local verification guarantees and limits](design.md#local-verification-mvp). One question remains open: which surfaces let Actalog capture state before an action without blocking the action?

### Phase 2: Developers and teams

- Add 30-day retention, recovery from multiple machines, and the [paid remote storage](#recovery-decisions) for the Postgres/S3 snapshots.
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

Interviews do not gate build work. Build a small, scoped, useful product that works. Then approach people with that product and do the interviews in this plan. The first ACT-6 experimental users are individuals using CLI harnesses, ADEs, and AI assistants. The startup segment remains the commercial hypothesis, not the ACT-6 experimental audience.

Developers expect near-free tools. Pricing remains open. Use interviews to test price and answer one question: which single paying segment should Actalog serve first? These segments are hypotheses, in the proposed order:

1. Solo developers and side projects using Claude Code, Codex, or Cursor. Problem: Lost files, git history, and local databases. Proposed role: Adoption and community.
2. Startups with 2 to 50 engineers that give agents cloud and database credentials. Problem: Deleted production data and leaked secrets. Proposed role: First paying segment.
3. Agent platform builders, including sandboxes and agent SaaS. Problem: Their customers' agents break things and the platform takes the blame. Proposed role: Embedded API and usage-based OEM offering.
4. Media, fintech, and regulated organizations. Problem: Irreplaceable assets and compliance audits. Proposed role: Later, high-value contracts with long sales cycles.

- Interview 10 teams. Ask what the agent may do without asking. Ask what it may not do. Ask what happened the last time it failed.
- A qualifying incident is a real incident in the last 30 days that the team fixed by hand.
- Extra questions: did an approval or permission control apply to the action? If yes, did the agent follow the control or bypass it? Count a team when one of its qualifying incidents had no control or a bypassed control. Do not count an incident where the agent followed the control.
- After 10 interviews, choose Kill or pivot if fewer than 3 of 10 teams had a qualifying incident. Also choose it if most teams say existing approvals or limits are enough. Otherwise, Go needs both conditions. At least 3 of 10 had a qualifying incident with no control or a bypassed control. At least 2 of 10 name a price or accept to be design partners. For any other result, choose Continue. Interview 5 more teams, then decide for all 15.
- After 15 interviews, Go needs all three conditions. At least 5 of 15 teams had a qualifying incident with no control or a bypassed control. At least 3 of 15 name a price or accept to be design partners. No majority says existing approvals or limits are enough. Otherwise, choose Kill or pivot. Never choose Continue after 15.
- Contact goal: 20 to 100 people, starting with 5.

Technical questions stay with the [planned design](design.md#open-questions) and the [extension contract](extensions.md#open-questions).
