# Receipts and audit

> **Design.** This file records the planned receipt and audit checks. The MVP signed log includes only the local verification. The verifier is open source from the first commit. The other checks are planned or under evaluation. The signed checkpoints and the customer-run witness are under evaluation.

A receipt is one signed log entry. The architecture design describes a hash-chained signed log. See [Signed log](../archive/docs/ARCHITECTURE.md#5-signed-log). A receipt sink can copy a receipt to another store. See [Extensions](extensions.md#receipt-sinks).

## What a signed receipt proves

Each receipt will carry the action, the identity claims, the policy outcome, a timestamp, a sequence number, the hash of the previous receipt, and a signature from the session key.

A holder can detect an edit, a reorder, or a removal inside the chain. Without a checkpoint held outside the writer, a holder cannot detect a cut at the end, or a full rewrite that the writer signs again. Changing one receipt breaks the hash chain. The holder can see the break.

This is tamper evidence on the copy the holder has.

## Known limit

One signer cannot prove that it left nothing out when it first wrote the log.

A writer who omits an action never creates a receipt for it. The remaining chain still verifies. Sequence numbers on that chain still look complete.

The design keeps this limit visible. The design also adds checks that help an auditor test that Bedrock did not lie or hide an action.

No single check below proves completeness. The planned set makes omission and silent rewrite harder to hide.

## Local verification (MVP)

The MVP verifier checks a copy of the log on the local machine. It does not need an external party.

The verifier checks these items:

- The signature on each receipt.
- The hash link from each receipt to the previous receipt.
- The sequence number on each receipt.

The verifier detects an edit, a removal, or a reorder inside the chain.

The verifier cannot detect a cut at the end of the log. It cannot detect a full rewrite that the writer signs again. These cases need a checkpoint held outside the writer. The external checkpoint and the witness are not in the MVP. See [Signed checkpoints](#signed-checkpoints).

## Planned audit checks

### Sequence numbers and gap detection

The host will give each receipt a sequence number that increases by one. This check is part of the local verification.

**Proves.** A missing number in a copy is a detectable gap. Two receipts that share a number are a detectable clash.

**Does not prove.** A writer who never numbers an omitted action still produces a consecutive sequence.

### Signed checkpoints

**Status.** Not in the MVP. This check is under evaluation. Bedrock may not need it.

On a schedule, the host will publish a signed checkpoint: the RFC 6962 Merkle tree root over the log entries, plus the tree size. An independent witness or a public append-only log will store that checkpoint.

A C2SP checkpoint needs an RFC 6962 Merkle tree over the log entries. The host must keep that tree in addition to the hash chain. The MVP log has only the hash chain. See [Signed log](../archive/docs/ARCHITECTURE.md#5-signed-log).

The checkpoint format we would reuse is a C2SP transparency-log checkpoint: origin, tree size, and Merkle root. Source: https://c2sp.org/tlog-checkpoint@v1.1.0. That root is the RFC 6962 Merkle hash of the leaves at that size. Source: https://www.rfc-editor.org/rfc/rfc6962

A witness can cosign a new checkpoint after it checks a consistency proof against the last checkpoint it accepted. The C2SP witness protocol defines that exchange. Source: https://c2sp.org/tlog-witness@v1.1.0. The witness spec still discusses stopping split views for monitors and defines a GET for a recent checkpoint.

**Proves.** After a witness accepts a checkpoint, a later tree that drops or rewrites earlier leaves will fail the consistency check, for a verifier that checks the witness cosignatures. History that was published cannot be replaced in secret.

**Does not prove.** Actions that the writer never submitted as leaves are absent from the tree. The witness cannot invent them.

### Target acknowledgements

The host will ask the system it changed for its own trace. A Postgres write identifier or a git object hash is an acknowledgement. The host will call that countersigned only when the target can sign.

**Proves.** The target recorded a related event. The two records can be bound in the receipt.

**Does not prove.** The host logged every change the target saw. The target recorded every receipt the host wrote.

### Reconciliation against target logs

The host will compare receipts to the target's own logs for a stated window. A Postgres write-ahead log records a change before the data file changes. Source: https://www.postgresql.org/docs/current/wal-intro.html. WAL files are recycled or removed after checkpoints unless they are archived. Source: https://www.postgresql.org/docs/current/wal-configuration.html. WAL does not record which agent acted. Reconciliation needs WAL archiving or logical decoding. Source: https://www.postgresql.org/docs/current/logicaldecoding.html. A cloud audit log is another source when the target offers one.

The host will publish a mismatch report for that window.

**Proves.** A receipt with no matching target event, or a target event with no matching receipt, is visible in the report for the window that both logs cover.

**Does not prove.** Completeness outside that window. Completeness when the target log is missing, truncated, or unavailable.

### Open verifier with reproducible builds

We will publish a verifier and the source that builds it. Other people will rebuild it. A build is reproducible when the same source, environment, and instructions yield bit-by-bit identical artifacts. Source: https://reproducible-builds.org/docs/definition/

**Proves.** A third party can check signatures, hashes, sequence numbers, and checkpoints without our binary. A matching rebuild shows the verifier artifact came from that source.

**Does not prove.** The writer logged every action. A correct verifier can only check the data it is given.

### Independent audits and a public threat model

We will publish a threat model. An independent third party will audit the log, the verifier, and the witness path against that model.

**Proves.** An outside review happened on a stated date against a stated model.

**Does not prove.** The writer stays honest after the audit. The model listed every attack.

### Customer-run witness

**Status.** Not in the MVP. This check is under evaluation. Bedrock may not need it.

A customer would be able to run a witness that they control. That witness would accept checkpoints for their log and keep the last consistent tree they approved.

**Proves.** The customer holds an independent record of the checkpoints they accepted. A later rewrite of those leaves will fail their consistency check.

**Does not prove.** Completeness of actions the host never submitted.

## Alternatives considered

### A full blockchain

A public chain would timestamp a checkpoint without one private witness. Many observers would then see a later rewrite of a published root.

A chain also adds cost and delay. It leaks metadata to a public network. It conflicts with later deletion or redaction of a receipt. It still misses actions that the writer never submitted. A chain cannot see a receipt that nobody posted.

**Decision.** We will not run a chain. We will reuse existing standards and building blocks. We will not invent a new signature scheme or a new tree hash.

| Building block | What it covers | Source |
| --- | --- | --- |
| Certificate Transparency Version 2.0 | Experimental. Replaces RFC 6962. Append-only Merkle log, inclusion proofs, and consistency proofs. The RFC specifies TLS server certificates. It also says the same log mechanism can store other binary data. | https://www.rfc-editor.org/rfc/rfc9162 |
| RFC 6962 Merkle hash tree | Obsoleted by RFC 9162. Still the leaf and node hash that C2SP checkpoints use. | https://www.rfc-editor.org/rfc/rfc6962 |
| C2SP checkpoint | Signed origin, tree size, and Merkle root | https://c2sp.org/tlog-checkpoint@v1.1.0 |
| C2SP witness protocol | Cosignature after a consistency check | https://c2sp.org/tlog-witness@v1.1.0 |
| JSON Web Signature | Standard signed content in JSON | https://www.rfc-editor.org/rfc/rfc7515 |
| Ed25519 in JWS | RFC 8037 puts Ed25519 in JOSE. RFC 9864 updates RFC 8037. RFC 9864 deprecates the `EdDSA` alg. It registers the fully specified `Ed25519` alg. Use `Ed25519`. | https://www.rfc-editor.org/rfc/rfc8037 and https://www.rfc-editor.org/rfc/rfc9864 |
| Ed25519 | RFC 8032 is Informational. FIPS 186-5 (February 2023) approves EdDSA and Ed25519. | https://www.rfc-editor.org/rfc/rfc8032.html and https://csrc.nist.gov/pubs/fips/186-5/final |
| Time-Stamp Protocol | Proof that a hash existed before a TSA time if you trust the TSA. RFC 5816 updates RFC 3161. No completeness proof. | https://www.rfc-editor.org/rfc/rfc3161 and https://www.rfc-editor.org/rfc/rfc5816 |
| RFC 9942 COSE Receipts | Standards Track, June 2026. Open to evaluate. We have not chosen it. | https://www.rfc-editor.org/rfc/rfc9942 |

## Open questions

- The signature wrapper can be JSON Web Signature or raw Ed25519. No decision yet.
- The checkpoint interval is open.
- Bedrock may not need an external checkpoint. That decision is open.
- The default witness operator is open. A customer-run witness is under evaluation.
- The mismatch report can be public, customer-only, or both.
- A published checkpoint can leak metadata. The redaction rule for a receipt that later must be hidden is open.
- Target logs can be missing or truncated. The retry and fail rule for that case is open.
- RFC 9942 (COSE Receipts) is open to evaluate. We have not chosen it. The SCITT architecture is RFC 9943. Sources: https://www.rfc-editor.org/rfc/rfc9942 and https://www.rfc-editor.org/rfc/rfc9943.
