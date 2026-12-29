# CLI and backend requirements

## Recovery

- **Met now.** Keep durable Git snapshots outside the project and its Git directory so they survive project deletion. Observe the [path and transfer limits](../architecture.md#storage-and-transfer). Check the private ref against the bundle commit.
- **Met now.** Honor Git ignore defaults. Exclude ignored untracked files, not tracked files that match an ignore pattern. Never move HEAD, force conflicting overwrites or delete files to clear conflicts. Report conflicts. [Partial application is possible](../architecture.md#rollback-limits).
- **Met now.** Agents can determine the result and next action without parsing prose. See the [JSON contract](../architecture.md#json-result-contract).
- **Met now.** Limit the Postgres demo to `actalog_demo_*` targets and refuse unsupported database attributes to avoid silent loss of those attributes. [Rollback discards intervening writes](../architecture.md#postgres-recovery-demo).

## Capture

- **Met now.** Bound admission and keep unfinished work charged after cancellation. Use the [approved profile](../capture-contract.md#approved-resource-profile), including the stalled-I/O exceptions, soft memory target and structural descriptor budget. Do not silently evict accepted or pending work.
- **Met now.** Keep the owner directory private and reject unsafe paths. Retain prompt, command or file content only with both event and current consent. See [privacy limits](../capture-contract.md#privacy-and-disk-pages).
- **Planned.** Cover the entire agreed Claude Code event set without changing normal launch commands.

## HTTP and telemetry

- **Met now.** Bound header reads at 5 s, request reads and response writes at 30 s each, idle time at 60 s and graceful shutdown at 10 s. Allow 5 s for telemetry export and an independent 5 s shutdown context per client.
- **Met now.** Omit bodies and panic values from request logs. Missing or invalid analytics headers must not fail requests. Keep telemetry construction out of recovery and capture.

## Distribution

- **Planned.** Support a fast CLI, reliable SQL parsing and easy distribution on macOS and Linux.
- **Planned.** Sign ACT-6 releases, publish checksums and pin installation hashes.
