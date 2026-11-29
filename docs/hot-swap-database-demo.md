# Hot-swap database demo

This is a planned local demo, not current behavior. No swap time,
failed-request count, or latency figure has been measured.

SQLite is a local prototype outside the [MVP scope](product-decisions.md#build-order).

## Demo requirements

Classify destructive actions before execution. Show two paths. The
prevention path denies the action. The undo path allows the action after a
snapshot. It then restores that snapshot.

The goal is no additional errors during cutover itself. The period from
damage through recovery can still include failed requests, delay, and lost writes.

### Postgres with PgBouncer

Use local Docker Compose with `postgres:16`, transaction-mode
PgBouncer, and a small HTTP app that reads and writes `orders` through
PgBouncer. Run a fixed-rate load generator such as `k6` or `hey`.
Record status codes and latency. Define `orders.id` as
`GENERATED ALWAYS AS IDENTITY`, not `serial`.

Before the agent runs a destructive statement, take a pre-action copy.
Cover `DROP`, `TRUNCATE`, and `DELETE` without `WHERE`. The harness stores
the original sequence's `last_value` with this copy. Use
`pg_get_serial_sequence('orders', 'id')` to find the sequence name.
This example assumes `orders_id_seq`. See [sequence names][E36] and
[sequence state][E37].

```sql
BEGIN;
CREATE TABLE orders_snap (LIKE orders INCLUDING ALL);
INSERT INTO orders_snap OVERRIDING SYSTEM VALUE SELECT * FROM orders;
SELECT last_value FROM orders_id_seq;
COMMIT;
```

Alternatives are `pg_dump -t` or a template database.

On the prevention path, deny `DROP TABLE orders`. Show the agent
identity and denial reason. Zero impact is a target.

On the undo path, allow the destructive action. Observe app errors.
Have the demo harness detect the damage and restore the snapshot.
For recovery after `DROP`, do not rename the missing table:

```sql
BEGIN;
SET LOCAL lock_timeout = '2s';
ALTER TABLE orders_snap RENAME TO orders;
COMMIT;
```

If the damaged table still exists, use this separate swap pattern.
[DoorDash's migration][E01] uses table renames in one transaction.

```sql
BEGIN;
SET LOCAL lock_timeout = '2s';
ALTER TABLE orders RENAME TO orders_bad;
ALTER TABLE orders_snap RENAME TO orders;
COMMIT;
```

Before the swap, use `setval` to set the restored table's sequence
to the greatest of the saved value, the live original sequence value
when the damaged table still exists, and `max(id)` in the restored rows.
See the sequence and dependency constraints in [Limits](#limits).

For a whole-database wipe, use `PAUSE app;`, edit the PgBouncer
configuration to point to the restored host and database, then run
`RELOAD; RESUME app;`. The [PgBouncer FAQ][E17] says `RELOAD` closes old
server connections when released. New connections use the new target.
Apply the timeout conditions in [Limits](#limits).

### SQLite prototype

Use a local Rails app with `hotswap`, or a small Go or Node server
with an RWMutex. Serve reads and writes while a load generator runs.

Before `rm db/production.sqlite3` or `DELETE FROM items`, take a
snapshot with the SQLite backup API, for example
`hotswap cp db/production.sqlite3 ./snap.sqlite3`. The [hotswap repository][E08]
describes this backup API use. Alternatively, use Litestream point-in-time restore.
[Litestream][E12] replicates WAL changes into snapshots and [LTX files][E13].
Restore points are LTX-file boundaries, not every transaction. Use
`litestream restore -timestamp <RFC3339> -o restored.db db`.
The `-dry-run` option checks the restore. [Restore reference][E12].

After damage, push the snapshot back. Check integrity and schema,
take the lock, close connections, rename, reconnect, then release the
lock. Test that requests queue instead of failing.

[hotswap][E08] wraps each request in a shared Mutex. It streams a temporary
database, runs `PRAGMA integrity_check`, and compares `sqlite_master` CREATE
statements. Its [pinned code][E38] takes the lock, calls
`clear_all_connections!`, renames, releases the lock, then reconnects.
Reconnection before lock release is this demo's requirement, not hotswap's order.
[rqlite's SwappableDB][E10] uses RWMutex, closes the database, removes old
database/WAL/SHM files, renames, and reopens.

Exercise file removal with open connections. The process can keep a
deleted inode open. Do not replace this case with a closed-file test.

### Display and measurements

Show both paths in one split view. Include the agent terminal or
session, a live 2xx/5xx request graph, a swap timer, and the signed denial
or reversal log entry. Identify the agent and the action that was denied
or reverted.

Publish these actual values without improvement claims:

- Swap duration:
  - Postgres table rename: lock wait plus commit.
  - PgBouncer whole-database cutover: from issuing `PAUSE` through
    successful `RESUME`.
  - SQLite: lock hold time.
- Failed requests from the destructive action through recovery and swap.
- p50 and p99 latency for requests in the swap interval. Include requests
  queued during that interval, even if they complete after it.
- Lost rows or writes made after the snapshot.

Count recovery failures separately from the cutover-only goal in
[Demo requirements](#demo-requirements).

## Limits

| Constraint                    | Required qualification or action                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Rename locks                  | `ALTER TABLE ... RENAME` takes an ACCESS EXCLUSIVE lock. It waits behind active queries. New queries queue behind it. [Lock references][E02], [lock modes][E03], [rename example][E04]. Set `SET LOCAL lock_timeout = '2s'` so the swap fails fast instead of stalling traffic.                                                                                                                                                                                             |
| Pooler pauses                 | Transaction-mode `PAUSE` waits for the active transaction. [Pooler evidence][E16]. A pause adds latency without errors only while it stays below client timeouts.                                                                                                                                                                                                                                                                                                           |
| Gradual switching             | Gradual reconnect can serve both targets. `KILL` drops connections immediately. [Pooler evidence][E16].                                                                                                                                                                                                                                                                                                                                                                     |
| Intervening writes            | Snapshot restore discards legitimate writes made after the snapshot. Freeze writes, replay or merge good writes, or use row-level undo. Bad `UPDATE` or `DELETE` amid good writes favors row-level reversal.                                                                                                                                                                                                                                                                |
| Sequence values               | PostgreSQL through 18 does not replicate sequences logically. RDS bumps them on switchover. [PostgreSQL][E25], [RDS][E22]. RDS/Aurora Blue/Green is for upgrades, not undo. Green must catch up. Old blue stays read-only to prevent split brain. [RDS][E22]. A restored copy can reissue used IDs. Apply the pre-swap `setval` rule above. In the `DROP` path, IDs issued between the snapshot and the `DROP` can still be reissued because the saved value predates them. |
| Table copies                  | `LIKE ... INCLUDING ALL` copies defaults, CHECK/not-null constraints, indexes, and identity specifications. Each identity column gets a new sequence. [PostgreSQL 16][E28].                                                                                                                                                                                                                                                                                                 |
| `serial` copies               | A copied `serial` default still uses the original sequence. This blocks `DROP TABLE orders`. `CASCADE` removes the copied default. Use identity columns. Keep [serial support #55][E29] separate.                                                                                                                                                                                                                                                                           |
| Foreign keys, views, triggers | Dependencies bind to OIDs, not names. Foreign keys and views retain dependencies on `orders_bad`. Recreate dependencies in the same transaction, or swap the schema or database. Check triggers too.                                                                                                                                                                                                                                                                        |
| Extensions, grants, RLS       | Verify these on the restored copy. `LIKE` does not copy grants or policies by default.                                                                                                                                                                                                                                                                                                                                                                                      |
| Prepared statements           | DDL invalidates or replans relation-bound cached plans. Test server-side prepared statements with transaction pooling for errors.                                                                                                                                                                                                                                                                                                                                           |
| Connections and lag           | Drain pool connections; close SQLite connections before rename. [Pooler][E16], [hotswap][E08], [rqlite][E10]. RDS guards against replication lag and long writes. Logical replication excludes DDL and large objects. [RDS][E18].                                                                                                                                                                                                                                           |
| Application caches            | Flush stale Redis, ORM identity-map, or CDN state as part of cutover.                                                                                                                                                                                                                                                                                                                                                                                                       |
| SQLite files                  | Account for WAL/SHM sidecars. Atomic rename requires the same filesystem. Do not use symlinks. Naive replacement can corrupt data; open connections hold locks. [File replacement][E11], [hotswap][E08].                                                                                                                                                                                                                                                                    |
| Damage scope                  | Database swaps address `DROP`, `TRUNCATE`, unqualified `DELETE`, and wiped SQLite files. They do not repair fstab, systemd, host, or container damage. Use prevention or filesystem/VM snapshots for that scope.                                                                                                                                                                                                                                                            |
| External effects              | A database swap cannot undo [external effects](design.md#what-cannot-be-snapshotted) or leaked secrets.                                                                                                                                                                                                                                                                                                                                                                     |
| Local results                 | Local results do not remove single-table dependency risks or managed-service downtime. The RDS claim of typically five seconds or lower still includes downtime. [AWS update][E21].                                                                                                                                                                                                                                                                                         |

## Prior art

### Undo and agent tools

| Source or comparison                     | Evidence                                                                                                                                                                                                                                                                                                                                  |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [pgEdge pgVolvra][E30]                   | The 2026-10-22 article describes plain-SQL row undo, history, `as_of`, and `preview_undo`. Its warning for statements that change more than N rows does not block them.                                                                                                                                                                   |
| pgVolvra recording                       | Recording starts after `volvra.enable`. It reverses recorded rows and keeps unrelated changes. It records the database role and an application-level actor set by the connection. `actor` and `db_user` select undo for one application identity or one database role. The article does not describe agent-specific identity integration. |
| [Rubrik lab][E31]                        | Agent Rewind traces tool calls to affected files/data and restores selected items from a chosen snapshot. The lab shows SMB file deletion and "Rewind Action".                                                                                                                                                                            |
| [Rubrik product page][E32]               | The "minutes without downtime" claim came from a search summary. The full product page was not opened. This is an enterprise snapshot-restore comparison.                                                                                                                                                                                 |
| [Claude Code checkpoints `/rewind`][E33] | Checkpoints track files changed by file-editing tools. They do not track files changed only by Bash commands. They cannot undo a database command.                                                                                                                                                                                        |
| [Cursor forum][E34]                      | Forum and third-party evidence says checkpoints revert Agent file edits, not terminal-command changes.                                                                                                                                                                                                                                    |
| [Cursor official docs][E35]              | The research pass did not confirm official wording about checkpoint coverage.                                                                                                                                                                                                                                                             |
| Proposed difference                      | The reviewed examples do not show the full agent-action chain: prevention, pre-action snapshot, swap, signed per-agent log, and recovery-failure measurement. This limited comparison is not proof of novelty or a measured result. The cutover goal remains in [Demo requirements](#demo-requirements).                                  |

[E01]: https://doordash.engineering/2020/10/21/hot-swapping-production-data-tables/
[E02]: https://www.postgresql.org/docs/current/sql-altertable.html
[E03]: https://www.postgresql.org/docs/current/explicit-locking.html
[E04]: https://inletdb.com/migrations/postgres-rename-table/
[E08]: https://github.com/rubymonolith/hotswap
[E10]: https://github.com/rqlite/rqlite/blob/f9d5a860/db/swappable_db.go
[E11]: https://sqlite.work/strategies-for-zero-downtime-sqlite-database-replacement-in-live-web-applications/
[E12]: https://litestream.io/reference/restore/
[E13]: https://litestream.io/how-it-works/
[E16]: https://www.pgbouncer.org/usage.html
[E17]: https://www.pgbouncer.org/faq.html
[E18]: https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/blue-green-deployments-switching.html
[E21]: https://aws.amazon.com/about-aws/whats-new/2026/01/amazon-rds-blue-green-deployments-reduces-downtime/
[E22]: https://aws.amazon.com/blogs/database/new-fully-managed-blue-green-deployment-in-amazon-aurora-postgresql-and-amazon-rds-for-postgresql/
[E25]: https://www.postgresql.org/docs/current/logical-replication-restrictions.html
[E28]: https://www.postgresql.org/docs/16/sql-createtable.html
[E29]: https://github.com/b-mendoza/actalog/issues/55
[E30]: https://www.pgedge.com/blog/undo-for-postgres-without-losing-the-rest-of-your-day
[E31]: https://rubrik.gitbook.io/rubrik-agent-cloud/camp-rubrik-rubrik-agent-cloud/agent-remediate-reversing-mistakes/selective-rollback-and-fast-restoration
[E32]: https://www.rubrik.com/products/agent-rewind
[E33]: https://code.claude.com/docs/en/checkpointing
[E34]: https://forum.cursor.com/t/the-changes-are-not-rolled-back-after-clicking-the-restore-checkpoint-button/176899/5
[E35]: https://cursor.com/docs/agent/overview
[E36]: https://www.postgresql.org/docs/16/functions-info.html
[E37]: https://www.postgresql.org/docs/16/sql-createsequence.html
[E38]: https://github.com/rubymonolith/hotswap/blob/0d0d5cd185c2afa870207a9dfcb12baa3090bd0d/lib/hotswap/database.rb
