# Use SQLite for the relay outbox

Status: Planned

Bundle only SQLite (`modernc.org/sqlite`, pure Go) for the durable relay outbox. The [current store](../capture-contract.md#owner-only-storage) uses bbolt. The [probe](../../scripts/sqlite-probe/README.md) is separate.

Reason: not recorded
