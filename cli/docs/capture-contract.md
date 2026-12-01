# Capture contract

This file defines the provisional wire and record contract of the local capture relay. The version is `capture-draft-1`. It is not a released v1. The package `internal/capture` implements the contract. The code is the source of truth. Change this file, the `Version` constant, and the files in `internal/capture/testdata` in the same change.

Steps B and C define the contract and the owner-only bbolt record store. The D/E runtime adds private Unix transport, lazy launch, bounded admission, pending replay, and internal lifecycle operations. It sends nothing off the machine. It constructs no health service or telemetry exporter. Public lifecycle commands remain out of scope.

## Approved resource profile

The user approved this profile on 2026-11-09. All waits of one call share one absolute deadline. A normal action never waits for relay readiness.

| #   | Limit                              | Approved value               | Enforced in this step                                                                                                                           |
| --- | ---------------------------------- | ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Caller wait                        | 500 ms                       | `CallerWait`, `NewCallBudget`                                                                                                                   |
| 2   | Control readiness and startup wait | 350 ms, one shared allowance | `ControlReadinessWait`, `CallBudget.ReadinessDeadline`                                                                                          |
| 3   | Feedback read wait                 | 50 ms                        | `FeedbackWait`, `CallBudget.FeedbackDeadline`                                                                                                   |
| 4   | Recovery                           | 250 ms                       | `recoverOwnedStore` refuses readiness after a late open or recovery. Unfinished I/O retains the owner.                                          |
| 5   | Shutdown                           | 100 ms                       | `ShutdownWait` bounds the final reply wait. Unfinished persistence and cleanup retain the owner.                                                |
| 6   | Idle stop                          | 60 s                         | `IdleWait`; stop requires no admitted work or live connection.                                                                                  |
| 7   | Frame body                         | 64 KiB (65536 bytes)         | `MaxBodyBytes`                                                                                                                                  |
| 8   | Frame prefix                       | 4 bytes                      | `FramePrefixBytes`                                                                                                                              |
| 9   | Relay working memory               | 256 MiB                      | The internal executable sets Go's soft memory limit. Bounded objects and measured RSS supplement it; this is not a hard OS RSS limit.           |
| 10  | Spool encoded payload              | 16 MiB                       | `MaxPendingBytes`; owner-only pending records, not startup lifecycle                                                                            |
| 11  | Spool disk                         | 80 MiB                       | `MaxStoreDiskBytes`; includes the record DB and one rewrite file                                                                                |
| 12  | Spool item count                   | 4096                         | `MaxPendingItems`                                                                                                                               |
| 13  | Spool item size                    | 64 KiB, the value of row 7   | Request-body limit on each pending item                                                                                                         |
| 14  | Recovery database                  | 128 MiB                      | `MaxRecoveryBytes`; checked before bbolt maps the file                                                                                          |
| 15  | Recovery history                   | 8192 records                 | `MaxStoreRecords`; includes retained retry records                                                                                              |
| 16  | Connections                        | 16                           | `MaxConnections`; a further accepted connection is closed without a handler.                                                                    |
| 17  | Queue                              | 64 items and 4 MiB           | `MaxQueuedWork` and `MaxQueuedBytes`; reservations include active work.                                                                         |
| 18  | Persistence workers                | 1                            | The owner loop alone performs record, pending, replay, and off persistence.                                                                     |
| 19  | Launch slots                       | 1                            | The existing-file owner lock covers spawn, storage, shutdown, and reap.                                                                         |
| 20  | File descriptors                   | 32                           | Structural budget: bounded connections, one control-read reservation, bounded rewrite files, and close-only cleanup. No `RLIMIT_NOFILE` change. |

`CallBudget` turns rows 1 to 3 into absolute deadlines. A readiness wait ends at the earlier of 350 ms after it starts and the call deadline. A feedback read ends at the earlier of 50 ms after it starts and the call deadline. Only `task-start` and `session-bootstrap` without a native session ID may wait for readiness. `ReadinessDeadline` takes the event, not just its type. Even an invalid bootstrap with a native ID gets no wait. For every other event, the method returns the time it received. This means no wait. `task-issue` has no readiness wait.

A stalled control-file read or lock-file open in a hook can exceed the budget. The user accepted this limit. `CallBudget` does not bound those two operations.

## Frame

Each message is one frame: a 4-byte big-endian body length, then the JSON body.

- The body is not empty and has at most 65536 bytes. The codec checks the declared length before it allocates the body.
- `DecodeRequest` and `DecodeResponse` need exactly one complete frame. `ReadRequest` and `ReadResponse` read one frame and leave later bytes in the reader.
- The body is one JSON object. Any byte after that object is an error.
- Encoding uses `encoding/json`. Encoding fails with `ErrFrame` when the body exceeds the limit.

## Methods

The relay has two methods.

| Method         | Request member | Response member |
| -------------- | -------------- | --------------- |
| `submit-event` | `event`        | `submit`        |
| `get-feedback` | `feedback`     | `feedback`      |

Session bootstrap, task issue and start, binding, task close, key retire, capture on and off, and all other control are event variants of `submit-event`. The contract has no third method. The matching member is non-null. The other member is `null`.

## Absence and strictness

Every field is mandatory. A missing field is an error. `null` states an explicit absence, and only a pointer field can be `null`. The decoder rejects:

- a repeated key, an unknown key, a key with different letter case, and a missing key;
- `null` in a field that is not nullable, including `redactions`;
- a wrong JSON type and an invalid time;
- a second JSON value or any other byte after the object.

The decoder reports an unsupported `version` or `method` before it reports any schema error. The encoder applies the same rules as the decoder. A value that the encoder rejects cannot reach the wire.

## Request

`version` is `capture-draft-1`. `event` is an event. `feedback` is a feedback query.

### Event

| Field                                 | Type                        | Absence                                                                                   |
| ------------------------------------- | --------------------------- | ----------------------------------------------------------------------------------------- |
| `id`                                  | UUID text, lowercase        | Never. The client picks a random ID before the first attempt and keeps it on every retry. |
| `type`                                | event type                  | Never.                                                                                    |
| `call_id`                             | identifier                  | `null` for a control event.                                                               |
| `parent_event_id`                     | UUID text                   | `null` when no parent event exists.                                                       |
| `parent_call_id`                      | identifier                  | `null` when no parent call exists. A parent call needs `call_id`.                         |
| `surface`                             | identifier                  | Never.                                                                                    |
| `tool`                                | identifier                  | `null` when no tool applies.                                                              |
| `timestamp`                           | UTC time, RFC 3339 with `Z` | Never.                                                                                    |
| `session`                             | session reference           | Never.                                                                                    |
| `task_id`                             | identifier                  | `null` before the relay issues a task.                                                    |
| `binding_id`                          | identifier                  | `null` before the relay issues a binding.                                                 |
| `data`                                | data                        | Never.                                                                                    |
| `feedback_id`                         | identifier                  | `null` when no feedback item applies.                                                     |
| `bootstrap`, `task`, `link`, `action` | variant payload             | Exactly the payload of the event type is non-null.                                        |

The session reference has `key`, `native_id`, `agent_id`, `native_run_id`, `native_chat_id`, and `record_id`. Only `agent_id` is never `null`. `key` is the correlation key. It is not authentication. When `native_id` is set, `key` equals it. Native run and chat IDs stay separate from the Actalog task ID.

The relay issues task IDs, binding IDs, bootstrap keys, and session-record IDs. A request cannot propose them for the event that creates them.

### Event types

Each event type is one fixed variant. "Required" means non-null. "Absent" means `null`. "Optional" means either.

| `type`              | `session.key` | `task_id`                 | `binding_id` | `call_id` | Payload     |
| ------------------- | ------------- | ------------------------- | ------------ | --------- | ----------- |
| `session-bootstrap` | absent        | absent                    | absent       | absent    | `bootstrap` |
| `task-issue`        | required      | absent                    | absent       | absent    | `task`      |
| `task-start`        | required      | optional (issued earlier) | absent       | absent    | `task`      |
| `bind`              | required      | required                  | absent       | absent    | none        |
| `task-close`        | required      | required                  | required     | absent    | none        |
| `session-clear`     | required      | absent                    | absent       | absent    | `link`      |
| `session-resume`    | required      | absent                    | absent       | absent    | `link`      |
| `session-fork`      | required      | absent                    | absent       | absent    | `link`      |
| `session-end`       | required      | absent                    | absent       | absent    | none        |
| `key-retire`        | required      | absent                    | absent       | absent    | none        |
| `capture-on`        | optional      | absent                    | absent       | absent    | none        |
| `capture-off`       | optional      | absent                    | absent       | absent    | none        |
| `action`            | required      | required                  | required     | required  | `action`    |
| `metadata`          | required      | optional                  | optional     | optional  | none        |
| `failure`           | required      | optional                  | optional     | optional  | none        |

- `session-bootstrap` runs only when no native session ID exists. `bootstrap.cooperative_name` is identity metadata. The relay cannot prove that the caller owns the name.
- `task-start` with `task_id` carries a task that `task-issue` issued earlier. `task-start` without it asks the relay to create the task.
- `metadata` and `failure` carry `task_id` and `binding_id` together or not at all. A CLI action without binding evidence uses `metadata` with both `null`. It is not a correlated action.
- `session-clear`, `session-resume`, and `session-fork` carry `link.parent_record_id`. They never carry a task.
- Parent links need `call_id`, so only `action`, `metadata`, and `failure` can carry them.
- `task.trigger` is `chat`, `routine`, `webhook`, `x-tag`, or `email`. `task.instructions` is prompt content.
- `action.phase` is `begin` or `complete`.

The codec checks the shape of each event. It does not check state. The relay checks later whether a task is open, whether a binding is live, whether a key is retired, and whether a completion matches an accepted call.

### Data

`data` has `class`, `consents`, `content`, and `redactions`.

- `class` is `metadata` or `content`. It is `content` exactly when the event carries at least one content value. Content values are `content.prompt`, `content.command`, `content.file`, and `task.instructions`.
- `consents` has the independent flags `prompt`, `command`, and `file`. A content value needs its own consent. A consent never enables another field. `task.instructions` needs the `prompt` consent.
- A redaction names a `field` (`prompt`, `command`, or `file`) and an `action` (`removed` or `masked`). Each field appears at most once. A `removed` field has no content in the event.
- `redactions` is an array, never `null`.

### Feedback query

`feedback` has `session_key`, `agent_id`, `task_id`, and `binding_id`. All four are required. The query names a complete binding. It is not a latest-task lookup.

### Identifier syntax

An identifier has 1 to 128 ASCII characters. The first character is a letter or digit. Later characters are letters, digits, `.`, `_`, `:`, or `-`. This rule keeps free text out of metadata fields. It does not prove that an identifier holds no secret.

## Response

`version` and `method` repeat the request. `submit` and `feedback` follow the same member rule as the request.

### Submit result

`submit` has `event_id`, `outcome`, `durable`, and `gap`.

| `outcome`          | `durable` | `gap`    | Meaning and next step                                                                                                                                   |
| ------------------ | --------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pending`          | `null`    | `null`   | The relay admitted the event. It has not confirmed durability. No usable control result exists.                                                         |
| `unknown`          | `null`    | `null`   | The reply was lost or the caller deadline passed after possible admission. Retry the same event ID. This does not prove that storage stopped or failed. |
| `durably-spooled`  | `null`    | `null`   | The owner finished its spool boundary. Record ingest is still pending. A spooled control event is not a completed control result.                       |
| `durably-recorded` | required  | `null`   | The record and all retry, binding, and issuance effects completed their durable boundary.                                                               |
| `existing-result`  | required  | `null`   | The same immutable identity already has a durable result. The relay returns its original issued IDs and the currently permitted record view.            |
| `rejected-gap`     | `null`    | required | The relay rejected the event. The gap gives a stable reason and a remedy. The underlying action continues.                                              |

A rejection that the relay verified before admission means that no work was accepted. A timeout after possible admission does not. The result `durable` holds a claim by the relay owner after its durable boundary. The codec does not produce a receipt.

`durable.record.event.id` equals `event_id`. `durable.record` has `event`, `recorded_at` (UTC), and `late`. `late` is true only for an `action` with phase `complete`.

`durable.issued` is non-null exactly for the event types that issue identifiers.

| `type`                                            | `session_key` | `task_id` | `binding_id` | `session_record_id` |
| ------------------------------------------------- | ------------- | --------- | ------------ | ------------------- |
| `session-bootstrap`                               | required      | absent    | absent       | required            |
| `task-issue`                                      | absent        | required  | absent       | optional            |
| `task-start`                                      | absent        | required  | required     | optional            |
| `bind`                                            | absent        | absent    | required     | optional            |
| `session-clear`, `session-resume`, `session-fork` | absent        | absent    | absent       | required            |

### Gap

A gap has a `reason` and a `remedy`. Only these pairs are valid.

| `reason`             | `remedy`                                    |
| -------------------- | ------------------------------------------- |
| `invalid-input`      | `correct-input`                             |
| `unavailable`        | `run-setup-or-repair`, `retry-same-event`   |
| `capacity`           | `retry-same-event`                          |
| `identity-conflict`  | `correct-input`                             |
| `invalid-binding`    | `obtain-live-binding`                       |
| `disabled`           | `explicitly-enable-capture`                 |
| `persistence-failed` | `inspect-local-storage`, `retry-same-event` |

### Feedback result

`feedback` has `status`, `item`, and `gap`.

| `status`    | `item`   | `gap`    |
| ----------- | -------- | -------- |
| `absent`    | `null`   | `null`   |
| `available` | required | `null`   |
| `gap`       | `null`   | required |

An item has `id`, a complete `binding`, and non-empty `text`.

## Errors

Wire errors use fixed `WireError` values. Storage errors use fixed `StoreError` values. Their text never includes rejected input, a path, or a library error. The storage API reports capacity, binding, identity conflict, or unavailable lifecycle operations as typed gaps. An uncertain persistence outcome has no durable result.

| Text                           | Error          | Cause                                                                                                                              |
| ------------------------------ | -------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `capture: invalid frame`       | `ErrFrame`     | Wrong length, empty or truncated frame, or a body over the limit.                                                                  |
| `capture: invalid schema`      | `ErrSchema`    | Invalid JSON, a schema or variant rule violation, or data after the object.                                                        |
| `capture: unsupported version` | `ErrVersion`   | `version` is not `capture-draft-1`.                                                                                                |
| `capture: unsupported method`  | `ErrMethod`    | `method` is not one of the two methods.                                                                                            |
| `capture: transport failed`    | `ErrTransport` | A read from the connection failed for a reason other than a short read. `errors.Is` still finds the cause, for example a deadline. |

## Version and conformance

`Version` is `capture-draft-1`. The files in `internal/capture/testdata` have names that start with the version, and each holds the version in its `version` member. A test fails when `Version` changes without the files. A contract change updates `Version`, the fixtures, and this file together. A released v1 needs an explicit decision.

## Design choices

The implementer owns these reversible choices.

- **Length-prefixed JSON.** The prefix gives a bounded read before allocation. JSON keeps the wire readable and uses the Go standard library.
- **Pre-checks before `encoding/json`.** The standard decoder keeps the last repeated key, matches keys without case, and accepts `null` for a plain field. Pre-checks reject these cases. The `encoding/json/v2` package in the installed Go 1.27.3 source needs the `goexperiment.jsonv2` build tag, so the contract does not use it.
- **One package, files by responsibility.** `contract.go` holds the types. `codec.go` holds framing and decoding. `validate.go` holds the variant rules. `profile.go` holds the approved limits and `CallBudget`.
- **Relay-issued identifiers.** Only the relay issues task IDs, binding IDs, bootstrap keys, and session-record IDs. This keeps one authority.
- **Strict variants.** Each event type has one shape, so a client cannot send an event that two relay versions read differently.
- **UTC times and lowercase UUIDs.** One text form per value removes equal-value ambiguity.

## Durable records and correlation

### Owner-only storage

`OpenStore` opens a separate capture database in an existing private directory. The directory needs mode `0700`. The database needs mode `0600`, the current UID, and one hard link. The final database component cannot be a symlink or a special file. The D/E owner checks ancestor paths and inherited ownership before this call. It retains ownership through open, recovery, all operations, and close. Hooks must not call this storage API.

The store uses bbolt v1.5.0 with synchronous commits. This version supplies the native `MaxSize` file limit that v1.4.3 lacked. The step A prototype and its recorded measurements used v1.4.3. Its source and evidence are unchanged. `Submit` changes the record, immutable retry identity, issued identifiers, binding, accepted-call index, and lifecycle state in one transaction. A failed transaction publishes none of those changes. A successful response follows the bbolt commit and any required privacy rewrite. A persistence failure returns `unknown`, without usable issued IDs. The instance refuses further access until reopen. Errors contain no payload or storage path.

All store methods are synchronous. One mutex serializes readers, writers, and privacy replacement. No store method creates a goroutine. The relay bounds admission outside this API. A client deadline closes its socket but does not release the queued or active persistence reservation. The store does not claim that cancellation stops file I/O or that a mutex bounds waiting callers.

Separate buckets hold records, immutable retry identities, pending requests, sessions, cooperative names, tasks, bindings, active-binding links, accepted calls, and session-record ownership. The metadata bucket holds consent, the privacy-rewrite marker, the internal schema, and exact counters. A normal `Submit` reads only its two metadata keys and the entities needed by that event. It writes only changed keys in one bbolt transaction. It does not decode or rewrite unrelated history. Active-binding and session-record indexes replace history scans for rebinding and linked lifecycle events. Pending count and byte limits use transaction counters, not a full pending scan.

The internal storage schema is `capture-store-2`; the B wire schema remains `capture-draft-1`. An unknown existing storage layout is preserved and rejected, not initialized over existing data. This unreleased change does not add an automatic importer for the rejected single-image layout.

### Retry identity

The immutable identity is the event with `data` replaced by empty metadata and `task.instructions` removed. It includes the original type, session/native IDs, agent, task and binding targets, call and parent IDs, surface, tool, timestamp, feedback link, trigger, cooperative name, and session link. An issuance identity cannot include an identifier that the store has not issued yet.

The store saves this non-content tuple, not a content hash. The same event ID and tuple return `existing-result` with the original issued IDs. Changed immutable facts return `identity-conflict`. Changed content cannot add a record or replace the first content. A retry can remove content through narrower consent or explicit redaction. A new masking instruction removes the retained field instead of comparing or replacing its bytes. A broader later policy cannot restore removed content. A correction needs a new event ID.

Cooperative-name uniqueness is separate from event retry identity. The pair of surface and cooperative name maps to one permanent key. Different event IDs for that pair do not issue another key. Different names get distinct keys. A cooperative claim remains unproved. The key is correlation, not authentication. A retired mapping stays retired after deletion and restart.

### Privacy and disk pages

`Sanitize` applies the intersection of event consent and current consent before the store retains a request. Prompt, command, and file consent are independent. Task instructions use prompt consent. `SetConsents` stores current policy and restricts records and pending copies together. `DeleteContent` removes payloads for an explicit event ID. Neither operation deletes its non-content retry, issuance, call, or revocation state.

Logical deletion alone leaves old payloads in bbolt free pages. The privacy operation therefore has two durable stages:

1. Commit the restricted live state with `needs_rewrite` set.
2. Use `bbolt.Compact` to copy live keys into a new private file without old free pages. Clear the marker in that copy. Close both files, replace the active path, sync the directory, and reopen the active database. Only explicit privacy changes perform this full copy.

The store holds its mutex throughout both stages. The external owner must retain continuous ownership while the database inode changes. A crash before replacement leaves the marker in the original database. `OpenStore` completes the rewrite before it returns. One reserved `.rewrite` path bounds partial copies. Recovery removes a safe partial copy and builds it again. It refuses an unsafe object at that path. A rewrite failure is not successful privacy completion; access stays blocked until recovery.

A successful rewrite removes the prohibited bytes from the active database file. It is not secure physical erasure. The filesystem can retain unlinked blocks, snapshots, backups, and copies opened by other processes. The code does not overwrite those copies or claim that a logical update erased them. Complete erasure also conflicts with the required retained retry and revocation state. It needs a separate explicit policy decision.

This implementation removes content by consent and recorded redaction. It does not recognize every secret inside permitted content or an identifier. Adapters must classify free text as content, not metadata. The store has no diagnostic logger. The runtime sanitizes before queue and socket boundaries. No event body enters the launch handoff. Fake feedback contains fixed synthetic text.

### Deterministic lifecycle

Native session IDs remain session keys. Main agents and subagents can share a native session and use distinct agent IDs. Grok-style Bot clients can use their permanent Bot ID for both. An unknown non-native key cannot authorize work. Native task start, task issue, metadata, or failure can register a native session without a cooperative bootstrap.

`task-issue` creates an open, not-yet-started task. A later `task-start` must carry that task ID, session record, and trigger. It starts once and issues a binding. A new `task-start` without a task ID creates and starts a task atomically. Multiple open tasks are permitted. IDs use UUID v4 from `crypto/rand`; a randomness failure issues no usable result.

Every action begin needs an open started task and a matching explicit binding. A bind event can bind another agent to that task. Rebinding the same agent invalidates its old binding for new actions. Parent call and event links must match the original attribution. The store never chooses a latest task or infers a semantic assignment.

Clear, resume, and fork create distinct session records linked to a supplied record from that session. They do not transfer old calls. New actions cannot use a prior session record's binding. A task close rejects new actions. A completion after close must match an accepted begin on its original session, agent, task, binding, native run/chat IDs, and tool. It is marked late and never reopens the task. The same completion event can be retried. A second completion event for that call is a conflict.

Retirement rejects every new event through that key, including a late completion. Existing-result retries remain reads of accepted history. Retirement is not deletion. Session end changes liveness; a valid explicit resume can make a non-retired session live again. Time, relay inactivity, and store reopen do not expire a session. `LiveBinding` supplies the same current-state check used by runtime feedback delivery. It is not a feedback generator.

CLI activity without binding evidence uses unbound `metadata` or `failure`. It does not become a correlated action. Direct `Store.Submit` rejects `capture-on` and `capture-off`. The runtime handles `capture-off` through its exclusive transition owner. `Enable` is an explicit non-hook operation. The wire schema still contains both variants; no public lifecycle command is added.

### Pending records and capacity

`SavePending` persists eligible sanitized non-action events without issuing a task or binding. `durably-spooled` confirms that copy only. `Pending` returns detached current-policy views in stable event-ID order. The runtime defers an item while its parent is also pending. It retains failed items and continues with unrelated items. The runtime spools only `metadata` and `failure`, after direct recording reports full capacity. It does not spool actions or manufacture control results.

`Replay` uses the same identity, policy, binding, and transaction rules as `Submit`. It removes an item only in the transaction that records it or finds its durable existing result. If direct submission committed before cleanup, replay returns the original result and finishes cleanup. A rejected or failed replay keeps its item. Pending data has no age expiry or silent eviction. Publication is a bbolt transaction, not a second set of spool files. It uses the same single owner and disk limit as direct records.

Both request and response bodies must fit 64 KiB before a new record can commit. A valid request that would produce an oversized issued response gets a capacity gap, not an unusable durable receipt.

Pending request bodies have separate 16 MiB, 4096-item, and 64 KiB per-item limits. History has an 8192-record limit, including retained retry records. There is no combined 16 MiB state-image cap. The store rejects new work with a capacity gap when an approved limit is full. It never evicts accepted work. Actual disk capacity can still fill before the record count does.

The database uses bbolt's hard 80 MiB file limit. There is no 44 MiB active-file cap or speculative full-image reservation. A privacy-copy file receives only the remaining part of that 80 MiB total allowance after the source file. If the copy cannot fit, privacy completion fails honestly and access stays blocked for recovery. It never returns prohibited old content to make space. This may require the owning user operation to free storage before retry. Recovery rejects files larger than 128 MiB before mapping them. Existing files are never truncated to make room.

Recovery checks required buckets, metadata, counts, pending encoded-byte totals, and key structure. It does not decode every historical payload. A loaded record is validated before it can be returned or retried. The 250 ms recovery check covers these structural checks. An exceeded check refuses readiness. It is not a deadline around ordinary open, sync, rewrite, or close calls. D/E must use the approved absolute caller deadline while the single owner keeps unfinished persistence charged. The D/E runtime adds the process memory target, admission queue, connection cap, single worker, launch ownership, idle timer, and bounded final reply wait. These limits do not make ordinary file I/O cancellable. No measured sample establishes a worst-case OS memory bound.

### C verification boundary

The C tests use real bbolt files, interrupted transactions, process death before commit and after commit, privacy-rewrite recovery, and separate Bot processes. They check duplicate issuance, concurrent submissions, lost replies, current consent, pending replay, invalid and stale binding, original-call late completion, retirement, and retained history. A closed real file descriptor also exercises a kernel write failure.

Process-crash tests are not power-loss tests. A held pre-commit callback is not an actual hung-filesystem measurement. C alone does not establish transport or process ownership. The runtime tests below exercise those separate requirements.

## Private runtime and ownership

`Setup` is an explicit non-hook operation. It creates one private directory under an existing private parent. It provisions stable `transition.lock` and `owner.lock` files and publishes `control` last. Existing valid on/off state is unchanged. `Repair` can recover incomplete control publication under the same locks. Missing or corrupt state becomes off, never on. `Enable` clears a valid off state only under exclusive transition and owner claims. These functions add no public command.

A hook validates each ancestor without following symlinks. The final directory has mode `0700` and the caller's UID. Existing control and coordination files must be regular, owned, mode `0600`, and singly linked. A hook opens no record or pending store. It uses no create, write, truncate, append, sync, chmod, or unlink operation. It makes only non-blocking lock attempts. Failed, unsafe, missing, malformed, or oversized control state returns a gap. Off returns `disabled` before launch or send. A stalled control read or lock-file open is the accepted caller-budget exception. It does not grant permission to capture or reset the deadline.

The transition file provides shared hook checks and exclusive setup/on/off transitions. The separate owner file provides lifetime singleton ownership. This uses `x/sys/unix.Flock`, not a semaphore fallback. The installed flock wrapper cannot safely adopt an existing descriptor or transfer it with close-only cleanup. The descriptor adapter therefore keeps the original open file description from the pre-spawn claim through `exec.Cmd.ExtraFiles`. The child verifies the inherited objects and checks exclusion with an independent open before storage access. It never replaces a held lock inode. Parent cleanup uses close, not `LOCK_UN`. The launch worker keeps an owner reference until the child is reaped. Parent death leaves the child's inherited reference intact.

The internal executable target is `--capture-owner`. It requires inherited owner and transition descriptors. It is not an installation, on/off, or user-facing lifecycle command. The target loads no health configuration. All socket operations use `unix`. The socket is mode `0600`. Both endpoints read the peer UID from the OS. Darwin uses `LOCAL_PEERCRED`; Linux uses `SO_PEERCRED`. Unsafe socket paths are refused. A live socket is not removed. Stale cleanup requires a refused connection and the same checked inode. These checks do not protect against hostile processes owned by the same UID.

Only task start and bootstrap without a native ID poll for readiness. The 350 ms readiness allowance starts at the original call, not after launch. The whole call still has one 500 ms deadline. The child opens and recovers storage before listening. An over-budget recovery or canceled startup cannot advertise readiness. Normal actions make one connection attempt and never enter the readiness wait. No initial event payload crosses the spawn handoff.

## Admission, feedback, and shutdown

The owner accepts at most 16 connection handlers. It reserves count and encoded bytes before queue publication. The 64-item and 4 MiB limits include active work and work whose caller already returned. One worker performs all persistence. A full reservation returns a capacity gap. A socket timeout reports unknown, not failed persistence. Only the worker releases a persistence reservation when the actual operation finishes. Feedback and event admission share one control-read reservation. This prevents concurrent control descriptors from growing with the connection count.

`Client.Consents` defaults to metadata only. The client intersects this policy with the event policy before send. The owner loads its durable policy before readiness and applies it again before queue publication. Pending replay uses the current durable store policy and the same identity and binding checks. A live policy change needs an owner operation; hooks cannot edit consent files or storage. The present runtime has no consent-change RPC.

Fake feedback is optional, deterministic, and non-consuming. Its ID comes from the binding and its text is fixed synthetic text. After any injected producer wait, the owner checks current control state and the live binding immediately before the bounded send. It uses a non-blocking store mutex attempt rather than waiting behind persistence. Closure, retirement, session end, or a replacement binding cannot receive stale feedback. There is no feedback queue or production feedback generator.

Off holds the exclusive transition fence and freezes replay and publication. It first commits the audit, then closes the listener and all other client sockets, then publishes and syncs off. Only the off response connection can remain for the final result. A failure aborts the remaining steps. The local `Lifecycle` notification names `audit`, `stop`, or `persistence`; a successful notification has no failed step. The unchanged wire contract returns a persistence gap or an uncertain result on failure, not the audit as completed off. The same non-serving owner retains its locks through final persistence, handler completion, storage close, and process reaping.

Idle shutdown requires no queued/active work and no connection. The timer is 60 seconds. It does not end a session or retire a key. Pending data has no time expiry. The shutdown reply allowance is 100 ms. An operation that is still in ordinary disk I/O keeps the owner charged beyond that allowance; the code does not claim an OS real-time completion bound.

## Runtime verification limits

The D/E tests use real Unix sockets, real bbolt storage, exec children, actual parent death, and both native and cooperative cold-start sequences. They cover held record work, expired callers, counted reservations, failed off stages, frozen replay items, replay privacy, idle restart, malformed peers, and injected UID mismatch at each endpoint. Linux tests run as UID 65532 in a network-disabled container with an init process that reaps orphan children. A separate isolated-root Linux test switches to UID 65532 and observes denial at the private directory. This is live cross-UID path denial, not proof that a different UID reached the peer-credential check.

The 2026-11-09 timing run used 100 real child starts on each OS. Each run included recovered storage, durable task issuance, and the first accepted action. 48 used cooperative bootstrap and 52 used native session IDs. Four groups had 25 samples each: empty and 8188-record stores, with and without a four-worker CPU load. The macOS host was an arm64 Mac17,8 with 48 GiB RAM. Linux used a four-CPU, 512 MiB Docker allocation on arm64 LinuxKit. The populated databases occupied 22777856 bytes on macOS and 28700672 bytes on Linux.

| OS, all 100 samples          | p50       | p95       | p99       | Maximum   |
| ---------------------------- | --------- | --------- | --------- | --------- |
| macOS, control sequence      | 32.118 ms | 43.399 ms | 46.151 ms | 48.881 ms |
| macOS, first accepted action | 43.502 ms | 52.120 ms | 55.180 ms | 56.878 ms |
| Linux, control sequence      | 16.073 ms | 46.997 ms | 60.447 ms | 84.737 ms |
| Linux, first accepted action | 20.215 ms | 68.001 ms | 73.616 ms | 98.724 ms |

Every measured sequence succeeded within the approved 350/500 ms allowances. Peak child RSS from OS process accounting was 41222144 bytes on macOS and 123436 KiB on Linux. These are measured peaks, not worst-case proofs. Test source is `internal/capture/runtime_timing_test.go`. The file needs the `measurement` build tag. Raw JSONL and logs are under `/tmp/act6-de-evidence/`, including `macos-cold-starts.jsonl` and `linux-cold-starts.jsonl`. The test wrapper invokes the production `RunOwner`; it does not replace transport or storage. The Linux binary is a native arm64 test executable, not a cross-compile-only result.

macOS live different-UID execution, actual reboot, physical power loss, Background Items observation, and an actual hung filesystem were not exercised. Controlled boundary holds are not substitutes for those results. The memory target is a Go soft limit plus bounded application data, not a hard RSS limit. File-descriptor accounting is structural; no process-wide OS descriptor limit is installed. These limits need continued measurement as new runtime features are added.

## OpenTelemetry GenAI mapping

This mapping is documentation only. The package has no OpenTelemetry export, exporter, or dependency for it.

### Sources and verification

Retrieved on 2026-11-09.

| Source                                                                            | What it showed                                                                                                                                                                                                                  |
| --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `https://opentelemetry.io/docs/specs/semconv/gen-ai/gen-ai-spans/`                | Retrieved with a web fetch tool. The page defines no attributes. It shows a notice that the GenAI conventions moved to the repository below.                                                                                    |
| `https://github.com/open-telemetry/semantic-conventions-genai`                    | Retrieved with a web fetch tool. The README says the repository covers spans, metrics, and events for GenAI clients, and MCP and provider conventions. It has no status statement. The GitHub API listed no release and no tag. |
| Commit `e6658f14c9d9ea0760825f029cb82e7673f48fab`, committed 2026-11-06T03:31:30Z | The commit that served as the reading point. The GitHub contents API returned the exact file text for `docs/gen-ai/README.md`, `docs/gen-ai/execute-tool.md`, and `docs/registry/attributes/gen-ai.md` at this commit.          |
| `https://github.com/open-telemetry/semantic-conventions/releases/tag/v1.45.0`     | The files above link to core semantic conventions v1.45.0. The GitHub API lists tag `v1.45.0`, published 2026-11-02T16:11:42Z.                                                                                                  |

The repository has no version of its own, so the commit is the version for this mapping. The web fetch tool summarizes pages, so it supplied no quotes. The file text came from the GitHub contents API.

### Mapping

| Capture field          | OpenTelemetry name                                                            | Fit                                                                                                                     |
| ---------------------- | ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `type` is `action`     | Span `gen_ai.execute_tool`, with `gen_ai.operation.name` value `execute_tool` | Exact name for the operation. Capture `begin` and `complete` are two events. The span has one start and one end time.   |
| `tool`                 | `gen_ai.tool.name`                                                            | Exact meaning. Required on the span.                                                                                    |
| `call_id`              | `gen_ai.tool.call.id`                                                         | Maps only when the model or provider supplied the ID. The convention says to set it if and only if one was supplied.    |
| `session.native_id`    | `gen_ai.conversation.id`                                                      | Maps only when a native ID exists. The convention says not to invent a fallback value. A relay-issued key does not map. |
| `data.content.command` | `gen_ai.tool.call.arguments`                                                  | Nearest name only. It is Opt-In and holds tool arguments, not a command line.                                           |

### Fields without a match

These capture fields have no OpenTelemetry name in the files read: `id`, `type` other than `action`, `parent_event_id`, `parent_call_id`, `surface`, `timestamp`, `task_id`, `binding_id`, `feedback_id`, `session.key` from bootstrap, `session.record_id`, `session.native_run_id`, `session.native_chat_id`, `data.class`, `data.consents`, `data.redactions`, `task.trigger`, `task.instructions`, `link`, `late`, the outcomes, and the gaps.

- `session.agent_id` has no exact name. `gen_ai.agent.id` names a provider-assigned hosted agent resource. The registry says it is not recommended for transient in-memory instance IDs. `gen_ai.agent.name` must have low cardinality.
- `content.prompt` has no exact name. `gen_ai.input.messages` and `gen_ai.system_instructions` exist in the registry, but capture holds one text value, not structured messages. This step did not read their definitions.
- `surface` has no name. `gen_ai.provider.name` names a model provider, not the agent harness. This step did not read its definition.
- OpenTelemetry uses trace and span parents. Capture parent links are explicit IDs.
- Capture has no error class field, so `error.type` has no source.

### Stability limits

The GenAI conventions have status Development. Every GenAI attribute used above has the Development marker in the registry file. Names can change. The conventions page at `opentelemetry.io` now points to a different repository. This mapping gives no promise of a stable external schema. `error.type`, which this contract does not map, is marked Stable in the core conventions.

When you add Actalog's OpenTelemetry GenAI integration, put it behind an Actalog-owned interface. Key inbound normalization by the GenAI semantic convention version that each agent reports, as the [third-party integration rules](../../docs/agent/code-design.md#third-party-integrations) require. Keep the code that uses the OpenTelemetry SDK unchanged when you adapt the mapping to a breaking change in the GenAI semantic conventions.

## Known limits

- The contract is provisional. It is not v1.
- A session key gives correlation. It is not authentication. A cooperative name cannot be proved.
- The identifier syntax limits free text. It does not detect secrets.
- The codec does not check state: open tasks, live bindings, retired keys, matched late completions, and identity conflicts belong to the relay.
- The codec does not check that content was redacted. The relay applies and revalidates privacy at each boundary.
- Peer checks, socket permissions, and bounds on connections and queues belong to the transport.
