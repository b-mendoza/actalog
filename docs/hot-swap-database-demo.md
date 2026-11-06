# Hot-swap database demo

This is a planned local demo, not current behavior. No swap time,
failed-request count, or latency figure has been measured.

Labels: **[S]** = sourced fact with a URL, **[I]** = inference or proposal,
**[U]** = could not verify. Research date: 2026-11-05.
Later review fixes added a PostgreSQL documentation source.

See [product focus](product-decisions.md#product-focus), the
[signed log](design.md#signed-log), the
[open-source boundary](product-decisions.md#open-source-boundary), and
[alternatives](product-decisions.md#alternatives) for product rules.
The local Postgres and PgBouncer demo does not replace the planned
[Neon or Supabase branch path](design.md#postgres). SQLite is outside the
[MVP scope](product-decisions.md#mvp-scope). It is a local prototype only.

## Demo requirements

[I] Classify destructive actions before execution. Show two paths:
prevent an action by denying it, or allow it after a snapshot and restore
that snapshot. Undo remains the safety net behind prevention.

[I] The goal is no additional errors during cutover itself. This goal is
unverified. The period from damage through recovery can still include
failed requests, delay, and lost writes.

### Postgres with PgBouncer

[I] Use local Docker Compose with `postgres:16`, transaction-mode
PgBouncer, and a small HTTP app that reads and writes `orders` through
PgBouncer. Run a fixed-rate load generator such as `k6` or `hey`.
Record status codes and latency. Define `orders.id` as
`GENERATED ALWAYS AS IDENTITY`, not `serial`.

[I] Before the agent runs a destructive statement, take a pre-action copy.
Cover `DROP`, `TRUNCATE`, and `DELETE` without `WHERE`:

```sql
CREATE TABLE orders_snap (LIKE orders INCLUDING ALL);
INSERT INTO orders_snap OVERRIDING SYSTEM VALUE SELECT * FROM orders;
```

[I] Alternatives are `pg_dump -t` or a template database.

[I] On the prevention path, deny `DROP TABLE orders`. Show the agent
identity and denial reason. Zero impact is a target, not a measured result.

[I] On the undo path, allow the destructive action. Observe app errors.
Have the demo harness detect the damage and restore the snapshot.
For recovery after `DROP`, do not rename the missing table:

```sql
BEGIN;
SET LOCAL lock_timeout = '2s';
ALTER TABLE orders_snap RENAME TO orders;
COMMIT;
```

[I] If the damaged table still exists, use this separate swap pattern:

```sql
BEGIN;
SET LOCAL lock_timeout = '2s';
ALTER TABLE orders RENAME TO orders_bad;
ALTER TABLE orders_snap RENAME TO orders;
COMMIT;
```

[I] Repair the sequence with `setval` to `max(current, restored)` before
the swap. See the sequence and dependency constraints in [Limits](#limits).

[I] For a whole-database wipe, use `PAUSE app;`, edit the PgBouncer
configuration to point to the restored host and database, then run
`RELOAD; RESUME app;`. Apply the timeout conditions in [Limits](#limits).

### SQLite prototype

[I] Use a local Rails app with `hotswap`, or a small Go or Node server
with an RWMutex. Serve reads and writes while a load generator runs.

[I] Before `rm db/production.sqlite3` or `DELETE FROM items`, take a
snapshot with the SQLite backup API, for example
`hotswap cp db/production.sqlite3 ./snap.sqlite3`. Alternatively, use
Litestream point-in-time restore.

[I] After damage, push the snapshot back. Check integrity and schema,
take the lock, close connections, rename, reconnect, then release the
lock. Test that requests queue instead of failing. The building-block
protocols and their evidence are in [Prior art](#prior-art).

[I] Exercise file removal with open connections. The process can keep a
deleted inode open. Do not replace this case with a closed-file test.

### Display and measurements

[I] Show both paths in one split view. Include the agent terminal or
session, a live 2xx/5xx request graph, a swap timer, and the signed denial
or reversal log entry. Identify the agent and the action that was denied
or reverted.

[I] Publish these actual values without improvement claims:

- Swap duration: Postgres lock wait plus commit, or SQLite lock hold time.
- Failed requests from the destructive action through recovery and swap.
- p50 and p99 latency during the swap, including queued requests.
- Lost rows or writes made after the snapshot.

No values have been measured yet. Count recovery failures separately from
the cutover-only goal in [Demo requirements](#demo-requirements).

## Limits

| Constraint | Required qualification or action |
| --- | --- |
| Rename locks | [S] `ALTER TABLE ... RENAME` takes an ACCESS EXCLUSIVE lock. It waits behind active queries; new queries queue. [Lock references][E02], [lock modes][E03], [rename example][E04]. Set `SET LOCAL lock_timeout = '2s'` so the swap fails fast instead of stalling traffic. |
| Pooler pauses | [S] Transaction-mode `PAUSE` waits for the active transaction. [Pooler evidence][E16]. [I] A pause adds latency without errors only while it stays below client timeouts. |
| Gradual switching | [S] Gradual reconnect can serve both targets. `KILL` drops connections immediately. [Pooler evidence][E16]. |
| Intervening writes | [I] Snapshot restore discards legitimate writes made after the snapshot. Freeze writes, replay or merge good writes, or use row-level undo. Bad `UPDATE` or `DELETE` amid good writes favors row-level reversal. |
| Sequence values | [S] PostgreSQL through 18 does not replicate sequences logically; RDS bumps them on switchover. [PostgreSQL][E25], [RDS][E22]. [I] A restored copy can reissue used IDs. Apply the pre-swap `setval` rule above. |
| Table copies | [S] `LIKE ... INCLUDING ALL` copies defaults, CHECK/not-null constraints, indexes, and identity specifications. Each identity column gets a new sequence. [PostgreSQL 16][E28]. |
| `serial` copies | [I] A copied `serial` default still uses the original sequence. This blocks `DROP TABLE orders`; `CASCADE` removes the copied default. Use identity columns. Keep [serial support #55][E29] separate. |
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

One line each.

- [S] **pgEdge pgVolvra** (22 October 2026): plain-SQL row-level
  undo, history, `as_of`, `preview_undo`, and a warning when one
  statement changes more than N rows (warns, does not block). It
  reverses only recorded rows and keeps unrelated changes. Recording
  starts only after `volvra.enable`.
  https://www.pgedge.com/blog/undo-for-postgres-without-losing-the-rest-of-your-day
  Difference: it is row-level reversal inside Postgres and not tied
  to agent identity. [I] The planned swap demo would restore whole
  tables or databases. Its unverified goal is no additional errors
  during the cutover itself. It would add pre-action blocking and a
  signed per-agent log entry.
- [S] **Neon Instant Restore and branching**: point-in-time restore
  of a branch, overwrites it, keeps a backup branch.
  https://neon.com/docs/introduction/branch-restore
  Difference: platform-specific, not agent-aware, and the app sees a
  restore rather than a seamless swap ([I], not measured).
- [S] **RDS and Aurora Blue/Green**: managed switchover, typically
  ≤5 s. Links above. Difference: built for upgrades, not undo, and
  green must be in sync.
- [S] **Rubrik Agent Cloud "Agent Rewind"**: traces agent tool
  calls to the affected files or data and restores the exact items
  from a chosen snapshot. Its lab shows an agent deleting a file on
  an SMB share and "Rewind Action".
  https://rubrik.gitbook.io/rubrik-agent-cloud/camp-rubrik-rubrik-agent-cloud/agent-remediate-reversing-mistakes/selective-rollback-and-fast-restoration ,
  https://www.rubrik.com/products/agent-rewind
  Difference: enterprise and snapshot-restore based. Its "minutes
  without downtime" claim comes from the search summary and is [U].
- [S] **Claude Code checkpoints /rewind**: tracks files that its
  file editing tools change. A file that only Bash commands changed
  is not tracked.
  https://code.claude.com/docs/en/checkpointing
  Difference: it cannot undo a database command.
- [S] **Cursor checkpoints**: revert Agent file edits, not
  terminal-command changes (forum and third-party sources; the
  research pass did not confirm this on an official docs page, so [U]
  on the official wording).
  https://forum.cursor.com/t/the-changes-are-not-rolled-back-after-clicking-the-restore-checkpoint-button/176899/5 ,
  https://cursor.com/docs/agent/overview
- [S] **rubymonolith/hotswap, rqlite SwappableDB**: building blocks
  for SQLite swaps, not agent safety. Links above.
- [S] **Litestream**: SQLite point-in-time restore.
  https://litestream.io/reference/restore/
- [I] The planned demo would prevent destructive actions. It would
  take pre-action snapshots. It would swap back to a snapshot. The
  goal is no additional errors during the cutover itself. This goal
  is unverified. It would sign the log entry. It would measure failed
  requests during recovery. None of the above shows that whole chain
  for agent actions. This is the planned difference. It is not a
  measured result.

[Product decisions](product-decisions.md#alternatives) already names
Rubrik, Keycard, and the agent-rewind tools. Do not write that nobody
does undo.

## Sources not opened / unverified

These items stay [U] as in the research pass:

- Reddit threads (blocked).
- Full text of the Neon docs and the Rubrik product page (search
  excerpts only).
- An official Cursor docs statement on what checkpoints cover.
- Supabase point-in-time restore and branching (not researched).
- The hotswap "microseconds" claim (author's statement).

[E02]: https://www.postgresql.org/docs/current/sql-altertable.html
[E03]: https://www.postgresql.org/docs/current/explicit-locking.html
[E04]: https://inletdb.com/migrations/postgres-rename-table/
[E08]: https://github.com/rubymonolith/hotswap
[E10]: https://github.com/rqlite/rqlite/blob/f9d5a860/db/swappable_db.go
[E11]: https://sqlite.work/strategies-for-zero-downtime-sqlite-database-replacement-in-live-web-applications/
[E16]: https://www.pgbouncer.org/usage.html
[E18]: https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/blue-green-deployments-switching.html
[E21]: https://aws.amazon.com/about-aws/whats-new/2026/01/amazon-rds-blue-green-deployments-reduces-downtime/
[E22]: https://aws.amazon.com/blogs/database/new-fully-managed-blue-green-deployment-in-amazon-aurora-postgresql-and-amazon-rds-for-postgresql/
[E25]: https://www.postgresql.org/docs/current/logical-replication-restrictions.html
[E28]: https://www.postgresql.org/docs/16/sql-createtable.html
[E29]: https://github.com/b-mendoza/actalog/issues/55
