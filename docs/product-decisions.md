# Product decisions

This file defines product intent and scope. See [planned design](design.md) for technical requirements and [current architecture](architecture.md) for implemented behavior.

## Purpose and problem

The broader product goal is to validate AI agent actions before they run, with a signed log of what happened. ACT-6 covers capture, correlated records, and a feedback channel. ACT-8 owns classification, validation, qualification, judging, and evaluation. Coding and operations agents act with real credentials. Mistakes can cause permanent loss. Approval prompts and human monitoring do not scale.

The goal is a system of record for agent identity, permissions, and actions, not an add-on behind an IdP. It must answer who acted, what the task permits, what happened, whether the next action matches the delegated task, and how to reverse a supported action. Agents act for humans across tools that no single vendor owns. Revoking a token alone does not reverse an action. The identity and permissions layer remains a later product goal, outside ACT-6. The signed log will record the delegated task and validation evidence. This evidence will show why the agent erred and why validation did not stop it.

ACT-6 session keys provide deterministic correlation, not authentication or reusable identity. Native session IDs identify sessions. Agent IDs identify agents within those sessions. Unknown bindings remain unbound.

## Validation and ownership

These validation goals belong to ACT-8, not ACT-6. ACT-6 supplies only a block capability tied to one pending event. It does not supply a session hold or a hold/resume product.

The judges run in the hosted system.

- Actalog leads with prevention and validation. Before the agent acts, it checks task match. It judges the likelihood of success or failure for the operator. Teams and individuals can then delegate destructive or irreversible tasks to an agent. They can give the agent more ownership. The agent can act without active supervision. Actalog is not a firewall. It builds validation that reduces the risk and the impact of destructive or irreversible actions.
- Judge risk by impact and the likelihood of success or failure. Reversibility does not lower risk. A database migration rollback can cause data loss or downtime.
- Validation judges a simple file or database table read as low risk and lets it run.
- When a check cannot reach a confident decision, use the [next validation step](design.md#policy). If the last step is still uncertain, apply the [last resort rule](#last-resort). Improve the checks when user data shows gaps.
- Use blocking and human escalation only as a [last resort](#last-resort). Constant approval prompts cause decision fatigue and mistakes. Uncertainty or a failed check does not automatically require human approval. On a validation error or timeout, an unavailable judge or relay, a record-write failure or another Actalog error, fail open and report the gap. This does not apply when an earlier step was uncertain and the last step fails, because the doubt remains. A failed or unsupported required snapshot does not fail open. Apply the [last resort rule](#last-resort) in both cases. If an extension that the operator marked as required fails at startup, [refuse the session](extensions.md#load-process). ACT-8 must assess risk even when the action matches the task. Buying the requested domain at too high a price is a failure for the operator, but ACT-8 does not automatically hold purchases.
- Undo is the safety net. Recover if something still fails.
- Actalog provides validation as a service to agents already in use. It fills gaps in their checks against the delegated task. It does not require a new frontier model. This work happens after launch. It is not model training or pre-launch testing.
- Playgrounds, environments, and sandboxes are internal fidelity tools. A sandbox can support validation by running a destructive or irreversible task in a controlled way.
- Actalog builds controls that are specific to payments. Payment providers have their own checks. Actalog does not depend on those checks.

### Last resort

Operators and users should be able to trust agents with end-to-end workflows. Customer trust is Actalog's most important asset. Actalog must therefore avoid needless prompts, but it must not proceed on its own when no safe path remains.

This rule applies when a required snapshot fails, when the target does not support a required snapshot, or when the last validation step is still uncertain. It also applies when an earlier step was uncertain and the last step returns an error or times out.

1. Do not run the action. Tell the agent why, so that it can take another safe path if one exists.
2. The agent that performs the task evaluates whether another option or safe path remains. Actalog does not determine this itself.
3. From the agent's evaluation, the Actalog judge decides whether to ask the operator or user. If no safe path remains, it must ask them to confirm whether to proceed. Earlier steps do not remove this requirement. State what failed or remains uncertain. If no snapshot exists, state that too.

## Open source boundary

- Build first and publish source later, not at the first release. Later publication includes the thin hook, relay, MCP server, redaction, identity and permissions layer, records, reports, signed log specification, and verifier.
- These parts remain closed source: undo, extensions and their interface contract, Actalog-built integrations outside the parts listed above, and the engine that runs and manages them.
- Only Actalog builds extensions.
- Reason for the open parts: open trust layers help people trust Actalog. Open layers let companies and individuals build on Actalog.
- Reason for the closed parts: open extensions and the other closed integrations give other people what they need to build a replacement. Those tested integrations are the hard part.

The source boundary is decided. The license is not.

## Recovery decisions

See the [CLI decisions](../cli/docs/adr/), [Git safety limits](../cli/docs/architecture.md#supported-repositories-and-safety), [Postgres demo limits](../cli/docs/architecture.md#postgres-recovery-demo) and [JSON result contract](../cli/docs/architecture.md#json-result-contract).

- Only snapshots and backups are local-only today. Which remote storage solution should they use?
- Apply dashboard defaults first. Let repository or directory settings override those defaults. This gives users shared defaults and local control. This hierarchy is planned, not built.

## Product claims

- Do not write that Actalog has no code. Do not write that undo works before it works.
- Do not write that human approval gates are the main control.
- Do not present playgrounds, environments, or sandboxes as the sold headline.
- Do not claim that nobody else offers undo.
- Do not describe a destructive action as easy to reverse. A database restore can lose data and cause downtime. Do not rank a database delete as less serious than an unwanted payment.

## First release

The first release is the MVP. ACT-6 is the current capture experiment. The following scope is planned, not a list of shipped features.

- Claude Code is the only harness. Cover the complete agreed event set. Use the [common adapter interface](adr/0006-harness-adapters.md) with native hooks and the relay. No MCP proxy or `actalog run` wrapper is needed.
- Cursor, Codex CLI, OpenCode, Grok Bot (including the cooperative skill) and all other harnesses are for later releases.
- Teams, organizations and individuals connect through the hosted GUI or hosted Actalog MCP server. The hosted timeline is the first GUI. Clerk is the OAuth 2.1 authorization provider. This server is not an MCP proxy.
- The relay uses SQLite (`modernc.org/sqlite`, pure Go) only as a durable local delivery queue. A sender delivers queued events to the hosted system. It writes them to hosted Postgres before returning feedback. See the [implementation gap](../cli/docs/capture-contract.md).
- The CLI, hosted MCP server and GUI read the same [remote records](nfr/product.md#release-constraints) from hosted Postgres, not from the relay or its outbox.
- A record exists only when it is durable in the hosted store and reachable through every interface. An event that is only in the outbox is queued. It does not exist as a record.
- [Release constraints](nfr/product.md#release-constraints) include the approved ACT-6 distribution safeguards.

Out of scope for the first release:

- Payment and message adapters, including Slack/email "unsend".
- Arbitrary SaaS APIs, enterprise SSO, and Windows.
- Customer-held copies of the signed log.
- The separate [signed log verifier](design.md#log-verification). It remains planned at low priority.

Technical questions stay with the [planned design](design.md#open-questions) and the [extension contract](extensions.md#open-questions).
