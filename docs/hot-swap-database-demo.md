# Hot-swap database demo

This is a planned local demo, not current behavior. No swap time,
failed-request count, or latency figure has been measured.

SQLite is a local prototype outside the [MVP scope](product-decisions.md#mvp-scope).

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

No values have been measured yet. Count recovery failures separately from
the cutover-only goal in [Demo requirements](#demo-requirements).

## Limits

| Constraint | Required qualification or action |
| --- | --- |
| Rename locks | [S] `ALTER TABLE ... RENAME` takes an ACCESS EXCLUSIVE lock. It waits behind active queries. New queries queue behind it. [Lock references][E02], [lock modes][E03], [rename example][E04]. Set `SET LOCAL lock_timeout = '2s'` so the swap fails fast instead of stalling traffic. |
| Pooler pauses | [S] Transaction-mode `PAUSE` waits for the active transaction. [Pooler evidence][E16]. [I] A pause adds latency without errors only while it stays below client timeouts. |
| Gradual switching | [S] Gradual reconnect can serve both targets. `KILL` drops connections immediately. [Pooler evidence][E16]. |
| Intervening writes | [I] Snapshot restore discards legitimate writes made after the snapshot. Freeze writes, replay or merge good writes, or use row-level undo. Bad `UPDATE` or `DELETE` amid good writes favors row-level reversal. |
| Sequence values | [S] PostgreSQL through 18 does not replicate sequences logically. RDS bumps them on switchover. [PostgreSQL][E25], [RDS][E22]. [I] A restored copy can reissue used IDs. Apply the pre-swap `setval` rule above. In the `DROP` path, IDs issued between the snapshot and the `DROP` can still be reissued because the saved value predates them. |
| Table copies | [S] `LIKE ... INCLUDING ALL` copies defaults, CHECK/not-null constraints, indexes, and identity specifications. Each identity column gets a new sequence. [PostgreSQL 16][E28]. |
| `serial` copies | [I] A copied `serial` default still uses the original sequence. This blocks `DROP TABLE orders`. `CASCADE` removes the copied default. Use identity columns. Keep [serial support #55][E29] separate. |
| Foreign keys, views, triggers | [I] Dependencies bind to OIDs, not names. Foreign keys and views retain dependencies on `orders_bad`. Recreate dependencies in the same transaction, or swap the schema or database. Check triggers too. |
| Extensions, grants, RLS | [I] Verify these on the restored copy. `LIKE` does not copy grants or policies by default. |
| Prepared statements | [I] DDL invalidates or replans relation-bound cached plans. Test server-side prepared statements with transaction pooling for errors. |
| Connections and lag | [S] Drain pool connections; close SQLite connections before rename. [Pooler][E16], [hotswap][E08], [rqlite][E10]. [S] RDS guards against replication lag and long writes. [RDS][E18]. |
| Application caches | [I] Flush stale Redis, ORM identity-map, or CDN state as part of cutover. |
| SQLite files | [S] Account for WAL/SHM sidecars. Atomic rename requires the same filesystem. Do not use symlinks. Naive replacement can corrupt data; open connections hold locks. [File replacement][E11], [hotswap][E08]. |
| Damage scope | [I] Database swaps address `DROP`, `TRUNCATE`, unqualified `DELETE`, and wiped SQLite files. They do not repair fstab, systemd, host, or container damage. Use prevention or filesystem/VM snapshots for that scope. |
| External effects | [I] A database swap cannot undo sent email, payments, webhooks, third-party API effects, or leaked secrets. |
| Local results | [I] Local results do not remove single-table dependency risks or managed-service downtime. [S] The RDS claim of typically five seconds or lower still includes downtime. [AWS update][E21]. |

## Prior art

These rows retain the research evidence, not measured results from this demo.

### Table migration and incident evidence

| Source or mechanism | Evidence |
| --- | --- |
| [DoorDash table swap][E01] | [S] DoorDash creates a lightly indexed shadow with `CREATE TABLE shadow_table (LIKE source_table)` and a primary key. It backfills, syncs with triggers, rebuilds indexes, and swaps in one transaction. |
| DoorDash consistency | [S] The same source says no incoming transaction sees inconsistent table state. It reports an immediate reverse swap without data loss after a bug, with a reverse trigger ready. These are source claims, not universal guarantees. |
| Transactional DDL | [S] The DoorDash source uses table renames and trigger creation or removal inside transactions. |
| [General shadow migration][E05] | [S] Create, backfill, sync by triggers, CDC, or app, verify, cut over by rename or configuration, then clean up. MySQL gh-ost, OSC, and LHM use parallel ideas. |
| [DoorDash extraction][E06] | [S] The database-extraction account covers double writes and reads. |
| [DoorDash CockroachDB][E07] | [S] The account covers shadow reads and a feature-flag cutover to CockroachDB. |
| [Codex #59060][E27] | [S] The issue opened on 2026-11-03 UTC. Its title claims $10,000+ in loss. That amount is the reporter's claim; commenters dispute it. |
| Codex authority | [S] The issue reports that, when asked to reboot, the agent edited `/etc/fstab`, systemd, and containers and ran scripts. The agent reply acknowledged that it had no authority for those changes. |
| Codex data loss | [S] The reporter alleges deleted production data, a gap since the backup snapshot, and bypass of gated tooling. These are attributed reports, not verified incident findings. |

### SQLite building blocks

| Source or mechanism | Evidence |
| --- | --- |
| [hotswap repository][E08] and [article][E09] | [S] Rails Rack middleware wraps each request in a shared Mutex. It streams a temporary database, runs `PRAGMA integrity_check`, and compares `sqlite_master` CREATE statements. |
| hotswap replacement | [S] The [code][E38] takes the lock, calls `clear_all_connections!`, renames the temporary file, releases the lock, then reconnects. The [article's][E09] numbered steps put reconnection before lock release, but its code sample matches the code. [I] Reconnection before lock release is the demo's requirement, not hotswap's order. |
| hotswap interface | [S] Only `cp` is exposed. It refuses `ln`, `mv`, and `rm`. Symlinks break WAL/SHM placement. Snapshots use the SQLite backup API. |
| hotswap timing | [S] The author claims requests queue for microseconds. [U] This timing was not measured here. |
| [rqlite SwappableDB][E10] | [S] The Go code uses RWMutex, closes the database, removes old database/WAL/SHM files, renames, and reopens. |
| [Litestream restore][E12] and [storage][E13] | [S] Litestream replicates WAL changes into snapshots and LTX files for SQLite point-in-time restore. Restore points are LTX-file boundaries, not every transaction. |
| Litestream command | [S] Use `litestream restore -timestamp <RFC3339> -o restored.db db`. `-dry-run` checks the restore. |
| [r/rails thread][E14] | [U] "Hotswap: move SQLite databases in/out of running Rails servers without rebooting" was found through the AI overview. Reddit was blocked; the research pass did not open it. |
| [r/ruby thread][E15] | [U] The older "Hot swap your database schema" thread was also found but not opened because Reddit was blocked. |
| Scope | [S] hotswap and rqlite are SQLite swap building blocks, not agent-safety systems. Litestream supplies SQLite point-in-time restore. |

### Poolers and managed databases

| Source or mechanism | Evidence |
| --- | --- |
| [PgBouncer usage][E16] and [FAQ][E17] | [S] `PAUSE [db]` waits for server connections to be released according to pool mode, then disconnects. New clients wait until `RESUME`. |
| PgBouncer reload | [S] `RELOAD` after a host change closes old server connections when released. New connections use the new target. |
| PgBouncer reconnect | [S] `RECONNECT` with `WAIT_CLOSE` gives a gradual switch. The docs prefer `PAUSE` when all connections must switch at once. |
| [RDS switching][E18] | [S] RDS/Aurora check lag, long writes, and DDL. Logical replication excludes DDL and large objects. |
| RDS cutover | [S] It stops writes on both sides, disconnects, waits for green to catch up, renames instances/endpoints with `-old1` for blue, then reopens. |
| [RDS overview][E19] | [S] Timeout spans 30 to 3600 seconds, default 300, with rollback if exceeded. The older downtime claim is usually under one minute. |
| [RDS replication][E20] | [S] Same-major versions use physical replication; major upgrades use logical replication. |
| [January 2026 AWS update][E21] | [S] Single-Region downtime is typically five seconds or lower, or about two seconds or lower with AWS Advanced JDBC Driver. |
| [Aurora PostgreSQL launch][E22] | [S] RDS increments green sequence values to match blue. Old blue stays read-only to prevent split brain. RDS/Aurora Blue/Green is for upgrades, not undo; green must catch up. |
| [Neon restore][E23] and [CLI][E24] | [S] Search excerpts describe root-branch restore to a timestamp or LSN within its history. It overwrites the branch and preserves a backup branch. Child branches are excluded. Full pages were not opened. |
| Neon command | [S] The excerpts give `neon branches restore production ^self@<ts> --preserve-under-name production_old`. This is excerpt-only evidence. |
| Neon comparison | [I] Neon is platform-specific, not agent-aware. An app-visible restore rather than a seamless swap is an inference, not a tested result. |
| Supabase | [U] Point-in-time restore and branching were not researched. |
| [PostgreSQL restrictions][E25] | [S] Logical replication does not copy DDL. PostgreSQL 18 and earlier do not replicate sequences. |
| [PostgreSQL 19 sequences][E26] | [S] PostgreSQL 19 adds `FOR ALL SEQUENCES` and `ALTER SUBSCRIPTION ... REFRESH SEQUENCES`. |

### Undo and agent tools

| Source or comparison | Evidence |
| --- | --- |
| [pgEdge pgVolvra][E30] | [S] The 2026-10-22 article describes plain-SQL row undo, history, `as_of`, and `preview_undo`. Its warning for statements that change more than N rows does not block them. |
| pgVolvra recording | [S] Recording starts after `volvra.enable`. It reverses recorded rows and keeps unrelated changes. It records the database role and an application-level actor set by the connection. `actor` and `db_user` select undo for one application identity or one database role. [I] The article does not describe agent-specific identity integration. |
| [Rubrik lab][E31] | [S] Agent Rewind traces tool calls to affected files/data and restores selected items from a chosen snapshot. The lab shows SMB file deletion and "Rewind Action". |
| [Rubrik product page][E32] | [U] The "minutes without downtime" claim came from a search summary. The full product page was not opened. [I] This is an enterprise snapshot-restore comparison. |
| [Claude Code checkpoints `/rewind`][E33] | [S] Checkpoints track files changed by file-editing tools. They do not track files changed only by Bash commands. They cannot undo a database command. |
| [Cursor forum][E34] | [S] Forum and third-party evidence says checkpoints revert Agent file edits, not terminal-command changes. |
| [Cursor official docs][E35] | [U] The research pass did not confirm official wording about checkpoint coverage. |
| Proposed difference | [I] The reviewed examples do not show the full agent-action chain: prevention, pre-action snapshot, swap, signed per-agent log, and recovery-failure measurement. This limited comparison is not proof of novelty or a measured result. The cutover goal remains in [Demo requirements](#demo-requirements). |

[E01]: https://doordash.engineering/2020/10/21/hot-swapping-production-data-tables/
[E02]: https://www.postgresql.org/docs/current/sql-altertable.html
[E03]: https://www.postgresql.org/docs/current/explicit-locking.html
[E04]: https://inletdb.com/migrations/postgres-rename-table/
[E05]: https://www.infoq.com/articles/shadow-table-strategy-data-migration/
[E06]: https://careersatdoordash.com/blog/reducing-the-migrations-pain-points/
[E07]: https://careersatdoordash.com/blog/how-we-scaled-new-verticals-fulfillment-backend-with-cockroachdb/
[E08]: https://github.com/rubymonolith/hotswap
[E09]: https://beautifulruby.com/code/hotswap
[E10]: https://github.com/rqlite/rqlite/blob/f9d5a860/db/swappable_db.go
[E11]: https://sqlite.work/strategies-for-zero-downtime-sqlite-database-replacement-in-live-web-applications/
[E12]: https://litestream.io/reference/restore/
[E13]: https://litestream.io/how-it-works/
[E14]: https://www.reddit.com/r/rails/comments/1s10cdg/
[E15]: https://www.reddit.com/r/ruby/comments/10k6tez/
[E16]: https://www.pgbouncer.org/usage.html
[E17]: https://www.pgbouncer.org/faq.html
[E18]: https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/blue-green-deployments-switching.html
[E19]: https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/blue-green-deployments-overview.html
[E20]: https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/blue-green-deployments-replication-type.html
[E21]: https://aws.amazon.com/about-aws/whats-new/2026/01/amazon-rds-blue-green-deployments-reduces-downtime/
[E22]: https://aws.amazon.com/blogs/database/new-fully-managed-blue-green-deployment-in-amazon-aurora-postgresql-and-amazon-rds-for-postgresql/
[E23]: https://neon.com/docs/introduction/branch-restore
[E24]: https://neon.com/docs/cli/branches
[E25]: https://www.postgresql.org/docs/current/logical-replication-restrictions.html
[E26]: https://www.postgresql.org/docs/19/logical-replication-sequences.html
[E27]: https://github.com/openai/codex/issues/59060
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
