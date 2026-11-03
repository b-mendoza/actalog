# Vision: a net for each agent and each job

## The thesis

Okta won the last era by becoming the place where a company answers "who is this person and what can they access?" Every app plugged into it. It became the system of record for human identity.

The agent era needs the same thing, and the incumbents are not building it. Agents are not users with a different badge. They act at machine speed, on behalf of people, across tools no single vendor owns, and they make mistakes that cost live data and money. Identity for agents has to answer more than "who is this?" It has to answer:

1. **Who is acting?** The agent, the model, the harness, and the person who started it.
2. **What may it do, right now, for this task?** Not a static role. A grant scoped to the task and the intent.
3. **What did it actually do, and why?** A locked record the customer owns and can carry between vendors.
4. **How do I take it back?** Reversal of the action itself, not just revocation of the token.

Today's IdPs handle the first question and part of the second. Actalog starts with the part that identity vendors do not cover well: a net that is built for this agent and this job, so the operator can let the agent finish. The practice world and the checks lead. Take-back and the locked record stay as the safety net. The identity and permissions layer is part of the current scope. It will be open source.

## Why now

- **Agents got real access.** They pay bills, send messages, delete files, and book places. Claude Code, Codex, and Cursor also touch files, git, databases, and cloud storage with real credentials.
- **The incidents are recurring and public.** An agent deleted a production database and its backups (Apr 26, 1,032 HN comments). An agent deleted a `.git` folder (Jun 12). An agent posted its owner's bank details on company Slack (Oct 10). An agent erased a TV season's finished edit and the show moved to 2027 (Oct 14). On Oct 14 alone, an X post described an agent wiping a production DB and its backups with a token it found in a file.
- **Approvals do not scale.** Across 40k game runs, people missed 1 in 3 threats while approving agent commands. More prompts make it worse, not better.
- **Watching does not scale.** A person cannot sit with the agent all day.
- **The standards are still open.** Delegation chains across agents are IETF drafts (Attenuating Agent Tokens, OAuth Actor Chain). The 2026-07-28 MCP spec deprecated Dynamic Client Registration in favor of Client ID Metadata Documents. The rules of agent identity are being written now, which is when a new platform can win.
- **The incumbents are locked to their own ecosystems.** Each identity is native to one place: Entra blueprints (M365), Google SPIFFE identities (Agent Engine), AWS workload identity (AgentCore), Okta Universal Directory. Nothing lets an agent carry one identity across Claude Code, Codex, AWS, and SaaS APIs.

## Build order

The practice world, the checks, and the locked record lead the pitch. Take-back stays as the safety net. The stages below describe build order within the current scope.

### Stage 1: The net for this job

People adopt Actalog because it lets them give an agent the real work without sitting in the chair. For each agent and each task, Actalog builds a practice world, the checks, and a locked record. The net changes when the job changes. A person does not write the rule set. A person does not watch. A person does not approve each step. If the action still goes wrong, Actalog takes it back where it can.

What Actalog holds at the end of stage 1: every agent action, each tied to a per-session identity (agent ID, model, harness, initiating person).

### Stage 2: Agent identity as a first-class object

The per-session keypair grows into a persistent, portable agent identity that follows the agent across harnesses, clouds, and SaaS. Actalog issues it, rotates it, and revokes it. Delegation chains (person to agent to sub-agent) are recorded and enforced, not just logged as informational claims.

### Stage 3: Access management for agents

Actalog becomes where permissions are defined and enforced:

- **Task-scoped grants.** The host builds checks for this task and this intent. Each concrete call is checked against that generated grant. A person does not approve each call.
- **Short-lived, task-scoped credentials** brokered by Actalog, so agents never hold raw secrets.
- **Mid-session revocation with take-back.** Stop an agent and reverse what it already did, across tools. Nothing we found does both.
- **MCP auth that just works** across clients, as a feature of the platform.

### Stage 4: The system of record

Teams run agent identity, generated checks, and the locked record in Actalog. Platforms that host agents embed it through an API. At that point Actalog is the IdP for agents, and the signed action log is the proof every auditor, insurer, and customer asks for.

The order matters. Competing on identity alone on day one means fighting bundled, free offerings (AWS gives AgentCore Identity away inside its runtime; Microsoft bundles Agent 365 into E7). This order does not move the identity and permissions layer out of the current scope.

## Who it is for, in order

Segments are hypotheses. The validation plan in [docs/product-decisions.md](../../docs/product-decisions.md#validation-plan) chooses one.

| Segment | Pain | Role |
|---|---|---|
| People who already let an agent pay, send, delete, or book | A paid bill, a sent email, or a deleted folder that they cannot take back | First audience |
| Solo developers and side projects on Claude Code, Codex, Cursor | Lost files, git history, local DBs | A starting note, not the whole product |
| Startups (2 to 50 engineers) giving agents cloud and DB credentials | Deleted production data, leaked secrets | First paying segment ($50 to $500/mo per team) |
| Agent platform builders (sandboxes, agent SaaS) | Their customers' agents break things and the platform takes the blame | API and usage-based (OEM) |
| Media, fintech, regulated orgs | Irreplaceable assets, compliance audits | High ACV, slow sales. Later. |

## Competitive landscape

### Identity incumbents

| Vendor | What it ships for agents | Where it falls short |
|---|---|---|
| Okta / Auth0 | Auth for MCP, On-Behalf-Of token exchange, Cross App Access (XAA) | XAA needs an enterprise IdP admin. Priced per human MAU (Auth0 AI Agents add-on is +50% of base). No undo found. |
| Microsoft Entra Agent ID | Agent identities and blueprints, Conditional Access for agents, governance | Security and governance need Agent 365 at $15/user/month or M365 E7. Cap of 250 agent identities per non-Microsoft blueprint. Tied to M365. |
| AWS AgentCore Identity | Workload identities, token vault, OAuth, Cedar policy | Free only inside AgentCore Runtime or Gateway. Allow/deny at the Gateway, no rollback found. |
| Google Cloud Agent Identity | SPIFFE ID with managed X.509 cert for agents on Agent Engine | Tied to Google's runtime, does not follow the agent outside GCP. |
| Ping, CyberArk, SailPoint | Runtime gateways, privileged access, discovery and governance | Enterprise sales motions, no public developer tier found, no undo found. |

### Agent identity startups

Keycard, Aembit, Descope, Stytch and WorkOS cover MCP auth and short-lived tokens well. None we found ship reversible actions or a portable signed log. Pricing leaves a gap for developers: Keycard jumps from a free tier to $500/mo, Descope paid starts at $249/mo with 1 week of audit retention on Free. The category is consolidating fast (reported, unverified: Cisco closed Astrix, SailPoint acquired Entro, Snowflake agreed to acquire Natoma).

### Point tools

| Category | Examples | Gap |
|---|---|---|
| Transactional FS sandbox | **Tilde.run** (closest competitor) | Versioned files inside its own sandbox only. No external DBs or SaaS. |
| Agent sandboxes | Agent37, OneCLI, Runtime, Pi pod | Protect the host machine, not the prod DB, S3 or Slack the agent reaches over the network |
| Agent firewalls / MCP gateways | Claw Patrol, Bulwark, Armour | Block only. Once a call is allowed it cannot be taken back. |
| Credential brokers | OneCLI vault, Kontext CLI | Stop the found-token scenario, no recovery when a legitimate credential does damage |
| Audit / evidence | Halo | Records what happened, cannot reverse it |
| Agent identity | Agent Passport | Who the agent is, no action control |
| Platform containment | Microsoft Execution Containers (MXC) | Windows-only, local only |
| Backups | DB snapshots, Time Machine, git | Not tied to agent actions, coarse restores, and in the Apr 26 incident the backups were deleted too |
| Enterprise undo | **Rubrik Agent Cloud** (Agent Rewind, Claude Code and Cowork, announced Jun 9, 2026) | Recovers repositories and orgs. The sources we checked do not describe recovery for external databases or SaaS. Source: https://www.rubrik.com/company/newsroom/press-releases/26/rubrik-launches-rubrik-agent-cloud-for-anthropics-claude-code |
| Policy for coding agents | **Keycard for Coding Agents** (Mar 19, 2026) | Checks each tool call against a policy. It uses step-up authorization when an action crosses a policy threshold. The sources we checked show no rollback. Source: https://www.keycard.ai/blog/announcing-keycard-for-coding-agents/ |

### Why they fall short

Most incumbents prevent actions and log them. Rubrik reverses actions for enterprises. Actalog aims at a net that is built for this agent and this job. Take-back and a locked record stay as the safety net. This claim is a hypothesis until the interviews confirm it.

## Risks we take seriously

- **Harness vendors already ship checkpoints** (Claude Code /rewind, Cursor checkpoints). This claim is unverified today. Answer: cover everyday actions and external systems across vendors, which no single harness will own.
- **Platforms bundle identity for free** (AWS AgentCore, Microsoft Agent 365). Answer: lead with what they do not ship, and stay cross-vendor.
- **Tilde.run expands outward** from its sandbox.
- **Some actions cannot be taken back.** Payments, sent messages, external API side effects. We say so plainly. The practice world runs first. The locked record still shows that they happened, and why. Actalog does not hold them for a person to approve.
- **Snapshot storage cost** on large data. Use the target's own branching or versioning, not copies.
- **Standards move.** IETF delegation drafts and MCP auth changes can invalidate early designs. Build on the drafts, stay flexible.
- **Enterprise needs SOC 2, SSO and sales cycles.** Start with people who already let an agent act.
- **Developers expect near-free.** Charge for the hosted log, team views, and retention, not the core.
