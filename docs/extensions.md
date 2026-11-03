# Extensions and plugins

> **Design.** This file records the planned extension interface. We will build it on the identity and permissions layer.

The identity and permissions layer is part of the current scope. The host builds, for each agent and each task, a practice world, the checks, and a locked record. Take-back and the signed log stay as the safety net. See [product decisions](product-decisions.md). Generated outcomes and session claims follow [the architecture design](../archive/docs/ARCHITECTURE.md).

## Why extensions

The identity and permissions layer will be open source from its first commit. Other people will add plugins on that layer.

An extension is a versioned package that implements one extension point. The host loads an extension as a plugin.

## Extension points

The host will publish these extension points.

### Identity providers

An identity provider answers who is acting. It will supply the session claims: `agent_id`, `model`, `harness`, `initiator`, `session_key`, and `scope`.

A later provider can issue a persistent agent identity. The host will bind each action to those claims.

### Generated-check adapters

A generated-check adapter helps the host classify one action. The host still builds the checks for this agent and this task. The adapter does not become a rule file a person writes.

The host returns one outcome from the generated net:

| Outcome | Meaning |
| --- | --- |
| `allow` | Run it. Log it. |
| `practice-then-allow` | Run it in the practice world. Apply the checks. Then run it. Log it. |
| `copy-then-allow` | Keep a take-back copy. Run it. Log it with the copy ID. |
| `deny` | Stop it. Log the denial. |

The host never returns a human-approval outcome. A person does not approve each step.

### Action types and target adapters

An action type names an operation the host can classify. A target adapter sends requests to one target system.

The design names these target families: everyday pay, send, delete, and book jobs, plus local files and git, Postgres, and S3/R2 as a starting note. An extension can add a new action type, such as `payment`. A second package can add a target adapter for a system the host does not ship.

### Receipt sinks

A receipt sink is a log destination. It receives a signed log entry after the host appends that entry. The customer owns the local hash-chained log. A sink can copy a receipt to another store.

## Manifest

Each extension will ship a manifest. The host will refuse to load a package that lacks a valid manifest.

| Field | Meaning |
| --- | --- |
| `name` | Stable identifier. Lowercase. Use a reverse-domain or a scoped name. |
| `version` | Extension version. Semantic version. |
| `host_api` | Host interface version this package targets. |
| `kind` | One of `identity_provider`, `check_adapter`, `action_type`, `target_adapter`, `receipt_sink`. |
| `entry` | Path to the loadable module inside the package. |
| `summary` | One-line description. |
| `capabilities` | Host capabilities the extension asks to use. An empty list asks for no capabilities. |
| `hooks` | Lifecycle hooks the extension implements. |
| `integrity` | Digest of the package bytes. The package may also carry a signature of that digest. |

One package implements one `kind`. A vendor that needs two points will ship two packages.

## Load process

The host will load extensions when a session starts.

1. Read the extension list from the session configuration.
2. Resolve each package from the configured search path.
3. Check the manifest schema and the package digest.
4. Check `host_api` compatibility.
5. Grant only the capabilities that this session needs.
6. Call `on_load`, then `on_session_start`.

The host will skip an extension that fails a check. If the failed extension is marked required, the host will refuse to start the session.

Design example of an extension list:

```yaml
extensions:
  - name: example.users-table-delete-check
    version: 1.0.0
    required: false
    capabilities: []
```

This list names plugins the host may load. It is not the product rule set. The host still builds the checks for this agent and this task.

## Versioning and compatibility

The host will publish a `host_api` semantic version.

- A patch increment on `host_api` will keep the same types and hook names.
- A minor increment may add fields or hooks. Extensions that target the prior minor version will keep working.
- A major increment may break the interface. The host will not load an extension that targets a different major version.

The host will record `version` and `host_api` on every receipt that names the extension.

## Lifecycle hooks

| Hook | When the host calls it |
| --- | --- |
| `on_load` | After the host accepts the manifest and grants capabilities. |
| `on_session_start` | After session identity exists and before the first action. |
| `classify` | For an `action_type`, when the host cannot classify the call. |
| `describe` | For a `check_adapter`, when the host builds checks for this job. |
| `prepare` | For a `target_adapter`, before a practice run or a take-back copy. |
| `execute` | For a `target_adapter`, when the host runs the action. |
| `restore` | For a `target_adapter`, when the host takes the action back. |
| `append` | For a `receipt_sink`, after the host writes a signed log entry. |
| `on_session_end` | When the session closes. |
| `on_unload` | Before the host drops the plugin. |

The host will call only the hooks listed in the manifest.

## Error handling

| Failure | Host response |
| --- | --- |
| Manifest, digest, or `host_api` check fails | Do not load the extension. Refuse the session if it is required. |
| Identity provider errors during session start | Refuse the session. |
| `describe` returns an error or a value the host cannot read | Do not return `allow`. Stop the action. Log the denial. |
| Target adapter errors during practice, run, or restore | Stop that step. Record the error. Do not report success. |
| Receipt sink errors | Keep the local signed log. Retry the sink. The action result does not wait on the sink. |

The host will write each of these outcomes to the signed log.

## Security rules

**Least privilege.** An extension receives only the capabilities in its granted list. The host will reject a call that needs a capability that is not granted.

**No secrets by default.** The host will not pass raw credentials, connection strings, or the session private key. An extension that needs a brokered, task-scoped credential must declare a capability for that. The session must grant it.

**Signed receipts.** The host will append a signed log entry for each extension load, each capability grant, each generated outcome, and each adapter or sink call. The entry will name the extension `name`, `version`, and `host_api`.

**Review.** We will review the source, the manifest, and the requested capabilities before we list an extension. A local unsigned package will load only when the session sets an explicit flag.

## Design example: manifest

This block is a design example. The field names can change.

```yaml
name: example.users-table-delete-check
version: 1.0.0
host_api: 1.0.0
kind: check_adapter
entry: check
summary: Help the host classify DELETE on the users table.
capabilities: []
hooks:
  - on_load
  - describe
integrity:
  sha256: 0000000000000000000000000000000000000000000000000000000000000000
```

## Design example: stop a database delete

This sequence is a design example.

The host is building checks for a job that touches Postgres. Deletes and bulk operations default to practice first. This extension helps the host classify `DELETE` on the `users` table.

1. The session lists `example.users-table-delete-check`.
2. The session starts. The host loads the package and records a receipt.
3. The agent sends `DELETE FROM users WHERE id = 1`.
4. The host classifies the call as target `postgres`, operation `delete`, resource `users`.
5. The host calls `describe` on this check adapter.
6. The adapter names the table and the risk. The host builds a `deny` for that table.
7. The host stops the statement. It does not copy. It does not run the SQL.
8. The host appends a signed entry with the identity claims, the classification, the extension name, and the `deny` outcome.

The same statement on another table does not match. The host then uses the next generated check. The default delete check remains practice first.

## Boundaries

The product will keep payments and agentic commerce in its own scope. The plugin API will accept a `payment` action type.

A `payment` action is irreversible. The host will classify it as `irreversible: true`. The practice world runs first. Payment providers run their own checks. The host will not depend on those checks. The host will not hold the payment for a person to approve.

A payment extension may add a target adapter for a provider. It may add a receipt sink for a finance log. It may not skip the practice world. It may not change a real payment to `allow` without the generated checks for that job.

## Open questions

- The host may load a Go module or a WebAssembly module. That language choice is open.
- The host must isolate an untrusted extension. The sandbox design is open.
- The first catalog can be hosted, local-only, or both.
- Two check adapters can describe one action. The precedence rule is open.
