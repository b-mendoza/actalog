# Planned design

[Product decisions](product-decisions.md#first-release) set scope. See [architecture](architecture.md) for current behavior and [dispatch](../cli/dispatch_main.go) for shipped commands. The current [capture relay](../cli/docs/capture-contract.md) uses bbolt and does not send events off the machine. Its durable results and the recovery commands’ unsigned result logs are not hosted audit records.

## Interception

Use one harness-independent interface. A thin Claude Code hook adapter connects to the relay over a shared private Unix path after one-time native setup. Normal launch commands do not change. Future adapters implement the same interface, including for harnesses without hooks. The [hosted MCP server](adr/0003-hosted-mcp.md) is a remote interface, not the interception path.

1. Correlate the event with the [session](#agent-identity). The relay queues it in the [planned outbox](../cli/docs/adr/0006-sqlite-outbox.md). A sender forwards it through the CLI to the hosted system.
2. Persist the event in [hosted Postgres](adr/0001-hosted-records.md). For ACT-6, return feedback after persistence. The block capability applies to one pending event, not a session hold or resume.
3. For ACT-8, classify target, operation, resource, destructiveness and reversibility. Evaluate [policy](#policy) and validate task match and risk with [hosted judges](adr/0004-hosted-judges.md) before action. Return the resulting guidance through the feedback channel.
4. Apply the decision and append the outcome and [validation evidence](#signed-log). Distinguish [validation errors and uncertainty](nfr/requirements.md#validation) from a [missing or failed required snapshot](nfr/requirements.md#required-snapshot).

## Pre-action snapshots

Snapshot only the affected state immediately before execution. If a required snapshot is missing or fails, apply the [required snapshot exception](nfr/requirements.md#required-snapshot). On success, record the snapshot ID in the log. Keep large data in the target’s branch or version history to meet the [storage goal](nfr/requirements.md#integrity-and-portability).

### Local filesystem and git

- Protect writes and deletes inside `.git` regardless of policy. Block them or take a snapshot. Classify history rewrites, ref deletion, and force pushes as high risk.
- For filesystem actions outside Git, plan capture and recovery for the affected paths separately.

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

Payments, sent Slack or email messages and arbitrary external API effects are irreversible. Apply [validation](#policy) and the [MVP exclusions](product-decisions.md#first-release).

## Policy

Apply the [settings hierarchy](adr/0005-settings-precedence.md). Scope access to the delegated task, for example one repository or database branch without production access. Try rules in order until an action pattern matches.

| Outcome               | Selection                                                                                                                                                                     | Effect                                                                                                                                      |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `allow`               | Low risk and a task match.                                                                                                                                                    | Run and log.                                                                                                                                |
| `snapshot-then-allow` | Validation permits a reversible destructive action, such as a delete, overwrite or bulk operation.                                                                            | Run only after a successful snapshot. Log its ID. Otherwise apply the [required snapshot exception](nfr/requirements.md#required-snapshot). |
| `require-approval`    | All validation steps finished without a confident decision, or policy explicitly requires approval. The planned default covers production connection strings and credentials. | As a last resort, queue the action for a person to decide outside ACT-6.                                                                    |
| `deny`                | A task mismatch or an explicit blocking decision after risk assessment.                                                                                                       | Stop and log the denial without a snapshot or execution.                                                                                    |

Apply the [risk decisions](product-decisions.md#validation-and-ownership) even on a task match. Retain stricter policy decisions. Order the steps from fast and low-cost to slow and expensive. Record the deciding step. Follow the [validation requirements](nfr/requirements.md#validation) for uncertainty and errors, and the [required snapshot exception](nfr/requirements.md#required-snapshot).

The illustrative policy uses `version: 1`, `default: allow` and `rules` with `match` and `action`. Match fields include `target`, `op`, `path`, `sql`, `env` and `irreversible`. `session.require_initiator: true` illustrates a later identity policy, not a capture prerequisite. This is not a final schema.

Apply [git protection](#local-filesystem-and-git) and [object-version protection](#s3--r2).

Which checks form each validation step? Which inputs, rules, or models do they use? What time and cost limit applies to each step? How should an operator set limits such as a maximum price?

Which user data may Actalog use to improve validation? Must the customer opt in? Which fields leave the customer's system, and how are they redacted?

## Timeline and rollback

The hosted timeline shows each recorded action, available identity or correlation, policy outcome, snapshot reference and applicable diff. Each reversible action has a revert button. The planned single-action rollback uses `actalog rollback <id>`. See [Git recovery](../cli/docs/architecture.md#git-recovery) and the [Postgres demo](../cli/docs/architecture.md#postgres-recovery-demo) for current limits. Range rollback is later work.

Evaluate a rollback as an action. Log it alongside the original and apply the [conflict rule](nfr/requirements.md#integrity-and-portability).

## Signed log

Each session has an append-only, hash-chained log. The customer owns this tamper-evident log, independent of any vendor console. A receipt is one signed log entry. A portable specification lets any harness write the log and any verifier check it.

- Generate a keypair at session start. The session header binds the public key to the [identity claims](#agent-identity) and start time.
- Each entry carries the action, identity claims, delegated task reference, classification, policy outcome, validation evidence, snapshot reference, result, timestamp, sequence number, and hash of the previous entry. The task reference points to the `task` claim in the signed session header. Validation evidence records the inputs, task-match judgment, risk judgment, and reason for the outcome. If validation cannot complete, record the available inputs and the reason it failed. Increase the sequence number by one.
- Sign each entry with the session key.
- For copies in other stores, see [receipt sinks](extensions.md#receipt-sinks).

### Local verification (MVP)

The verifier checks a copy on the local machine without an external party. It checks every receipt's signature, previous-receipt hash link, and sequence number. A missing number is a detectable gap. Repeated numbers are a detectable clash.

These checks detect edits, reordering, and removal inside the chain. This is tamper evidence on the copy the holder has. Without a checkpoint held outside the writer, the verifier cannot detect a cut at the end or a full rewrite that the writer signs again.

One signer cannot prove that it left nothing out when it first wrote the log. If the writer omits an action before assigning a number or creating a receipt, the remaining chain can verify with a complete sequence.

### Audit evidence

1. An identifier that the writer supplies, such as a Postgres write identifier or git object hash, is only a correlation reference without a target signature. Only a verified target signature or a record the auditor gets directly from the target is evidence that the target recorded a related event. Call a receipt countersigned only after the verifier checks the target's signature on its acknowledgement. This does not prove that the host logged every target change or that the target recorded every host receipt.
2. Compare receipts with target logs for a stated window. Publish a mismatch report. It shows a receipt without a target event, or a target event without a receipt, for the window both logs cover. It cannot prove completeness outside that window or when target logs are missing, truncated, or unavailable. Cloud audit logs can serve as target evidence when available.

   Postgres [WAL](https://www.postgresql.org/docs/current/wal-intro.html) records a change before the data file changes. WAL does not record which agent acted. WAL files are [recycled or removed after checkpoints unless archived](https://www.postgresql.org/docs/current/wal-configuration.html). Reconciliation needs WAL archiving or [logical decoding](https://www.postgresql.org/docs/current/logicaldecoding.html).

3. Publish the verifier source and build instructions so others can rebuild it. The same source, environment, and instructions must yield bit-for-bit identical artifacts. A matching rebuild shows the artifact came from that source. A third party can check signatures, hashes, sequence numbers, and any checkpoints without the Actalog binary. This does not prove that the writer logged every action. See the [reproducible build definition](https://reproducible-builds.org/docs/definition/).
4. Publish a threat model. Have an independent third party audit the log, verifier, and any witness path against it. This proves that an outside review happened on a stated date against a stated model. It does not prove future writer honesty or that the model covers every attack.

### Open questions

The MVP log uses only the hash chain. An extra [RFC 6962 Merkle tree](https://www.rfc-editor.org/rfc/rfc6962), [C2SP checkpoints](https://c2sp.org/tlog-checkpoint@v1.1.0), and a [customer-run witness](https://c2sp.org/tlog-witness@v1.1.0) remain under evaluation, outside the MVP. An external checkpoint could expose a later rewrite of published history, but not an action the writer never submitted.

Does Actalog need external checkpoints and a witness? If so, what interval, default witness operator, and receipt-redaction rule should it use? Published checkpoints can leak metadata.

A public blockchain could timestamp a checkpoint without one private witness and expose later changes to a published root. It also adds cost and delay, leaks metadata, and conflicts with receipt deletion or redaction. It cannot reveal a receipt that no one posted. Actalog will not run a blockchain or invent a signature scheme or tree hash. Reuse existing standards and building blocks.

Should the signature wrapper use JSON Web Signature or raw Ed25519? Separately, should Actalog use COSE Receipts?

| Building block     | Relevant rule or limit                                                          | Source                                                                                                 |
| ------------------ | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| JSON Web Signature | Standard signed content in JSON.                                                | [RFC 7515](https://www.rfc-editor.org/rfc/rfc7515)                                                     |
| Ed25519 in JWS     | Use the fully specified `Ed25519` algorithm.                                    | [RFC 8037](https://www.rfc-editor.org/rfc/rfc8037), [RFC 9864](https://www.rfc-editor.org/rfc/rfc9864) |
| COSE Receipts      | RFC 9942 is Standards Track. No choice yet. The SCITT architecture is RFC 9943. | [RFC 9942](https://www.rfc-editor.org/rfc/rfc9942), [RFC 9943](https://www.rfc-editor.org/rfc/rfc9943) |

RFC 8037 puts Ed25519 in JOSE. RFC 9864 updates it, deprecates `EdDSA`, and registers the fully specified `Ed25519` algorithm.

Should mismatch reports be public, customer-only, or both? What retry and failure rule applies when target logs are missing or truncated?

## Agent identity

ACT-6 session keys correlate events. Native session IDs identify sessions and agent IDs distinguish agents within a session. Unknown bindings remain unbound. Capture does not require authentication claims or a signing keypair.

The later identity and permissions layer aims to trace every action, log entry and snapshot to an owner. Its proposed claims are:

| Claim         | Meaning                                          |
| ------------- | ------------------------------------------------ |
| `agent_id`    | Stable identifier for the configured agent       |
| `model`       | Model reported by the harness                    |
| `harness`     | Agent harness used for the session               |
| `initiator`   | Human who started the session                    |
| `task`        | Delegated task that the initiator gave the agent |
| `session_key` | Public key of the per-session keypair            |
| `scope`       | Policy and resources the session may use         |

The [build order](product-decisions.md#build-order) defines later identity and access requirements.

## Deployment

Use [Clerk authorization](adr/0002-authorization.md) for hosted access. The [remote record requirement](nfr/requirements.md#record-authority) applies to all clients and servers. Local snapshots and backups are separate from the hosted log. Postgres and S3/R2 snapshot operations use provider APIs. [Phase 2](product-decisions.md#phase-2-developers-and-teams) adds remote snapshot storage.
