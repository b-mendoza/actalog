# Architecture

This document describes the design that Actalog follows. The identity and permissions layer is part of the current scope. It will be open source. [../../docs/architecture.md](../../docs/architecture.md) describes the current code. See [ROADMAP.md](ROADMAP.md#open-decisions) for the first-build stack decision. Names such as `bedrock run` are working names tied to the private Bedrock codename.

## Design principles

1. **Build the net for this job.** For each agent and each task, the host builds a practice world, the checks, and a locked record. The net changes when the job changes. A person does not write the rule set.
2. **Practice first.** The agent does the work in the practice world before it touches the real thing. The checks look at what it does and why.
3. **Nobody watches. Nobody approves each step.** The host does not hold an action for a person to click yes.
4. **Use the target's own versioning.** Neon/Supabase branches, S3/R2 object versions, git objects, and copy-on-write files. Never bulk-copy data we do not need to.
5. **Every action has an owner.** No action is recorded without the agent ID, model, harness, and initiating person attached.
6. **Tamper-evident, customer-owned log.** The log is hash-chained and signed, and it belongs to the customer, not to any one vendor's console.
7. **Honest about limits.** A real payment or a sent message cannot be taken back. The locked record still shows that they happened, and why.

## System overview

```mermaid
flowchart LR
    P["Person starts the job"] -->|starts session| HOST["Host"]
    A["Agent"] -->|task and tool calls| HOST

    subgraph Core["Actalog core"]
        ID["Session identity: keypair + claims"]
        NET["Generated net for this agent and this job"]
        PW["Practice world"]
        CHK["Checks"]
        LOG["Hash-chained signed log"]
        TB["Take-back"]
    end

    HOST --> NET
    NET --> PW
    NET --> CHK
    NET --> LOG
    ID --> LOG
    A --> PW
    PW --> CHK
    CHK -->|looks right| EXEC["Real action"]
    CHK -->|stop| LOG
    EXEC --> LOG
    EXEC --> TB
    TB --> LOG

    subgraph Targets["Target systems"]
        LIVE["Live bills, inbox, files, bookings"]
        DEV["Git, Postgres, S3 / R2 as a starting note"]
    end

    PW --> LIVE
    PW --> DEV
    EXEC --> Targets
    TB --> Targets
    LOG --> UI["Record of what happened and why"]
```

## 1. See the job

The host sees the agent, the task, and the systems the task touches. Two entry points cover the ways agents act today.

### MCP proxy

Actalog runs as an MCP server that fronts the real MCP servers an agent is configured with. The harness talks only to Actalog. For each tool call, Actalog:

1. Classifies the call (target system, operation, resource, destructive or not).
2. Builds or adapts the net for this agent and this task.
3. Runs the action in the practice world when the task needs it.
4. Applies the generated checks.
5. Appends the result to the session log.
6. Forwards the response to the agent.

Integrations: Cursor (MCP), Claude Code (MCP plus hooks), Codex CLI. These are a starting note. Everyday actions such as pay, send, delete, and book are the first audience.

### CLI shim

`bedrock run -- <harness> [args]` starts a session and launches the harness inside it. The shim:

- Creates the session identity (see section 5) before the harness starts.
- Registers harness hooks where available (Claude Code hooks) so shell commands are seen before they run.
- Wraps the shell environment so commands like `rm`, `git`, `psql` and cloud CLIs pass through the generated checks.
- Injects the MCP proxy configuration.

Both entry points feed the same generated net, so a destructive statement is treated the same whether it arrives as an MCP tool call or a shell command.

## 2. Practice world and take-back copies

The host builds a practice world that matches the job. Bills, inbox, files, bookings. Coding work on git and Postgres is a starting note only.

When the target allows a way back, the host also keeps a copy of the state before the real action. That copy is scoped to what the action touches. The locked record names that copy.

### Local filesystem and git

- Before writes or deletes, take a copy-on-write snapshot of the affected paths, or use `git stash` / a worktree for tracked files.
- **`.git` protection:** writes and deletes inside `.git` are blocked or copied first, and destructive git operations (history rewrites, ref deletion, force pushes) are classified as high risk.
- Take-back restores the exact pre-action state of the affected paths.

### Postgres (Neon / Supabase first)

- Parse SQL before execution and classify it.
- Destructive statements (`DROP`, `TRUNCATE`, `DELETE` without `WHERE`) run in the practice world first.
- Copies use the provider's branching: create a branch at the current point, then let the statement run. Take-back restores from that branch.
- A production connection does not wait for a person to approve. The practice world and the generated checks run first.

### S3 / R2

- Enforce bucket versioning before the agent gets access.
- Refuse any operation that deletes object versions, so an agent delete becomes a delete marker that can be reversed.
- Take-back removes delete markers or restores the prior version.

### Copy storage

Copies and metadata for the hosted tier are planned for R2. Large data stays in the target's own branch or version history to keep storage cost proportional to change, not to data size.

### What cannot be taken back

Payments, sent messages (Slack, email) and arbitrary external API side effects cannot be reversed. Actalog classifies them as irreversible. The practice world runs first. The host never presents them as rollback-able. The locked record still shows that they happened, and why. Stripe Link Agent Wallet asks the customer to approve a spend request (https://docs.stripe.com/agentic-commerce/agents/link-agent-wallet/use-link-wallet-pay-online). Actalog does not depend on that check alone. It does not hold the payment for a person to approve. It builds its own payment checks for this job.

## 3. Generated checks

The host builds the checks for this agent and this task. A person does not write a rule file. The checks change when the job changes.

Each classified action gets one outcome from the generated net:

| Outcome | Meaning |
|---|---|
| `allow` | Run it. Log it. |
| `practice-then-allow` | Run it in the practice world. Apply the checks. Then run it. Log it. |
| `copy-then-allow` | Keep a take-back copy. Run it. Log it with the copy ID. |
| `deny` | Stop it. Log the denial. |

The host can also keep a take-back copy after a practice run. The generated net chooses that mix for the job. A person does not pick the outcome from a fixed table.

**Starting defaults the host can generate**

- Everyday pay, send, delete, and book jobs: practice first
- Deletes and bulk operations: practice first, then a take-back copy when the target allows it
- Writes inside `.git`: blocked or copied first
- Deleting S3/R2 object versions: denied
- Irreversible actions: practice first. Never claimed as rollback-able. Never held for a person to approve.

The generated checks are the answer to the scalex finding that people missed 1 in 3 threats while approving agent commands. The host does not add more approve clicks.

## 4. Record and take-back

- **Record view:** a per-session list of every action, showing the identity claims, the generated outcome, a diff where applicable, and the take-back copy. Each reversible action can be taken back.
- **CLI:** `bedrock rollback <id>` takes back a single action. Taking back a range (everything after action N) is a natural extension.
- Take-back is itself an action: it is checked, executed, and appended to the log, so the log shows both the original action and its reversal.
- If a later action depends on the one being reversed, the take-back engine reports the conflict instead of silently clobbering newer state.

```mermaid
sequenceDiagram
    participant Agent
    participant Host as Actalog host
    participant Net as Generated net
    participant Practice as Practice world
    participant DB as Postgres (Neon/Supabase)
    participant Log as Signed log
    Agent->>Host: DROP TABLE users
    Host->>Net: build checks for this job
    Net-->>Host: practice-then-allow, then copy
    Host->>Practice: run DROP TABLE users
    Practice-->>Host: looks wrong or looks right
    Host->>DB: create branch
    Host->>DB: execute DROP TABLE users
    Host->>Log: append(action, copy_id, signature)
    Host-->>Agent: result
    Note over Agent,Log: Later, take-back restores the branch
    Host->>DB: restore from branch
    Host->>Log: append(take-back, signature)
```

This sequence is the wedge demo: the agent tries a destructive job, the net is built for that job, and take-back still works if the real action runs.

## 5. Signed log

Each session has its own append-only log. The public page calls this the locked record.

- **Per-session keypair** generated when the session starts.
- **Session header** binds the public key to the identity claims: agent ID, model, harness, initiating person, start time.
- **Entries** contain the action, its classification, the generated outcome, the take-back copy, the result, a timestamp, and the hash of the previous entry.
- **Signature** over each entry with the session key.
- A holder can detect an edit, a reorder, or a removal inside the chain. Without a checkpoint held outside the writer, a holder cannot detect a cut at the end, or a full rewrite that the writer signs again. Changing one entry breaks the hash chain. The holder can see the break.

In the first build the log is local. The hosted tier adds retention, team access, and signed audit export. The log format is intended to be open, so any harness can write it and any verifier can check it. That portability is the gap every vendor-siloed log leaves.

## 6. Agent identity model

The first build starts with session identity. The full identity and permissions layer is part of the current scope. The growth path below describes build order.

### First build: session identity

| Claim | Example meaning |
|---|---|
| `agent_id` | Stable identifier for the configured agent |
| `model` | The model the harness reports |
| `harness` | Claude Code, Codex CLI, Cursor, or an everyday assistant |
| `initiator` | The person who started the session |
| `session_key` | Public key for the per-session keypair |
| `scope` | The generated net and the resources this session may touch |

Every log entry and every take-back copy traces back to these claims.

### Growth path

1. **Persistent agent identities.** Identities that outlive a session, are issued and revoked by Actalog, and follow the agent across harnesses and clouds.
2. **Delegation chains.** Person to agent to sub-agent, recorded and enforced. Designed against the IETF drafts (Attenuating Agent Tokens, OAuth Actor Chain) and kept flexible while those drafts move.
3. **Task-scoped grants.** The host builds checks for this task and this intent. Each concrete call is checked against that generated grant.
4. **Brokered credentials.** Actalog issues short-lived, task-scoped credentials so agents never hold raw secrets. This removes the found-token failure mode.
5. **Revocation with take-back.** Revoking an identity mid-session stops further actions and offers to reverse what that identity already did.
6. **MCP authorization.** Actalog acts as the authorization layer for MCP servers, tracking the current spec (Client ID Metadata Documents replacing Dynamic Client Registration).

## 7. Deployment shape

- **First build: local.** The host, the practice world, the generated checks, and the log stay on the operator's machine. Postgres and S3/R2 copies use the provider's own APIs.
- **Hosted tier (later):** infrastructure ideas on file, not final decisions:
  - Cloudflare Durable Objects for per-session coordination
  - R2 for copy storage and log retention
  - Neon/Supabase branching for database copies

Hosting is an open decision in [ROADMAP.md](ROADMAP.md#open-decisions).

## Out of first-build scope

- A human approval queue
- A rule file a person writes
- Slack/email "unsend"
- Arbitrary SaaS APIs
- Enterprise SSO
- Hosted multi-tenant
- Windows
