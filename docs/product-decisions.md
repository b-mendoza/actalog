# Product decisions

This file defines product intent, scope, and decisions. Its text rules apply to all product text. Update it when a decision changes. See [planned design](design.md) for technical requirements.

## Purpose and problem

The broader product goal is to validate AI agent actions before they run, with a signed log of what happened. ACT-6 covers capture, correlated records, and a feedback channel. ACT-8 owns classification, validation, qualification, judging, and evaluation. Coding and operations agents act with real credentials. Mistakes can cause permanent loss. Approval prompts and human monitoring do not scale.

The goal is a system of record for agent identity, permissions, and actions, not an add-on behind an IdP. It must answer who acted, what the task permits, what happened, whether the next action matches the delegated task, and how to reverse a supported action. Agents act for humans across tools that no single vendor owns. Revoking a token alone does not reverse an action. The identity and permissions layer remains a later product goal, outside ACT-6. The signed log will record the delegated task and validation evidence. This evidence will show why the agent erred and why validation did not stop it.

ACT-6 session keys provide deterministic correlation, not authentication or reusable identity. Native session IDs identify sessions. Agent IDs identify agents within those sessions. Unknown bindings remain unbound.

## Validation and ownership

These validation goals belong to ACT-8, not ACT-6. ACT-6 supplies only a block capability tied to one pending event. It does not supply a session hold or a hold/resume product.

Validation uses [hosted judges](adr/0004-hosted-judges.md).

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

See the [CLI decisions](../cli/docs/adr/) and the [JSON result contract](../cli/docs/architecture.md#json-result-contract).
See [Git recovery](../cli/docs/architecture.md#git-recovery) for current behavior and limits.

1. Never capture Git-ignored untracked files. Honor Git defaults. A tracked file remains in scope even if an ignore pattern matches its name. See [capture rules](../cli/docs/architecture.md#supported-repositories-and-safety).
2. Add paid remote or cloud storage later so users can restore on another device. Remote storage is planned, not built.
3. Apply dashboard defaults first. Let repository or directory settings override those defaults. This gives users shared defaults and local control. This hierarchy is planned, not built.
4. Accept only `actalog_demo_*` databases in the [Postgres demo](../cli/docs/architecture.md#postgres-recovery-demo) to limit destructive tests to named targets. Refuse targets with database-level attributes the demo cannot restore to prevent silent loss.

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

The first release is the Phase 1 MVP. Claude Code is its only harness. ACT-6 is the current capture experiment, not the entire milestone. The estimates below assume about 4 to 6 weeks of solo work. They do not expand ACT-6.

1. **Capture and feedback (week 1).** Cover the agreed Claude Code events, including shell hooks. Send every intercepted action to the hosted system. Correlate events and return feedback. Unsigned records suffice only for this intermediate step. ACT-6 also requires [release integrity](../cli/docs/nfr/requirements.md#distribution), not yet delivered.
2. **[Policy](design.md#policy) (week 2).** Apply project or user rules and defaults. Classify filesystem, Git, SQL and S3 actions. Outside ACT-6, use the CLI queue for `require-approval`.
3. **[Filesystem and Git](design.md#local-filesystem-and-git) (week 3).** Protect Git, snapshot before actions and support [CLI rollback](design.md#timeline-and-rollback) for both targets.
4. **[Postgres](design.md#postgres) and [object storage](design.md#s3--r2) (weeks 4 to 5).** Support pre-action snapshots and restores on Neon, Supabase, S3 and R2.
5. **Hosted access and [signed log](design.md#signed-log) (weeks 5 to 6).** Give individuals, teams and organizations remote access through the [timeline](design.md#timeline-and-rollback), the first GUI, and the [hosted MCP server](adr/0003-hosted-mcp.md). Include team access to the signed log.

Exit only when Claude Code and all listed targets work, including reversal of destructive actions. Which surfaces allow pre-action capture without blocking the action?

Excluded: all other harnesses, an MCP proxy, payment and message adapters (including Slack or email “unsend”), arbitrary SaaS APIs, enterprise SSO and Windows.

## Build order

Capture and recovery support the validation goal. Bundled offerings such as AWS AgentCore and Microsoft Agent 365 make identity alone a poor first offer and compete with later work. See the [stack decision](adr/0006-service-stack.md).

Grok Bot, Codex CLI, Cursor, OpenCode and other harnesses are future integrations. The cooperative Grok Bot proposal is an exception to full coverage. A skill would ask for hosted MCP reports before and after high-impact actions, with same-turn feedback. Skipped calls are invisible. This offers no independent complete capture, individual-plan pre-action hook, automatic next-turn injection or skill-enforced block.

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
