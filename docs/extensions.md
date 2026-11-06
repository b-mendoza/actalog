# Extensions

This is the planned extension interface. Field names can change. Extensions add features as separate versioned packages without changing the host.

## Extension points

### Identity providers

An identity provider supplies the [session claims](design.md#agent-identity) through `issue_claims`. The host calls it after `on_load` and before the session header. The host adds `session_key` from its per-session keypair. See [Load process](#load-process) for header ordering. A later provider can issue a persistent identity. The host binds each action to the supplied claims.

### Permission policies

The host calls `evaluate` once per classified action. The policy extension returns a [policy outcome](design.md#policy). It can add a rule or replace the evaluator for a match it owns. It must obey the [irreversible-action floor](#action-types-and-target-adapters). If `evaluate` errors or returns an unreadable value, hold for `require-approval`. Do not return `allow`.

### Action types and target adapters

An action type names an operation the host can classify. The host calls its `classify` hook when it cannot classify a call. A target adapter sends requests to one target system. The [snapshot design](design.md#pre-action-snapshots) defines the initial target families. An extension can add a type such as `payment` or an adapter for a target the host does not ship. [Product decisions](product-decisions.md#product-focus) define payment scope and provider-check independence.

The host sets `irreversible` for built-in action types. For extension types, use the signed `action_type` manifest field. An absent field means irreversible. Always treat `payment` as irreversible. No extension result can change the flag.

Hold every irreversible action for `require-approval`. This floor applies to `evaluate`, `classify`, and all other results. An extension may return a stricter outcome such as `deny`, but never `allow` or `snapshot-then-allow` for these actions.

The host calls the adapter's `snapshot` before executing a `snapshot-then-allow` action. The hook returns an ID. The host logs it and passes it to `restore` during rollback. If the adapter omits `snapshot`, the host changes `snapshot-then-allow` to `require-approval` for that target. A `deny` stays `deny`. See [snapshot limits](design.md#what-cannot-be-snapshotted). The host calls `execute` when it runs the action. A payment extension can add a provider adapter.

- If `snapshot` errors, do not run the action. Hold for `require-approval`. Tell the approver that no snapshot exists. Log the error.
- If `execute` errors, stop the action. Log the error. Do not report success.
- If `restore` errors, report unknown target state. Do not report a rollback. Log the error.

### Receipt sinks

A receipt sink copies signed log entries to another store through `append`, after the host appends them. The local signed log remains authoritative. The host sends every entry to each sink in sequence order. After a sink loads, it receives every earlier entry in the session before new entries. A payment extension can add a receipt sink for a finance log.

The sink must make `append` idempotent per session and sequence number. If it already holds identical signed bytes for that session and sequence number, return success without storing a second copy. If it already holds different bytes for that session and sequence number, return a conflict. Apply this rule to retries and replay of earlier entries after the sink loads.

A sink copy is complete only when every delivery succeeds. Failed delivery can leave a gap. Check the copy with the [local verifier](design.md#local-verification-mvp), subject to its stated detection limits.

The host keeps delivery status in a separate log outside the signed hash chain. Status is `accepted`, `retried`, or `failed`. It does not send delivery status to sinks, so status never causes a sink call. On a conflict response, it records `failed` and stops retrying that entry.

If `append` errors, keep the local log. Retry non-conflict failures a limited number of times. Record each retry as `retried`, then record `failed` and stop retrying that entry. The action result does not wait on the sink.

## Manifest

The host refuses a package without a valid manifest. One package implements one `kind`. An integration that needs two extension points ships two packages. The host calls only hooks listed in the manifest.

| Field | Meaning |
| --- | --- |
| `name` | Stable lowercase identifier. Use a reverse-domain or scoped name. |
| `version` | Extension semantic version. |
| `host_api` | Host interface version the package targets. |
| `kind` | One of `identity_provider`, `permission_policy`, `action_type`, `target_adapter`, `receipt_sink`. |
| `entry` | Path to the loadable module inside the package. |
| `summary` | One-line description. |
| `capabilities` | Requested host capabilities. An empty list requests none. |
| `hooks` | Lifecycle hooks the extension implements. |
| `irreversible` | Boolean for `kind: action_type` only. See the [irreversible-action floor](#action-types-and-target-adapters) for its meaning and absent-field default. |

## Package integrity

The manifest carries no digest. A digest inside the package cannot show that the package is unchanged.

Review each extension's source, manifest, and requested capabilities before signing a release. Actalog signs each release with a detached signature over the SHA-256 digest of the package archive bytes. The signature ships beside the archive. The host verifies it against the Actalog release key bundled with the host. It loads only Actalog-signed packages.

An operator can pin an expected digest with `sha256` in the package's `actalog.yaml` entry. The host then loads it only if the digest matches.

## Load process

Load extensions at session start. Complete steps 2 to 7 for identity providers before steps 2 to 6 for other kinds.

1. Read `extensions` from `actalog.yaml`. Each entry selects `name` and `version`, requested `capabilities`, optional `sha256`, and whether it is `required`.
2. Resolve each package from the configured search path.
3. Apply the [package integrity checks](#package-integrity).
4. Check the manifest schema and its `name` and `version` against the configuration entry.
5. Check `host_api` compatibility.
6. Grant only operator-approved capabilities. Grant least privilege. Reject a call that needs a capability outside the granted list.

   Pass no raw credentials, connection strings, or session private key. A brokered, task-scoped credential needs a declared capability and operator approval.

7. For each identity provider, call `on_load`, then `issue_claims`.
8. Generate the per-session keypair. Write the session header with the claims from step 7.
9. Append a signed entry for each identity provider load and each capability grant.
10. For each other extension, call `on_load`. Append a signed entry for each load and each capability grant.
11. Call `on_session_start` on every remaining extension, before the first action.

The host cannot sign entries before the header exists. Keep results from steps 3 to 7 and append their entries after step 8. Call `on_session_end` when the session closes. Call `on_unload` before the host drops the extension.

- If a non-identity package fails a check in steps 3 to 5, do not load it. Refuse the session if it is required.
- If an identity provider fails any of those checks, refuse the session even if it is not required. Do not write the header.
- If an identity provider errors in `on_load` or `issue_claims`, refuse the session. Do not write the header.
- If an identity provider errors in `on_session_start`, refuse the session before the first action. Log the error.
- If another extension errors in `on_load` or `on_session_start`, refuse the session before the first action if it is required. Otherwise, drop it and do not use it for any action. Never use a partly initialized extension. Log the error.

Append a signed entry for each `evaluate` decision and target adapter call. Every receipt that names an extension includes its `name`, `version`, and `host_api`. The [log contract](design.md#signed-log) defines the other entry fields.

Log each outcome. Use the delivery status log for sink outcomes, not the signed log. If the session stops before the header, report the outcome to the operator instead.

## Versioning and compatibility

The host defines a `host_api` semantic version.
- Patch increments keep the same types and hook names.
- Minor increments may add fields or hooks. Extensions that target the prior minor version keep working.
- Major increments may break the interface. The host refuses extensions that target another major version.

## Lifecycle hooks

Call only hooks listed in the manifest.

| Hook | When the host calls it |
| --- | --- |
| `on_load` | After package acceptance and capability grants. |
| `issue_claims` | For an `identity_provider`, after `on_load` and before the session header. Returns session claims. |
| `on_session_start` | After the header and before the first action. |
| `evaluate` | For a `permission_policy`, once per classified action. |
| `classify` | For an `action_type`, when the host cannot classify a call. Obey [Security rules](#security-rules). |
| `snapshot` | For a `target_adapter`, before execution of a `snapshot-then-allow` action. Returns the snapshot ID. |
| `execute` | For a `target_adapter`, when the host runs the action. |
| `restore` | For a `target_adapter`, during rollback. Receives the ID from `snapshot`. |
| `append` | For a `receipt_sink`, after a signed log append, with the ordering and replay in [Receipt sinks](#receipt-sinks). |
| `on_session_end` | When the session closes. |
| `on_unload` | Before the host drops the extension. |

## Error handling

| Failure | Host response |
| --- | --- |
| Non-identity package fails signature, digest pin, manifest schema, `name` or `version` match, or `host_api` check | Do not load it. Refuse the session if it is required. |
| Identity provider fails any of those checks | Refuse the session even if the provider is not required. Do not write the header. |
| Identity provider errors in `on_load` or `issue_claims` | Refuse the session. Do not write the header. |
| Identity provider errors in `on_session_start` | Refuse the session before the first action. Log the error. |
| Non-identity extension errors in `on_load` or `on_session_start` | Refuse the session before the first action if it is required. Otherwise, drop it and do not use it for any action. Never use a partly initialized extension. Log the error. |
| `evaluate` errors or returns an unreadable value | Do not return `allow`. Hold for `require-approval`. |
| `snapshot` errors | Do not run the action. Hold for `require-approval`. Tell the approver that no snapshot exists. Log the error. |
| `execute` errors | Stop the action. Log the error. Do not report success. |
| `restore` errors | Report unknown target state. Do not report a rollback. Log the error. |
| `append` errors | Keep the local log and apply [sink retry rules](#receipt-sinks). The action result does not wait on the sink. |

Log each outcome. Use the delivery status log for sink outcomes, not the signed log. If the session stops before the header, report the outcome to the operator instead.

## Security rules

- Grant least privilege. Reject a call that needs a capability outside the granted list.
- Pass no raw credentials, connection strings, or session private key. A brokered, task-scoped credential needs a declared capability and operator approval.
- The host sets `irreversible` for built-in action types. For extension types, use the signed `action_type` manifest field. An absent field means irreversible. Always treat `payment` as irreversible. No extension result can change the flag. Hold every irreversible action for `require-approval`. This floor applies to `evaluate`, `classify`, and all other results. An extension may return a stricter outcome such as `deny`, but never `allow` or `snapshot-then-allow` for these actions.
- Append a signed entry for each extension load, capability grant, `evaluate` decision, and target adapter call. Every receipt that names an extension includes its `name`, `version`, and `host_api`. The [log contract](design.md#signed-log) defines the other entry fields.
- Review each extension's source, manifest, and requested capabilities before signing a release.

## Boundaries

[Product decisions](product-decisions.md#product-focus) define payment scope and provider-check independence. The interface accepts a `payment` action type under [Action types and target adapters](#action-types-and-target-adapters). A payment extension can add a provider adapter or a receipt sink for a finance log. The same security rules apply.

## Open questions

- Should the host load Go modules or WebAssembly modules?
- How should the host isolate extensions?
- Which policy takes precedence when two extensions match one action?
- How should the host select or merge claims from two identity providers?
- The signed log verifier does not check the delivery status log. What rule should an audit of delivery status use?
