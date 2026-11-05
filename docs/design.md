# Planned design

This is the planned design, not a description of the current code. See [repository architecture](architecture.md) for current code and [product decisions](product-decisions.md) for product scope and source boundaries.

Names such as `actalog run`, `actalog rollback`, and `actalog.yaml` are working names. They match the current `actalog` binary built by `cli/Taskfile.yml` and can change.

## Design principles

- Use the target's own versioning. Do not bulk-copy data that an action does not affect.
- Keep the log tamper-evident and customer-owned, rather than bound to one vendor's console.
- Work across agent vendors and target systems that those vendors do not own.
- Apply the [policy defaults](#policy) to irreversible actions and sensitive scopes.

## System overview

```mermaid
flowchart LR
    H["Human initiator"] -->|starts session| CLI["CLI shim: actalog run -- claude ..."]
    A["Agent harness"] -->|tool calls| MCP["MCP proxy"]
    CLI --> A
    A -->|shell commands, hooks| CLI

    subgraph Core["Actalog core"]
        ID["Session identity: keypair + claims"]
        POL["Policy engine: actalog.yaml"]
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
    POL -->|deny| DENY["Stop and log denial"]
    DENY --> LOG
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
    UI -->|actalog rollback id| RB
```

## Interception

The MCP proxy and CLI shim feed the same policy engine, snapshot manager, and log. A destructive SQL statement gets the same treatment through MCP or `psql`. The [MVP scope](product-decisions.md#mvp-scope) defines the supported harnesses.

The proxy runs as an MCP server in front of the configured target MCP servers. The harness talks only to the proxy. For each tool call, the host:
1. Classifies the target system, operation, resource, and whether the action is destructive.
2. Evaluates the policy.
3. Takes a snapshot, executes, queues for approval, or denies the action.
4. Appends the result to the session log.
5. Forwards the response to the agent.

`actalog run -- <harness> [args]` starts a session and launches the harness. Before launch, it creates the session identity. It registers available harness hooks for shell commands before execution. It wraps the shell environment so `rm`, `git`, `psql`, and cloud CLI commands pass through policy evaluation. It injects the MCP proxy configuration.

## Pre-action snapshots

Take each snapshot immediately before the action. Limit it to the state that the action touches. Record its ID in the log. Large data stays in the target's branch or version history. Storage cost should follow the amount of change, not the total data size.

### Local filesystem and git

- Before writes or deletes, use a copy-on-write snapshot of the affected paths. For tracked files, `git stash` or a worktree is another option.
- Protect writes and deletes inside `.git` regardless of policy. Block them or take a snapshot. Classify history rewrites, ref deletion, and force pushes as high risk.
- Restore the exact pre-action state of the affected paths on rollback.

### Postgres

- Start with Neon and Supabase. Parse and classify SQL before execution.
- Block or snapshot destructive statements according to policy. These include `DROP`, `TRUNCATE`, and `DELETE` without `WHERE`.
- Create a provider branch at the current point before the statement runs. Restore from that branch on rollback.
- A planned local demo of table rename and pooler cutover is in the [hot-swap database demo](hot-swap-database-demo.md). That demo does not replace this provider-branch path.

### S3 / R2

- Enforce bucket versioning before the agent gets access.
- Refuse operations that delete object versions. An agent delete then creates a reversible delete marker.
- Rollback removes delete markers or restores the prior version.

### What cannot be snapshotted

Payments, sent Slack or email messages, and arbitrary external API side effects cannot be reversed. Classify them as irreversible. Apply the [product approval rule](product-decisions.md#focus-oct-29-oct-30-and-nov-1-2026) and the [MVP adapter exclusions](product-decisions.md#mvp-scope).

## Policy

Policy lives in `actalog.yaml` in the project or user configuration. Each rule matches an action pattern and assigns one of four outcomes. Scope access to the task, such as one repository or database branch without production access.

| Outcome | Meaning |
| --- | --- |
| `allow` | Run the action and log it. |
| `snapshot-then-allow` | Snapshot the target, run the action, and log it with the snapshot ID. |
| `require-approval` | Hold the action until a human approves. |
| `deny` | Stop the action and log the denial. Do not snapshot or execute it. |

If a rule does not match, try the next policy rule. The illustrative policy shape uses `version: 1`, `session.require_initiator: true`, and `default: allow`. Its `rules` entries use `match` and `action`. Match fields include `target`, `op`, `path`, `sql`, `env`, and `irreversible`. Example targets are `fs`, `postgres`, and `s3`. Example operations are `delete`, `overwrite`, and `delete_version`. Example values are the path `.git/**`, the SQL classes `DROP`, `TRUNCATE`, and `DELETE_WITHOUT_WHERE`, and `env: production`. These are not a final schema.

MVP safe defaults:
- Deletes, overwrites, and bulk operations use `snapshot-then-allow`.
- Production connection strings and credentials use `require-approval`.
- Irreversible actions use the [product approval rule](product-decisions.md#focus-oct-29-oct-30-and-nov-1-2026).
- Apply [git protection](#local-filesystem-and-git) and [object-version protection](#s3--r2).

## Timeline and rollback

The timeline shows every action in a session, its identity claims, policy outcome, snapshot reference, and a diff where applicable. Each reversible action has a revert button. `actalog rollback <id>` reverses one action. A later extension can reverse a range, such as all actions after action N.

Evaluate and execute a rollback as an action. Append it to the log so the original action and its reversal remain visible. If a later action depends on the action being reversed, report the conflict. Do not silently overwrite newer state.

## Signed log

Each session has an append-only, hash-chained log. A receipt is one signed log entry. A portable specification lets any harness write the log and any verifier check it.

- Generate a keypair at session start. The session header binds the public key to the [identity claims](#agent-identity) and start time.
- Each entry carries the action, identity claims, classification, policy outcome, snapshot reference, result, timestamp, sequence number, and hash of the previous entry. Increase the sequence number by one.
- Sign each entry with the session key.
- For copies in other stores, see [receipt sinks](extensions.md#receipt-sinks).

### Local verification (MVP)

The verifier checks a copy on the local machine without an external party. It checks every receipt's signature, previous-receipt hash link, and sequence number. A missing number is a detectable gap. Repeated numbers are a detectable clash.

These checks detect edits, reordering, and removal inside the chain. An entry change breaks the chain. This is tamper evidence on the copy the holder has. Without a checkpoint held outside the writer, the verifier cannot detect a cut at the end or a full rewrite that the writer signs again.

### Known limit: omission

One signer cannot prove that it left nothing out when it first wrote the log. If the writer omits an action before assigning a number or creating a receipt, the remaining chain can verify with a complete sequence.

Keep this limit visible. The audit checks below help test whether Actalog hid or changed actions. No single check proves completeness. Together they make omission and silent rewrite harder to hide.

### Planned audit checks

- **Target acknowledgements.** An identifier that the writer supplies, such as a Postgres write identifier or git object hash, is only a correlation reference without a target signature. Only a verified target signature or a record the auditor gets directly from the target is evidence that the target recorded a related event. Call a receipt countersigned only after the verifier checks the target's signature on its acknowledgement. This does not prove that the host logged every target change or that the target recorded every host receipt.
- **Reconciliation against target logs.** Compare receipts with target logs for a stated window. Publish a mismatch report. It shows a receipt without a target event, or a target event without a receipt, for the window both logs cover. It cannot prove completeness outside that window or when target logs are missing, truncated, or unavailable. Cloud audit logs can serve as target evidence when available.
- **Reproducible verifier builds.** Publish the verifier source and build instructions so others can rebuild it. The same source, environment, and instructions must yield bit-for-bit identical artifacts. A matching rebuild shows the artifact came from that source. A third party can check signatures, hashes, sequence numbers, and any checkpoints without the Actalog binary. This does not prove that the writer logged every action. See the [reproducible build definition](https://reproducible-builds.org/docs/definition/).
- **Independent audit and public threat model.** Publish a threat model. Have an independent third party audit the log, verifier, and any witness path against it. This proves that an outside review happened on a stated date against a stated model. It does not prove future writer honesty or that the model covers every attack.

Postgres [WAL](https://www.postgresql.org/docs/current/wal-intro.html) records a change before the data file changes. WAL does not record which agent acted. WAL files are [recycled or removed after checkpoints unless archived](https://www.postgresql.org/docs/current/wal-configuration.html). Reconciliation needs WAL archiving or [logical decoding](https://www.postgresql.org/docs/current/logicaldecoding.html).

### Signed checkpoints

An extra [RFC 6962 Merkle tree](https://www.rfc-editor.org/rfc/rfc6962), [C2SP checkpoints](https://c2sp.org/tlog-checkpoint@v1.1.0), and a [customer-run witness](https://c2sp.org/tlog-witness@v1.1.0) remain under evaluation, outside the MVP. An external checkpoint could expose a later rewrite of published history, but not an action the writer never submitted. The MVP log uses only the hash chain.

### Alternatives considered and standards

A public blockchain could timestamp a checkpoint without one private witness and expose later changes to a published root. It also adds cost and delay, leaks metadata, and conflicts with receipt deletion or redaction. It cannot reveal a receipt that no one posted. Actalog will not run a blockchain or invent a signature scheme or tree hash. Reuse existing standards and building blocks.

| Building block | Relevant rule or limit | Source |
| --- | --- | --- |
| JSON Web Signature | Standard signed content in JSON. The wrapper remains open. | [RFC 7515](https://www.rfc-editor.org/rfc/rfc7515) |
| Ed25519 in JWS | RFC 8037 puts Ed25519 in JOSE. RFC 9864 updates it, deprecates `EdDSA`, and registers the fully specified `Ed25519` alg. Use `Ed25519`. | [RFC 8037](https://www.rfc-editor.org/rfc/rfc8037), [RFC 9864](https://www.rfc-editor.org/rfc/rfc9864) |
| Ed25519 | RFC 8032 is Informational. FIPS 186-5, February 2023, approves EdDSA and Ed25519. | [RFC 8032](https://www.rfc-editor.org/rfc/rfc8032.html), [FIPS 186-5](https://csrc.nist.gov/pubs/fips/186-5/final) |
| Time-Stamp Protocol | Shows that a hash existed before a TSA time if the TSA is trusted. RFC 5816 updates RFC 3161. It does not prove completeness. | [RFC 3161](https://www.rfc-editor.org/rfc/rfc3161), [RFC 5816](https://www.rfc-editor.org/rfc/rfc5816) |
| COSE Receipts | RFC 9942 is Standards Track, June 2026. No choice yet. The SCITT architecture is RFC 9943. | [RFC 9942](https://www.rfc-editor.org/rfc/rfc9942), [RFC 9943](https://www.rfc-editor.org/rfc/rfc9943) |

## Agent identity

Every action has an owner. No action is recorded without the session claims. Every log entry and snapshot traces back to them.

| Claim | Meaning |
| --- | --- |
| `agent_id` | Stable identifier for the configured agent |
| `model` | Model reported by the harness |
| `harness` | Agent harness used for the session |
| `initiator` | Human who started the session |
| `session_key` | Public key of the per-session keypair |
| `scope` | Policy and resources the session may use |

The [build order](product-decisions.md#build-order) defines later identity and access requirements.

## Deployment

The MVP is local. The CLI, proxy, policy, snapshots, and log stay on the developer's machine. Postgres and S3/R2 snapshot operations use provider APIs. See [Phase 2](product-decisions.md#phase-2-developers-and-teams) for later hosted features.

## Open questions

- Should the signature wrapper use JSON Web Signature or raw Ed25519?
- Does Actalog need external checkpoints and a witness? If so, what interval, default witness operator, and receipt-redaction rule should it use? Published checkpoints can leak metadata.
- Should mismatch reports be public, customer-only, or both?
- What retry and failure rule applies when target logs are missing or truncated?
- Should Actalog use COSE Receipts from the standards table?
