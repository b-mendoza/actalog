# Extensions

This is the planned extension interface. Field names can change. Extensions add features as separate versioned packages without changing the host.

## Extension points

### Identity providers

An identity provider supplies the [session claims](design.md#agent-identity) through `issue_claims`. The host calls it after `on_load` and before the session header. The host adds `session_key` from its per-session keypair. See [Load process](#load-process) for header ordering. A later provider can issue a persistent identity. The host binds each action to the supplied claims.

### Permission policies

The host calls `evaluate` once per classified action. The policy extension returns a [policy outcome](design.md#policy). It can add a rule or replace the evaluator for a match it owns. Host [validation](design.md#policy) decides the outcome for every action. No extension result, including `evaluate` or `classify`, can loosen that decision. An extension may return a stricter outcome such as `deny`. If `evaluate` fails, times out or returns an unreadable value, fail open and report the gap. A required snapshot failure follows the [last resort rule](product-decisions.md#last-resort) instead.

### Action types and target adapters

An action type names an operation the host can classify. The host calls its `classify` hook when it cannot classify a call. A target adapter sends requests to one target system. The [snapshot design](design.md#pre-action-snapshots) defines the initial target families. An extension can add a type such as `payment` or an adapter for a target the host does not ship. [Validation and ownership decisions](product-decisions.md#validation-and-ownership) define payment scope and provider-check independence.

The host sets `irreversible` for built-in action types. For extension types, use the signed manifest's `irreversible` field for `kind: action_type`. An absent field means irreversible. Always treat `payment` as irreversible. No extension result can change the flag.

The host calls the adapter's `snapshot` before executing a `snapshot-then-allow` action. The hook returns an ID. The host logs it and passes it to `restore` during rollback. If the adapter omits `snapshot`, the host applies the [last resort rule](product-decisions.md#last-resort) to each `snapshot-then-allow` action for that target. A `deny` stays `deny`. See [snapshot limits](design.md#what-cannot-be-snapshotted). The host calls `execute` when it runs the action. A payment extension can add a provider adapter.

- If a required snapshot fails, do not run the action. Apply the [last resort rule](product-decisions.md#last-resort). Log the error.
- If `execute` errors, stop the action. Log the error. Do not report success.
- If `restore` errors, report unknown target state. Do not report a rollback. Log the error.

### Receipt sinks

A receipt sink copies signed log entries to another store through `append`, after the host appends them. A sink is a copy, not the [authoritative remote store](nfr/product.md#release-constraints). Customer-held copies are [outside the first release](product-decisions.md#first-release). The host sends every entry to each sink in sequence order. After a sink loads, it receives every earlier entry in the session before new entries. A payment extension can add a receipt sink for a finance log.

The sink must make `append` idempotent per session and sequence number, including retries and replay. If it already holds identical signed bytes for that session and sequence number, return success without storing a second copy. If it already holds different bytes for that session and sequence number, return a conflict.

A sink copy is complete only when every delivery succeeds. Failed delivery can leave a gap. The [verifier](design.md#log-verification) that checks a copy is later work and has stated detection limits.

The host keeps delivery status in a separate log outside the signed hash chain. Status is `accepted`, `retried`, or `failed`. The host does not send delivery status to sinks. On a conflict response, it records `failed` and stops retrying that entry.

If `append` errors, keep the original entry in the remote log. Retry non-conflict failures a limited number of times. Record each retry as `retried`, then record `failed` and stop retrying that entry. The action result does not wait on the sink.

## Manifest

The host refuses a package without a valid manifest. One package implements one `kind`. An integration that needs two extension points ships two packages. The host calls only hooks listed in the manifest.

| Field          | Meaning                                                                                                                                                   |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`         | Stable lowercase identifier. Use a reverse-domain or scoped name.                                                                                         |
| `version`      | Extension semantic version.                                                                                                                               |
| `host_api`     | Host interface version the package targets.                                                                                                               |
| `kind`         | One of `identity_provider`, `permission_policy`, `action_type`, `target_adapter`, `receipt_sink`.                                                         |
| `entry`        | Path to the loadable module inside the package.                                                                                                           |
| `summary`      | One-line description.                                                                                                                                     |
| `capabilities` | Requested host capabilities. An empty list requests none.                                                                                                 |
| `hooks`        | Lifecycle hooks the extension implements.                                                                                                                 |
| `irreversible` | Boolean for `kind: action_type` only. See [Action types and target adapters](#action-types-and-target-adapters) for its meaning and absent-field default. |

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

These rules apply to every extension kind, including identity providers:

- If a package fails a check in steps 3 to 5, do not load it.
- If an extension errors in `on_load`, `issue_claims` or `on_session_start`, drop it and do not use it for any action. Never use a partly initialized extension.
- If the failed extension is `required`, refuse the session before the first action. If it fails before step 8, do not write the header.
- If it is not `required`, start the session without it and report the gap.
- If an optional identity provider fails before step 8, write the header with the available claims and record which claims are missing.
- Log each error.

Append a signed entry for each `evaluate` decision and target adapter call. Every receipt that names an extension includes its `name`, `version`, and `host_api`. The [log contract](design.md#signed-log) defines the other entry fields.

Log each outcome. Use the delivery status log for sink outcomes, not the signed log. If the session stops before the header, report the outcome to the operator instead.

## Versioning and compatibility

The host defines a `host_api` semantic version.

- Patch increments keep the same types and hook names.
- Minor increments may add fields or hooks. Extensions that target the prior minor version keep working.
- Major increments may break the interface. The host refuses extensions that target another major version.

## Open questions

- Should the host load Go modules or WebAssembly modules?
- How should the host isolate extensions?
- Which policy takes precedence when two extensions match one action?
- How should the host select or merge claims from two identity providers?
- The signed log verifier does not check the delivery status log. What rule should an audit of delivery status use?
