# Architecture

This document describes the design that Bedrock follows. The identity and permissions layer is part of the current scope. It will be open source. [../../docs/architecture.md](../../docs/architecture.md) describes the current code. See [ROADMAP.md](ROADMAP.md#open-decisions) for the MVP stack decision. Names such as `bedrock run` and `bedrock.yaml` are working names tied to the codename.

## Design principles

1. **Reversible by default.** If an action can be snapshotted, snapshot it and let it run. Prompt a human only for actions that cannot be undone.
2. **Use the target's own versioning.** Neon/Supabase branches, S3/R2 object versions, git objects and copy-on-write files. Never bulk-copy data we do not need to.
3. **Every action has an owner.** No action is recorded without the agent ID, model, harness and initiating human attached.
4. **Tamper-evident, customer-owned log.** The log is hash-chained and signed, and it belongs to the customer, not to any one vendor's console.
5. **Cross-vendor.** Work the same way under Claude Code, Codex and Cursor, and against systems none of them own.
6. **Honest about limits.** Irreversible actions are held for approval, never presented as rollback-able.

## System overview

```mermaid
flowchart LR
    H["Human (initiator)"] -->|starts session| CLI["CLI shim: bedrock run -- claude ..."]
    A["Agent harness: Claude Code / Codex / Cursor"] -->|tool calls| MCP["MCP proxy"]
    CLI --> A
    A -->|shell commands, hooks| CLI

    subgraph Core["Bedrock core"]
        ID["Session identity: keypair + claims"]
        POL["Policy engine: bedrock.yaml"]
        SNAP["Snapshot manager"]
        LOG["Hash-chained signed log"]
        RB["Rollback engine"]
    end

    MCP --> POL
    CLI --> POL
    ID --> LOG
    POL -->|allow| EXEC["Execute action"]
    POL -->|snapshot-then-allow| SNAP
    POL -->|require-approval| APP["Approval queue"]
    APP -->|approved| EXEC
    SNAP --> EXEC
    EXEC --> LOG

    subgraph Targets["Target systems"]
        FS["Local FS + git"]
        PG["Postgres: Neon / Supabase"]
        S3["S3 / R2"]
    end

    SNAP --> FS
    SNAP --> PG
    SNAP --> S3
    EXEC --> Targets
    RB --> Targets
    LOG --> UI["Timeline UI"]
    UI -->|bedrock rollback id| RB
```

## 1. Interception

Two entry points cover the ways agents act today.

### MCP proxy

Bedrock runs as an MCP server that fronts the real MCP servers an agent is configured with. The harness talks only to Bedrock. For each tool call, Bedrock:

1. Classifies the call (target system, operation, resource, destructive or not).
2. Evaluates it against the policy.
3. Snapshots, executes, queues for approval, or denies.
4. Appends the result to the session log.
5. Forwards the response to the agent.

Integrations: Cursor (MCP), Claude Code (MCP plus hooks), Codex CLI.

### CLI shim

`bedrock run -- <harness> [args]` starts a session and launches the harness inside it. The shim:

- Creates the session identity (see section 5) before the harness starts.
- Registers harness hooks where available (Claude Code hooks) so shell commands are seen before they run.
- Wraps the shell environment so commands like `rm`, `git`, `psql` and cloud CLIs pass through policy evaluation.
- Injects the MCP proxy configuration.

Both entry points feed the same policy engine, snapshot manager and log, so a destructive SQL statement is treated the same whether it arrives as an MCP tool call or a `psql` command.

## 2. Pre-action snapshots

Snapshots are taken immediately before the action, scoped to what the action touches, and referenced by ID in the log entry.

### Local filesystem and git

- Before writes or deletes, take a copy-on-write snapshot of the affected paths, or use `git stash` / a worktree for tracked files.
- **`.git` protection:** writes and deletes inside `.git` are blocked or snapshotted regardless of policy, and destructive git operations (history rewrites, ref deletion, force pushes) are classified as high risk.
- Rollback restores the exact pre-action state of the affected paths.

### Postgres (Neon / Supabase first)

- Parse SQL before execution and classify it.
- Destructive statements (`DROP`, `TRUNCATE`, `DELETE` without `WHERE`) are blocked or snapshotted according to policy.
- Snapshots use the provider's branching: create a branch at the current point, then let the statement run. Rollback restores from that branch.
- Production connection strings default to `require-approval`.

### S3 / R2

- Enforce bucket versioning before the agent gets access.
- Refuse any operation that deletes object versions, so an agent delete becomes a delete marker that can be reversed.
- Rollback removes delete markers or restores the prior version.

### Snapshot storage

Snapshots and metadata for the hosted tier are planned for R2. Large data stays in the target's own branch or version history to keep storage cost proportional to change, not to data size.

### What cannot be snapshotted

Payments, sent messages (Slack, email) and arbitrary external API side effects cannot be reversed. Bedrock classifies them as irreversible and routes them to `require-approval`. They are out of MVP scope as interception targets, and the documentation never describes them as rollback-able. Stripe Link Agent Wallet asks the customer to approve a spend request (https://docs.stripe.com/agentic-commerce/agents/link-agent-wallet/use-link-wallet-pay-online). Bedrock does not depend on that check alone. It holds the payment for approval. It also builds its own payment controls.

## 3. Policy

Policy lives in `bedrock.yaml` in the project or user config. Each rule matches an action pattern and assigns one of three outcomes:

| Outcome | Meaning |
|---|---|
| `allow` | Run it, log it. |
| `snapshot-then-allow` | Snapshot the target, run it, log it with the snapshot ID. |
| `require-approval` | Hold it until a human approves. Used for irreversible actions and sensitive scopes. |

Rules can also deny outright. Policy scopes access to the task: this repo, this DB branch, no prod.

**Safe defaults shipped with the MVP**

- Deletes and bulk operations: `snapshot-then-allow`
- Production credentials: `require-approval`
- Irreversible actions (sends, payments): `require-approval`
- Writes inside `.git`: blocked or snapshotted
- Deleting S3/R2 object versions: denied

Illustrative shape (not a final schema):

```yaml
version: 1
session:
  require_initiator: true
rules:
  - match: { target: fs, op: [delete, overwrite] }
    action: snapshot-then-allow
  - match: { target: fs, path: ".git/**" }
    action: snapshot-then-allow
  - match: { target: postgres, sql: [DROP, TRUNCATE, DELETE_WITHOUT_WHERE] }
    action: snapshot-then-allow
  - match: { target: postgres, env: production }
    action: require-approval
  - match: { target: s3, op: delete_version }
    action: deny
  - match: { irreversible: true }
    action: require-approval
default: allow
```

Because reversible actions run without a prompt, humans see far fewer approval requests, and the ones they see are the ones that matter. That is the direct answer to the scalex finding that people missed 1 in 3 threats while approving agent commands.

## 4. Timeline and rollback

- **Timeline UI:** a per-session list of every action, showing the identity claims, the policy outcome, a diff where applicable, and the snapshot reference. Each reversible action has a revert button.
- **CLI:** `bedrock rollback <id>` reverts a single action. Rolling back a range (everything after action N) is a natural extension.
- Rollback is itself an action: it is evaluated, executed and appended to the log, so the log shows both the original action and its reversal.
- If a later action depends on the one being reverted, the rollback engine reports the conflict instead of silently clobbering newer state.

```mermaid
sequenceDiagram
    participant Agent
    participant Proxy as Bedrock proxy
    participant Policy
    participant Snap as Snapshot manager
    participant DB as Postgres (Neon/Supabase)
    participant Log as Signed log
    Agent->>Proxy: DROP TABLE users
    Proxy->>Policy: evaluate(action, identity)
    Policy-->>Proxy: snapshot-then-allow
    Proxy->>Snap: snapshot(db)
    Snap->>DB: create branch
    Snap-->>Proxy: snapshot_id
    Proxy->>DB: execute DROP TABLE users
    Proxy->>Log: append(action, snapshot_id, signature)
    Proxy-->>Agent: result
    Note over Agent,Log: Later, the human runs bedrock rollback id
    Proxy->>DB: restore from branch
    Proxy->>Log: append(rollback, signature)
```

This sequence is the wedge demo: replay the "agent deleted prod DB" scenario and reverse it in one command.

## 5. Signed log

Each session has its own append-only log.

- **Per-session keypair** generated when the session starts.
- **Session header** binds the public key to the identity claims: agent ID, model, harness, initiating human, start time.
- **Entries** contain the action, its classification, the policy outcome, the snapshot reference, the result, a timestamp, a sequence number that increases by one, and the hash of the previous entry.
- **Signature** over each entry with the session key.
- A holder can detect an edit, a reorder, or a removal inside the chain. Without a checkpoint held outside the writer, a holder cannot detect a cut at the end, or a full rewrite that the writer signs again. Changing one entry breaks the hash chain. The holder can see the break.
- **Merkle tree (planned, not in the MVP).** The host would keep an RFC 6962 Merkle tree over the entries, in addition to the hash chain. Each entry is one leaf. A signed checkpoint carries the tree root and the tree size. A witness checks a consistency proof between two checkpoints. This tree goes with the external checkpoint, which is under evaluation. The MVP log has only the hash chain. See [Signed checkpoints](../../docs/receipts-audit.md#signed-checkpoints).

In the MVP the log is local. The hosted tier adds retention, team access and signed audit export. The signed log specification and the verifier will be open source from the first commit. Then any harness can write the log, and any verifier can check it. That portability is the gap every vendor-siloed log leaves.

## 6. Agent identity model

The MVP starts with session identity. The full identity and permissions layer is part of the current scope. The growth path below describes build order.

### MVP: session identity

| Claim | Example meaning |
|---|---|
| `agent_id` | Stable identifier for the configured agent |
| `model` | The model the harness reports |
| `harness` | Claude Code, Codex CLI, Cursor |
| `initiator` | The human who started the session |
| `session_key` | Public key for the per-session keypair |
| `scope` | The policy and resources this session is allowed to touch |

Every log entry and every snapshot traces back to these claims.

### Growth path

1. **Persistent agent identities.** Identities that outlive a session, are issued and revoked by Bedrock, and follow the agent across harnesses and clouds.
2. **Delegation chains.** Human to agent to sub-agent, recorded and enforced. Designed against the IETF drafts (Attenuating Agent Tokens, OAuth Actor Chain) and kept flexible while those drafts move.
3. **Intent-scoped grants.** A human approves an intent once, and Bedrock checks each concrete call against it.
4. **Brokered credentials.** Bedrock issues short-lived, task-scoped credentials so agents never hold raw secrets. This removes the found-token failure mode.
5. **Revocation with rollback.** Revoking an identity mid-session stops further actions and offers to reverse what that identity already did.
6. **MCP authorization.** Bedrock acts as the authorization layer for MCP servers, tracking the current spec (Client ID Metadata Documents replacing Dynamic Client Registration).

## 7. Deployment shape

- **MVP: local.** CLI, proxy, policy, snapshots and the log stay on the developer's machine. Postgres and S3/R2 snapshots use the provider's own APIs.
- **Hosted tier (later):** infrastructure ideas on file, not final decisions:
  - Cloudflare Durable Objects for per-session coordination
  - R2 for snapshot storage and log retention
  - Neon/Supabase branching for database snapshots

Hosting is an open decision in [ROADMAP.md](ROADMAP.md#open-decisions).

## Out of MVP scope

- Slack/email "unsend" (held for approval instead)
- Arbitrary SaaS APIs
- Enterprise SSO
- Hosted multi-tenant
- Windows
