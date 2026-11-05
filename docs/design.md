# Planned design

This is the planned design, not a description of the current code. See [repository architecture](architecture.md) for current code and [product decisions](product-decisions.md) for product scope.

Proposed commands in this document are design examples, not a list of current commands.
[Taskfile.yml](../cli/Taskfile.yml) defines the build and demo tasks.
[Command dispatch](../cli/main.go) defines the current CLI.

## Interception

The MCP proxy and CLI shim feed the same policy engine, snapshot manager, and log. A destructive SQL statement gets the same treatment through MCP or `psql`. The [MVP scope](product-decisions.md#mvp-scope) defines the supported harnesses.

The proxy runs as an MCP server in front of the configured target MCP servers. The harness talks only to the proxy. For each tool call, the host:

1. Classifies the target system, operation, resource, and whether the action is destructive or irreversible.
2. Evaluates the policy.
3. Validates each action against the delegated task. Judges its risk and likelihood of success or failure under the [policy rules](#policy).
4. Takes a snapshot, executes, queues for approval, or denies the action according to the final outcome.
5. Appends the result and [validation evidence](#signed-log) to the session log.
6. Forwards the response to the agent.

`actalog run -- <harness> [args]` starts a session and launches the harness. Before launch, it creates the session identity. It registers available harness hooks for shell commands before execution. It wraps the shell environment so `rm`, `git`, `psql`, and cloud CLI commands pass through policy evaluation. It injects the MCP proxy configuration.

## Pre-action snapshots

Take each snapshot immediately before the action. Limit it to the state that the action touches. Record its ID in the log. Snapshot storage can be costly for large data. Large data stays in the target's branch or version history. Storage cost should follow the amount of change, not the total data size.

### Local filesystem and git

- Use native Git stash objects, private refs, and bundles for Git snapshots. Keep bundle and record copies outside the project.
- Never capture Git-ignored untracked files. Honor Git defaults.
- Apply saved Git changes on top of current state. Do not move HEAD or force an overwrite of conflicting work.
- Let Git report conflicts for an agent or user to resolve. Native apply can update or remove clean tracked files as part of the saved change.
- Protect writes and deletes inside `.git` regardless of policy. Block them or take a snapshot. Classify history rewrites, ref deletion, and force pushes as high risk.
- For filesystem actions outside Git, plan capture and recovery for the affected paths separately.

[Git recovery](git-recovery.md) describes the current local method and its limits.
It does not provide a full restore of all pre-action repository state.

### Remote snapshot storage

Add a paid remote store for Git bundles and their JSON records.
Keep the UUID snapshot ID and stash commit SHA in the stored record.
Use the SHA to check the imported private ref.
Keep local copies independent of the project's Git directory.
This lets snapshots survive project deletion.
The remote store will let users retrieve snapshots on another device.
A clone may still need prerequisite commits from its Git remote.

Remote upload, download, and cross-device storage are planned, not built.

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

Payments, sent Slack or email messages, and arbitrary external API side effects cannot be reversed. Classify them as irreversible. Apply [host validation](#policy) and the [MVP adapter exclusions](product-decisions.md#mvp-scope).

## Settings hierarchy

Use dashboard settings as the defaults.
Repository or directory settings override those defaults.
This gives users one default policy with local control where needed.
The settings hierarchy and policy storage are planned, not built.
The current local CLI reads only its data-directory setting through [local configuration](../cli/internal/config/config.go).

## Policy

Evaluate policy from the effective settings after applying the hierarchy.
Each rule matches an action pattern and assigns one of four outcomes.
Scope access to the task, such as one repository or database branch without production access.

| Outcome               | Selection                                                                                                                                                                                                                                                   | Effect                                                          |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| `allow`               | The action matches the delegated task and risk is low.                                                                                                                                                                                                      | Run and log the action.                                         |
| `snapshot-then-allow` | Validation allows a reversible destructive action. The MVP defaults to this outcome for reversible deletes, overwrites, and bulk operations.                                                                                                                | Snapshot the target. Run the action and log its snapshot ID.    |
| `require-approval`    | The action matches the task but risk is high or its outcome is uncertain. Fail closed if validation cannot run, returns an error, or cannot reach a confident decision. The MVP defaults to this outcome for production connection strings and credentials. | Hold the action until a human approves.                         |
| `deny`                | The action does not match the delegated task.                                                                                                                                                                                                               | Stop and log the denial. Do not snapshot or execute the action. |

If a rule does not match, try the next policy rule. The illustrative policy shape uses `version: 1`, `session.require_initiator: true`, and `default: allow`. Its `rules` entries use `match` and `action`. Match fields include `target`, `op`, `path`, `sql`, `env`, and `irreversible`. This is not a final schema.

For each action, apply the [validation and ownership decisions](product-decisions.md#validation-and-ownership). Neither a policy `allow` nor `snapshot-then-allow` bypasses host validation. Keep any stricter policy outcome.

Run validation in steps, from fast and low-cost to slow and expensive. A step decides only when it is confident. Otherwise it passes the action to the next step. Record the deciding step in the validation evidence.

Apply [git protection](#local-filesystem-and-git) and [object-version protection](#s3--r2).

Which checks form each validation step? Which inputs, rules, or models do they use? What time and cost limit applies to each step? How should an operator set limits such as a maximum price?

Which user data may Actalog use to improve validation? Must the customer opt in? Which fields leave the customer's system, and how are they redacted?

## Timeline and rollback

The timeline shows every action in a session, its identity claims, policy outcome, snapshot reference, and a diff where applicable. Each reversible action has a revert button. `actalog rollback <id>` reverses one action. A later extension can reverse a range, such as all actions after action N.

Evaluate and execute a rollback as an action. Append it to the log so the original action and its reversal remain visible. If a later action depends on the action being reversed, report the conflict. Do not silently overwrite newer state.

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

Every action has an owner. No action is recorded without the session claims. Every log entry and snapshot traces back to them.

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

The MVP runs locally.
The CLI, proxy, policy, local snapshot copies, and log stay on the developer's machine.
Postgres and S3/R2 snapshot operations use provider APIs.
The [remote snapshot store](#remote-snapshot-storage) is a later paid service.
See [Phase 2](product-decisions.md#phase-2-developers-and-teams) for other planned hosted features.
