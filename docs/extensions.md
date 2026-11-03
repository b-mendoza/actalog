# Extensions

> **Design.** This file describes the planned extension interface. The interface is closed source. It uses the open-source identity and permissions layer.

The identity and permissions layer is part of the current scope. The build order starts with undo and the signed log. See [product decisions](product-decisions.md). Policy outcomes and session claims follow [the architecture design](../archive/docs/ARCHITECTURE.md).

## Why extensions

Extensions let Bedrock add identity providers, permission policies, action types, target adapters, and receipt sinks as separate versioned packages. Each package adds a feature without a change to the host.

An extension is a versioned package that implements one extension point. The host will load each extension when a session starts.

Bedrock builds all extensions. People outside Bedrock do not write extensions.

The source boundary follows [product decisions](product-decisions.md):

- Open source from the first commit: the identity and permissions layer, the signed log specification, and the verifier.
- Closed source: undo, the extensions and their interface contract, the integrations that Bedrock builds, and the engine that runs and manages them.

## Extension points

The host will publish these extension points.

### Identity providers

An identity provider answers who is acting. It will supply the session claims through the `issue_claims` hook: `agent_id`, `model`, `harness`, `initiator`, and `scope`. The host will add `session_key` from the per-session keypair.

The host will call `issue_claims` before it writes the session header. The session header binds the session key to the claims. See [Signed log](../archive/docs/ARCHITECTURE.md#5-signed-log). The host will load identity providers before the other kinds.

A later provider can issue a persistent agent identity. The host will bind each action to those claims.

### Permission policies

A permission policy evaluates one classified action and returns one outcome:

| Outcome | Meaning |
| --- | --- |
| `allow` | Run it. Log it. |
| `snapshot-then-allow` | Snapshot the target. Run it. Log it with the snapshot ID. |
| `require-approval` | Hold it until a human approves. |
| `deny` | Stop it. Log the denial. |

The host will apply the same outcomes that `bedrock.yaml` uses. A policy extension can add a rule. It can also replace the evaluator for a match it owns. A policy extension cannot lower `require-approval` for an irreversible action. See the irreversible action rule in [Security rules](#security-rules).

### Action types and target adapters

An action type names an operation the host can classify. A target adapter sends requests to one target system.

The design names these target families: local files and git, Postgres, and S3/R2. An extension can add a new action type, such as `payment`. A second package can add a target adapter for a system the host does not ship.

Each action type has an `irreversible` flag. The host will set the flag for each action type that the host ships. For a type that an extension adds, the `action_type` manifest will declare `irreversible: true` or `irreversible: false`. Bedrock will sign each package. The host will therefore trust that value. When the manifest does not have the field, the host will treat the type as irreversible. The host will treat each `payment` action as irreversible, whatever the manifest declares. A `classify` result cannot change the flag.

A target adapter will take the snapshot for its target through the `snapshot` hook. The hook will return a snapshot ID. The host will log that ID and pass it to `restore`.

A target adapter can omit the `snapshot` hook. Then the host will change each `snapshot-then-allow` outcome on that target to `require-approval`. A `deny` outcome stays `deny`. The architecture design does the same for side effects that cannot be snapshotted. See [What cannot be snapshotted](../archive/docs/ARCHITECTURE.md#what-cannot-be-snapshotted).

### Receipt sinks

A receipt sink is a log destination. It receives a signed log entry after the host appends that entry. The customer owns the local hash-chained log. A sink can copy a receipt to another store.

The host will send every entry of the signed log to each receipt sink, in sequence order. A sink copy therefore has no hash breaks and no sequence gaps. The local verifier can check the copy. See [Local verification](receipts-audit.md#local-verification-mvp).

After a sink loads, the host will send it each earlier entry of the session. Then the host will send it each new entry.

The host will keep the delivery status of each entry in a separate delivery status log. The status is `accepted`, `retried`, or `failed`. The delivery status log is outside the hash chain of the signed log. The host will not send delivery status to receipt sinks. Delivery status therefore never causes a sink call.

The host will retry a failed delivery a limited number of times. Then the host will record the status `failed` and stop retrying that entry.

## Manifest

Each extension will ship a manifest. The host will refuse to load a package that lacks a valid manifest.

| Field | Meaning |
| --- | --- |
| `name` | Stable identifier. Lowercase. Use a reverse-domain or a scoped name. |
| `version` | Extension version. Semantic version. |
| `host_api` | Host interface version this package targets. |
| `kind` | One of `identity_provider`, `permission_policy`, `action_type`, `target_adapter`, `receipt_sink`. |
| `entry` | Path to the loadable module inside the package. |
| `summary` | One-line description. |
| `capabilities` | Host capabilities the extension asks to use. An empty list asks for no capabilities. |
| `hooks` | Lifecycle hooks the extension implements. |
| `irreversible` | Only for `kind: action_type`. `true` or `false`. Declares whether an action of the added type is irreversible. When the field is absent, the host will treat the type as irreversible. See [Action types and target adapters](#action-types-and-target-adapters). |

One package implements one `kind`. An integration that needs two extension points will ship as two packages.

## Package integrity

The manifest will not carry a digest. A digest inside the package cannot show that the package did not change.

Bedrock will sign each package release. The signature will be a detached signature over the SHA-256 digest of the package archive bytes. The signature will ship next to the package archive, not inside it.

The host will check the signature against the Bedrock release key. That key will ship with the host. The host will load only packages that Bedrock signed.

An operator can also pin the expected digest in `bedrock.yaml`. Add a `sha256` value to the extension entry. Then the host will load the package only when its digest matches that value.

## Load process

The host will load extensions when a session starts. Steps 2 to 6 apply to each extension. Step 7 applies only to identity providers. The host will complete steps 2 to 7 for the identity providers before it starts steps 2 to 6 for the other kinds.

1. Read the extension list from `bedrock.yaml`.
2. Resolve each package from the configured search path.
3. Compute the SHA-256 digest of the package archive bytes. Check the Bedrock release signature over that digest. If the entry has a `sha256` value, check that the digest matches it.
4. Check the manifest schema. Check that the manifest `name` and `version` match the `bedrock.yaml` entry.
5. Check `host_api` compatibility.
6. Grant only the capabilities that the operator approved.
7. For each identity provider, call `on_load`, then `issue_claims`.
8. Generate the per-session keypair. Write the session header with the claims from step 7.
9. Append a signed entry for each identity provider load and each capability grant.
10. For each other extension, call `on_load`. Append a signed entry for each load and each capability grant.
11. Call `on_session_start` on each extension.

The host cannot sign an entry before the session header exists. The host will keep each result from steps 3 to 7. It will append the entries for those results after step 8.

The host will refuse to start the session when an identity provider fails a check. This rule applies whether or not the identity provider is marked required. The host will skip each other extension that fails a check. If that extension is marked required, the host will refuse to start the session.

Design example of an extension list in `bedrock.yaml`:

```yaml
extensions:
  - name: example.deny-users-table-delete
    version: 1.0.0
    sha256: 0000000000000000000000000000000000000000000000000000000000000000
    required: false
    capabilities: []
```

## Versioning and compatibility

The host will publish a `host_api` semantic version.

- A patch increment on `host_api` will keep the same types and hook names.
- A minor increment may add fields or hooks. Extensions that target the prior minor version will keep working.
- A major increment may break the interface. The host will not load an extension that targets a different major version.

The host will record `version` and `host_api` on every receipt that names the extension.

## Lifecycle hooks

| Hook | When the host calls it |
| --- | --- |
| `on_load` | After the host accepts the package and grants capabilities. |
| `issue_claims` | For an `identity_provider`, after `on_load` and before the host writes the session header. Returns the session claims. |
| `on_session_start` | After the session header exists and before the first action. |
| `evaluate` | For a `permission_policy`, once per classified action. |
| `classify` | For an `action_type`, when the host cannot classify the call. The result cannot change the `irreversible` flag of the type. |
| `snapshot` | For a `target_adapter`, before the host runs a `snapshot-then-allow` action. Returns the snapshot ID. |
| `execute` | For a `target_adapter`, when the host runs the action. |
| `restore` | For a `target_adapter`, when the host rolls the action back. Receives the snapshot ID from `snapshot`. |
| `append` | For a `receipt_sink`, after the host appends a signed log entry. Receives every entry of the signed log, in sequence order. A sink that loads late first receives each earlier entry of the session. |
| `on_session_end` | When the session closes. |
| `on_unload` | Before the host drops the extension. |

The host will call only the hooks listed in the manifest.

## Error handling

| Failure | Host response |
| --- | --- |
| Signature, digest pin, manifest schema, `name` and `version` match, or `host_api` check fails for an extension that is not an identity provider | Do not load the extension. Refuse the session if the extension is marked required. |
| Identity provider fails a signature, digest pin, manifest schema, `name` and `version` match, or `host_api` check | Refuse the session, whether or not the identity provider is marked required. Do not write the session header. |
| Identity provider errors during `on_load` or `issue_claims` | Refuse the session. Do not write the session header. |
| `evaluate` returns an error or a value the host cannot read | Do not return `allow`. Hold the action for `require-approval`. |
| Target adapter errors during `snapshot` | Do not run the action. Hold it for `require-approval`. Tell the approver that no snapshot exists. Log the error. |
| Target adapter errors during `execute` | Stop the action. Log the error. Do not report success. |
| Target adapter errors during `restore` | Report the target state as unknown. Do not report a rollback. Log the error. |
| Receipt sink errors during `append` | Keep the local signed log. Retry the delivery a limited number of times. Record each retry as `retried` in the delivery status log. Then record the status `failed` and stop retrying that entry. The action result does not wait on the sink. |

The host will log each of these outcomes. It will log a receipt sink outcome in the delivery status log, not in the signed log. When a session stops before the host writes the session header, the host will report the outcome to the operator instead.

## Security rules

**Least privilege.** An extension receives only the capabilities in its granted list. The host will reject a call that needs a capability that is not granted.

**No secrets by default.** The host will not pass raw credentials, connection strings, or the session private key. An extension that needs a brokered, task-scoped credential must declare a capability for that. The operator must grant it.

**Irreversible actions.** The host will set the `irreversible` flag of each action type. For a type that an extension adds, the flag will come from the `irreversible` field of the signed `action_type` manifest. When the field is absent, the type is irreversible. No extension result can change the flag. The host will hold each irreversible action for `require-approval`. No extension result can lower `require-approval` for an irreversible action. This rule applies to a policy `evaluate` result, an action type `classify` result, and each other extension result. An extension can make the outcome stricter, such as `deny`. It cannot change the outcome to `allow` or `snapshot-then-allow`.

**Signed receipts.** The host will append a signed log entry for each extension load, each capability grant, each `evaluate` decision, and each target adapter call. The entry will name the extension `name`, `version`, and `host_api`. The host will send every signed log entry to each receipt sink. The host will keep sink delivery status in the delivery status log, outside the hash chain.

**Release review.** Bedrock will review the source, the manifest, and the requested capabilities of each extension before it signs a release.

## Design example: manifest

This block is a design example. The field names can change.

```yaml
name: example.deny-users-table-delete
version: 1.0.0
host_api: 1.0.0
kind: permission_policy
entry: policy
summary: Deny DELETE on the users table.
capabilities: []
hooks:
  - on_load
  - evaluate
```

## Design example: block a database delete

This sequence is a design example.

An operator wants the host to stop `DELETE` on the `users` table. Deletes and bulk operations default to `snapshot-then-allow`. This extension adds a `deny` for that table.

1. The operator installs `example.deny-users-table-delete` and lists it under `extensions`.
2. The session starts. The host loads the package and records a receipt.
3. The agent sends `DELETE FROM users WHERE id = 1` through the MCP proxy or the CLI shim.
4. The host classifies the call as target `postgres`, operation `delete`, resource `users`.
5. The host calls `evaluate` on this policy extension.
6. The extension matches the table and returns `deny`.
7. The host stops the statement. It does not snapshot. It does not run the SQL.
8. The host appends a signed entry with the identity claims, the classification, the extension name, and the `deny` outcome.

The same statement on another table does not match. The host then uses the next policy rule. The default delete rule remains `snapshot-then-allow`.

## Boundaries

The product will keep payments and agentic commerce in its own scope. The extension interface will accept a `payment` action type.

A `payment` action is irreversible. The host will classify it as `irreversible: true` and assign `require-approval`. Payment providers run their own checks. The host will not depend on those checks.

A payment extension can add a target adapter for a provider. It can add a receipt sink for a finance log. The irreversible action rule in [Security rules](#security-rules) applies to it as it applies to each other extension.

## Open questions

- The public product name must change. The Bedrock codename collides with AWS Bedrock. See [the roadmap](../archive/docs/ROADMAP.md#open-decisions).
- The host may load a Go module or a WebAssembly module. That language choice is open.
- The isolation between the host and an extension is open.
- Two policy extensions can match one action. The precedence rule is open.
- Two identity providers can be listed. The rule that selects or merges their claims is open.
- The delivery status log is outside the hash chain, so nobody can verify it. The rule for an audit of delivery status is open.
