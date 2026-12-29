# Shared requirements

## Record authority

- **Planned.** Every client connects to a remote server or sends events to one. Clients and servers read and write agent events and audit logs through a remotely hosted database. The relay sends them through the CLI. The CLI, hosted MCP server and GUI must see one source of truth.
- **Planned.** A record exists only after durable hosted storage and availability through every interface. Outbox entries are queued events, not records. The GUI and hosted MCP server never read the relay or its outbox. Snapshots and backups may stay local.

## Validation

- **Planned.** Fail open and report the gap only on Actalog errors, timeouts, relay failure, record-write failure or judge unavailability. The required snapshot exception below takes precedence.
- **Planned.** Uncertainty is not an error. If a step is uncertain, try the next step. If all steps finish without a confident decision, ask a person through `require-approval` as a last resort.
- **Planned.** Neither policy permission nor an extension may bypass validation or weaken a stricter decision.

### Required snapshot

- **Planned.** If a required snapshot is missing or fails, block the action and tell the agent why. This includes an adapter that omits `snapshot`. Do not execute the action or request human approval. The agent can retry or choose a safer approach. This is an exception to failing open: without the snapshot, data could be lost with no way to undo the action.

## Integrity and portability

- **Planned.** Customers must own the tamper-evident session log. A portable public specification must let others check it independently of a vendor console. Preserve task and validation evidence, including failure reasons when available. See [signed log limits](../design.md#signed-log).
- **Planned.** Report conflicting later actions instead of silently overwriting newer state during rollback. This is not a guarantee of the [destructive database demo](../../cli/docs/architecture.md#postgres-recovery-demo).
- **Planned.** For large targets, snapshot storage cost should track changes rather than total size.
- **Planned.** One integration interface must support harnesses with or without hooks.
