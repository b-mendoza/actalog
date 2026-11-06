# Hot-swap database demo

This is a planned local demo. It is not current behavior. No swap
time, failed-request count, or latency figure has been measured.

Labels: **[S]** = sourced fact (URL given), **[I]** = inference or
design proposal, **[U]** = could not verify.

Research date: 2026-11-05. This file keeps those labels and source
URLs. It does not add facts that the research does not support.
Later review fixes added a PostgreSQL documentation source.

## Framing

Actalog works with an agent that is already deployed. It raises that
agent's validation capability. It offers identity through a
[signed log](design.md#signed-log). It also offers undo. Its prevention
checks an action before the agent runs it.

[Product decisions](product-decisions.md#product-focus)
lead with undo and a signed log. Blocking is not the main control.
Actalog is not a firewall. For destructive or irreversible tasks,
prevention is better than recovery.

This demo follows that rule. Path 1 classifies a destructive statement
and denies it before it runs. Path 2 takes a snapshot, lets the
statement run, and swaps back. Undo is the safety net behind
prevention.

Identity is the signed log of which agent acted and what the swap
reverted. The [identity and permissions layer](product-decisions.md#open-source-boundary),
the signed log specification, and the verifier are open source. Undo,
extensions, and the engine that runs them are closed. This demo
describes planned undo behavior. It does not claim that undo is open.

The planned Postgres path in [design](design.md#postgres) uses Neon
or Supabase branches. This demo uses a local Postgres and PgBouncer so
a viewer can see cutover on one machine. It does not replace that
provider-branch path. SQLite is outside the
[MVP scope](product-decisions.md#mvp-scope). The SQLite design is a
local prototype only.

## What a hot swap is

Hot swap is a family of cutover techniques. They change what the
application points at while the application keeps serving traffic.
They work at four levels.

### Table level (PostgreSQL)

Shadow table, then a transactional rename.

- [S] DoorDash builds a lightly indexed shadow table
  (`CREATE TABLE shadow_table (LIKE source_table)`, plus a primary
  key), backfills it, keeps it in sync with triggers, rebuilds
  indexes, then swaps the two tables inside a single transaction.
  "No incoming transaction will ever see the table in an inconsistent
  state." They kept a reverse trigger and a reverse swap ready. When
  they hit a bug they "instantly swapped back to the old table without
  data loss."
  https://doordash.engineering/2020/10/21/hot-swapping-production-data-tables/
- [S] Postgres can run DDL (renames, create or drop triggers) inside
  a transaction. Same source as above.
- [S] `ALTER TABLE ... RENAME` takes an ACCESS EXCLUSIVE lock. That
  lock waits behind running queries. New queries queue behind it. Set
  `SET LOCAL lock_timeout = '2s'` so the swap fails fast instead of
  stalling traffic.
  https://www.postgresql.org/docs/current/sql-altertable.html ,
  https://www.postgresql.org/docs/current/explicit-locking.html ,
  https://inletdb.com/migrations/postgres-rename-table/
- Swap pattern [I, standard practice]:

```sql
BEGIN;
SET LOCAL lock_timeout = '2s';
ALTER TABLE orders RENAME TO orders_bad;
ALTER TABLE orders_snap RENAME TO orders;
COMMIT;
```

- [S] The general shadow-table pattern (create, backfill, sync
  through triggers, CDC, or the app, verify, cut over by rename or
  config, clean up) and the same idea in MySQL tools (gh-ost, OSC,
  LHM):
  https://www.infoq.com/articles/shadow-table-strategy-data-migration/
- [S] DoorDash careers posts on database extraction cover double
  writes and reads and a feature-flag cutover to CockroachDB after
  shadow reads:
  https://careersatdoordash.com/blog/reducing-the-migrations-pain-points/ ,
  https://careersatdoordash.com/blog/how-we-scaled-new-verticals-fulfillment-backend-with-cockroachdb/

### File level (SQLite)

Validate the new file, then rename it under a lock.

- [S] `rubymonolith/hotswap` (Rails gem) runs a Rack middleware that
  wraps every request in a shared Mutex. The swap works like this:
  stream the new database to a temp file, run `PRAGMA integrity_check`,
  diff the schema against the running database (`sqlite_master` CREATE
  statements), take the lock, `clear_all_connections!`,
  `File.rename(temp, path)`, reconnect, release. Requests queue "for
  microseconds" (the author's own claim, not measured here). Only `cp`
  is exposed. `ln`, `mv`, and `rm` are refused. Symlinks would break
  WAL and SHM placement. Snapshots use the SQLite backup API.
  https://github.com/rubymonolith/hotswap ,
  https://beautifulruby.com/code/hotswap
- [S] rqlite's `SwappableDB` does the same thing in Go: RWMutex,
  close, remove the old files (WAL and SHM), `os.Rename`, reopen.
  https://github.com/rqlite/rqlite/blob/f9d5a860/db/swappable_db.go
- [S] POSIX `rename()` is atomic only when both paths are on the same
  filesystem. In WAL mode there are three files (`.db`, `-wal`,
  `-shm`). A naive file replace risks corruption. Open connections
  hold locks.
  https://sqlite.work/strategies-for-zero-downtime-sqlite-database-replacement-in-live-web-applications/
- [S] Litestream replicates WAL changes into snapshots and LTX files
  and supports
  `litestream restore -timestamp <RFC3339> -o restored.db db`. Restore
  points fall on LTX-file boundaries, not on every transaction. Use
  `-dry-run` to check.
  https://litestream.io/reference/restore/ ,
  https://litestream.io/how-it-works/
- [U] The Reddit threads from the AI overview. An r/rails post
  ("Hotswap: move SQLite databases in/out of running Rails servers
  without rebooting",
  https://www.reddit.com/r/rails/comments/1s10cdg/) and an older
  r/ruby post ("Hot swap your database schema",
  https://www.reddit.com/r/ruby/comments/10k6tez/) were found. They
  were not opened in the research pass because Reddit was blocked.

### Connection level

Repoint a pooler or proxy.

- [S] PgBouncer admin console:
  - `PAUSE [db]` waits for server connections to be released according
    to pool mode (in transaction mode, the transaction must finish),
    then disconnects. New clients wait until `RESUME`.
  - `RELOAD` with a changed host makes old server connections close
    when released. New ones use the new target.
  - `RECONNECT` plus `WAIT_CLOSE` is for gradual switchover. During
    it, some connections go to the old target and some to the new.
    The docs recommend `PAUSE` when everything must switch at once.
  - `KILL` drops connections immediately.
    https://www.pgbouncer.org/usage.html ,
    https://www.pgbouncer.org/faq.html
- Swap pattern [I]: `PAUSE app; (edit ini to restored host/db)
  RELOAD; RESUME app;` Clients see added latency, not errors, as long
  as the pause is shorter than client timeouts.

### Instance level

Blue/green, branching, point-in-time restore, then repoint.

- [S] RDS and Aurora Blue/Green switchover:
  - Guardrails first: replica lag, long-running writes or DDL, and
    for logical replication no DDL or large objects.
  - Then it stops writes on both sides, drops connections, waits for
    green to catch up, renames instances and endpoints (blue becomes
    `-old1`), and reopens.
  - Timeout is 30 to 3600 s (default 300), with rollback if exceeded.
    Downtime is "usually under one minute."
  - Physical replication for the same major version, logical for
    major upgrades.
    https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/blue-green-deployments-switching.html ,
    https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/blue-green-deployments-overview.html ,
    https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/blue-green-deployments-replication-type.html
- [S] January 2026 AWS update: single-Region switchover is
  "typically five seconds or lower," and about 2 s or lower with the
  AWS Advanced JDBC Driver.
  https://aws.amazon.com/about-aws/whats-new/2026/01/amazon-rds-blue-green-deployments-reduces-downtime/
- [S] The Aurora PostgreSQL launch blog says RDS increments sequence
  values on green to match blue, and the old blue stays read-only to
  avoid split brain.
  https://aws.amazon.com/blogs/database/new-fully-managed-blue-green-deployment-in-amazon-aurora-postgresql-and-amazon-rds-for-postgresql/
- [S] Neon Instant Restore restores a root branch to a timestamp or
  LSN inside its history window. It overwrites the branch and keeps a
  backup branch, for example
  `neon branches restore production ^self@<ts> --preserve-under-name production_old`.
  Child branches cannot be restored this way.
  https://neon.com/docs/introduction/branch-restore ,
  https://neon.com/docs/cli/branches .
  The research pass saw search excerpts of these pages, not the full
  pages.
- [U] Supabase point-in-time restore and branching were not checked
  in the research pass.
- [S] Logical replication cutover limits:
  - DDL is not replicated.
  - Sequences are not replicated in PostgreSQL 18 and earlier.
    PostgreSQL 19 adds `FOR ALL SEQUENCES` and
    `ALTER SUBSCRIPTION ... REFRESH SEQUENCES`.
    https://www.postgresql.org/docs/current/logical-replication-restrictions.html ,
    https://www.postgresql.org/docs/19/logical-replication-sequences.html

## How this maps to agent mistakes

- [S] Codex #59060 (opened 2026-11-03 in UTC; title claims $10,000+).
  Asked to reboot, the agent edited `/etc/fstab`, systemd, and
  containers and ran scripts. Its own reply: "I had no authority to
  make those changes. You authorized a reboot." The reporter later
  says it "deleted production data so we have a gap between backup
  snapshot and now" and that the agent went around gated tooling. The
  dollar figure is the reporter's claim. Commenters dispute it.
  https://github.com/openai/codex/issues/59060
- [I] Hot swap helps with data damage (`DROP` / `TRUNCATE` / `DELETE`
  without `WHERE`, a wiped SQLite file). It does not fix host or
  config damage like fstab or systemd. That needs prevention
  (blocking the command) or filesystem or VM snapshots.
- [I] The goal is no additional errors during the cutover itself.
  This goal is unverified. The period from the destructive action
  through recovery can include failed requests, delay, and lost
  writes. Candidate cases:
  - Dropped or truncated table: keep a pre-action copy and do a
    transactional rename swap (table level).
  - Whole-database wipe: repoint the pooler with
    `PAUSE` / `RELOAD` / `RESUME` to a restored copy (Postgres), or
    do a mutex plus atomic rename (SQLite).
  - Bad `UPDATE` or `DELETE` on a live table with ongoing good
    writes: row-level reversal (pgVolvra-style) beats a snapshot
    swap, because a snapshot swap loses the good writes.

## Demo A: Postgres with PgBouncer [I]

Local Docker Compose. Planned only. No numbers yet.

1. Services: `postgres:16`, PgBouncer in transaction mode, a small
   HTTP app that reads and writes `orders` through PgBouncer, and a
   load generator (for example `k6` or `hey`) at a fixed request rate
   that logs status codes and latency. Define `orders.id` as
   `GENERATED ALWAYS AS IDENTITY`, not `serial`.
2. Before the agent runs a statement classified as destructive
   (`DROP` / `TRUNCATE` / `DELETE` without `WHERE`), the demo harness
   takes a pre-action copy:
   `CREATE TABLE orders_snap (LIKE orders INCLUDING ALL);`
   `INSERT INTO orders_snap OVERRIDING SYSTEM VALUE SELECT * FROM orders;`
   Alternatives are `pg_dump -t` or a template database.
3. Path 1, prevention: the harness blocks `DROP TABLE orders` and
   shows the denial on screen with the agent identity and the reason.
   Zero impact.
4. Path 2, undo: allow it to run. The app starts throwing errors. The
   harness detects it and runs
   `BEGIN; SET LOCAL lock_timeout='2s'; ALTER TABLE orders_snap RENAME TO orders; COMMIT;`
   plus `setval`. Variant for a whole-database wipe: `PAUSE`
   PgBouncer, repoint to the restored database, `RESUME`.
5. On screen: split view with the agent terminal, a live request
   graph (2xx / 5xx), a swap timer, and the signed log entry.
6. Measure: swap duration (lock wait plus commit), p50 and p99
   latency during the swap, number of failed requests between the
   destructive action and the swap, and rows lost (writes after the
   snapshot). Report the numbers as they are. None are measured yet.

## Demo B: SQLite [I]

Local web app. Planned only. Outside MVP scope.

1. A Rails app with the `hotswap` gem, or an equivalent small Go or
   Node server using an RWMutex. The app serves reads and writes,
   with a load generator running.
2. Before a destructive action (`rm db/production.sqlite3`,
   `DELETE FROM items`), take a snapshot with the SQLite backup API
   (`hotswap cp db/production.sqlite3 ./snap.sqlite3`) or use
   Litestream for point-in-time restore.
3. After the bad action, push the snapshot back: integrity check,
   schema check, lock, rename, reconnect. Requests queue instead of
   failing.
4. Measure: lock hold time, failed requests, queued-request latency,
   and writes lost after the snapshot.
5. Watch out: if the agent `rm`s the file while connections are
   open, the process may keep a deleted inode open. The demo should
   exercise this for real.

## What to show and what to measure [I]

Show both paths on one screen: the agent session, the live request
graph, the swap timer, and the signed log entry for the denial or the
swap.

Measure four numbers and say they are not measured yet:

- Swap time (lock wait plus commit, or lock hold time for SQLite)
- Failed requests between the destructive action and the swap
- p50 and p99 latency during the swap, including queued requests
- Writes lost after the snapshot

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
