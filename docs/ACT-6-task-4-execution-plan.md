# Execution Plan - ACT-6 Task 4: Build the local capture relay and conformance contract

## Codebase Summary

This plan covers Task 4 and ACT-53 only. The prepared brief is `docs/ACT-6-task-4-brief.md`. Both decision iterations in `docs/ACT-6-task-4-decisions.md` apply. Iteration 2 replaces the caller control-file and launch assumptions with TC4/UI2. It preserves all six iteration 1 decisions. All preparation dependencies and questions passed. Task 3 and its transitive dependencies are complete under the scopes in the brief. Task 1 did not prove complete native integration coverage.

The previous independent-issuance blocker is removed. Amended UI1 permits a bounded readiness wait for task start and for bootstrap without a native session ID. The relay can therefore recover its store before it issues either ID. No second authority or client-issued task ID is necessary. Phase 7 step A still must validate the ownership design, measure it, and obtain resource-profile approval before dependent work.

These facts come from inspected source and manifests.

- `cli/main.go` dispatches only explicit `serve` to `runHealth`. `runLocal` handles recovery. `startupDependencies` lets tests detect HTTP and telemetry construction. Capture must not construct either health dependency.
- `cli/internal/config/config.go` owns environment parsing. `config.Load(config.Local)` selects recovery storage settings. `config.Load(config.Health)` selects HTTP and telemetry settings. Add a capture-specific selection without widening either existing selection.
- `cli/internal/recovery/recovery.go` uses private directories, `os.OpenRoot`, writes, file sync, and directory sync. These operations are not a capture transaction. They do not make ordinary disk operations cancellable. Keep recovery-result files separate from capture records.
- `cli/internal/capture` does not exist. `cli/internal/bindings` handles browser analytics headers, not session or task authority. Capture paths below are proposed work.
- `cli/go.mod` declares Go 1.27.3, UUID support, environment parsing, validation, and `testify`. It includes `gofrs/flock` and `x/sys` indirectly. It declares no embedded application record store. The PostgreSQL driver is not an offline embedded store.
- `cli/Taskfile.yml` defines lint and `go test -race -cover ./...`. `cli/.golangci.yml` and the custom analyzers define the style checks. Tests use explicit dependencies, typed inputs, temporary directories, and channel coordination. Test deadlines detect stuck tests; they do not establish production latency bounds.
- Backend CI uses Ubuntu. This workspace is Darwin. Neither fact proves that the planned implementation works on either OS.
- `docs/product-decisions.md` assigns capture and correlated local records to ACT-6. ACT-8 owns judging and semantic task assignment. The Task 1 timing observations omitted durable sync and are not product budgets.

The shared conventions, code-design, workflow, testing, and verification guides were read for this plan. The CLI guide and conventions were also read. Follow them during implementation.

Trace the work to ACT-53, Core acceptance, SCOPE-1, ARCH-1, CQ1, CQ2, CQ6, plan-wide TC1, TC7, TC9, TC11, OSS-1, and AUDIT-1. Apply BLOCK-1 to fail-open results and SEC-1 to local isolation. Task-scoped TC1, TC2, TC3, TC4, UI1, and UI2 below are distinct from plan-wide IDs.

### Non-executable branch context

The supplied future Phase 7 branch is `feature/act-6-task-4-build-the-local-capture-relay-and-confor`. Its supplied base is `feature/act-6-task-3-separate-local-startup-from-telemetry` at `113d1c5a`, with PR #113 open. After that PR merges, the base is `main`. This is supplied context, not a fresh remote-status claim. Branch reconciliation has separate authority. No branch creation, staging, commit, push, or history change belongs to this plan.

## Recommended Skills

- `test-driven-development` for the contract, lifecycle, privacy, and fault checks.
- `executing-plans` for the ordered A-F work and its completion gates.

References fetched: none. Repository source, installed `gofrs/flock` source, and bundled planning contracts were sufficient. The implementer must verify storage-library eligibility, descriptor handoff behavior on both OSes, and OTel source/version details in step A or B. Source inspection is not an OS experiment or a measurement result.

## Implementation Approach

Keep A-F as ordered substeps of Task 4. They are not new tracker tasks and do not permit partial Task 4 completion. Use one `capture` package with files by responsibility. Do not add a generic repository framework, adapter registry, evaluator, or network service.

Reconcile the regenerated test and refactoring artifacts before execution. Stale artifacts cannot override amended decisions. For each behavior, add a failing test, implement the smallest change, and run the relevant test. Run CLI lint after substantive changes. Use measured evidence, not tight unit-test timing assertions, for production budgets.

### A. Establish the design and resource approval gate

#### A1. Keep reversible choices with the implementer — TC1

The implementer selects wire framing, draft version spelling, field names, package layout, lock mechanics, storage, capture configuration separation, and test-runner use. Record the reason for each choice. Do not restore the Q1-Q8 approval bundles. User approval remains necessary for resource budgets and changes to privacy, data loss, latency, binding, or public configuration behavior.

Use length-prefixed JSON with a bounded length check before body allocation. Use a provisional label such as `capture-draft-1`, not v1. Reject unknown fields, invalid framing, unsupported versions, and trailing data with fixed typed errors. Do not echo rejected content. Change the contract version and conformance fixtures together.

Compare one eligible embedded transactional library with one custom append/replay design before selecting storage. Check installed dependencies first. If none fits, examine one small embedded candidate, such as bbolt. Verify maintenance, tests, documentation, license, runtime support, durability, and resource costs. No candidate or version is approved by this plan.

| Requirement                                        | Embedded transactional library                                           | Custom append/replay store                                                             |
| -------------------------------------------------- | ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------- |
| Atomic record, retry result, binding, and issuance | Fits one transaction. Verify the actual durable boundary.                | Requires a transaction envelope, complete-write detection, checksum, and replay rules. |
| Duplicate issuance and response loss               | Unique indexes can preserve the original result.                         | Requires reconstructed indexes and crash-safe agreement with the log.                  |
| Privacy restriction and deletion                   | Requires content removal and a review of free-page/reclamation behavior. | Requires crash-safe compaction and replacement without restoring removed content.      |
| Bounded work                                       | Verify mapping, cache, transaction, growth, and recovery costs.          | Bound replay indexes, temporary copies, log growth, and compaction.                    |
| Maintenance cost                                   | Adds a dependency and a small integration boundary.                      | Adds storage correctness code to the highest-risk part of this task.                   |

Prefer an eligible embedded transactional store. Select custom storage only for a documented eligibility or measured resource failure. Existing file-sync helpers do not justify custom transactions. Do not build both stores or conduct an open-ended database survey.

#### A2. Compare the installed file lock before choosing handoff code

Use one relay as the only owner of record storage, spool storage, recovery, and ID issuance. TC4/UI2 permit hooks to read small private control files, check their paths, and attempt a non-blocking lock on an existing trusted coordination file. Hooks must not create or write files, fsync, open record/spool storage, wait for a held lock, or start an unbounded helper. A stalled control-file read or lock-file open may exceed the caller budget. The user accepted this exception, not an exception for record/spool persistence. Read failure never grants capture permission.

The installed indirect dependency is `github.com/gofrs/flock v0.13.1`. The following observations come from its local module source, not an experiment:

| Inspected source                                     | Fit and limit                                                                                                                                                                                    |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `flock.go`, `New` and `SetFlag`                      | Darwin/Linux default to `O_CREATE                                                                                                                                                                | O_RDONLY`. `SetFlag` can omit creation. The default violates the hook rule.                  |
| `flock.go`, `setFh`; `flock_unix.go`, `try`          | `TryLock` opens by path before `unix.Flock` with `LOCK_EX                                                                                                                                        | LOCK_NB`. Only the lock attempt is non-blocking. Its file open has the accepted stall limit. |
| `flock_unix.go`, `try` and `reopenFDOnError`         | A mutex surrounds the operation. Certain errors reopen the path with read/write flags. Review that fallback against no-create flags and descriptor-relative path safety.                         |
| `flock.go`, `Flock` and exported methods             | The file handle is private. The API has no existing-descriptor constructor or descriptor handoff method. It cannot directly use a safely opened descriptor or pass its held lock through `exec`. |
| `flock.go`, `Close`; `flock_unix.go`, `Unlock`       | `Close` calls `Unlock`, which explicitly applies `LOCK_UN` before closing. This is not a parent-side close-only transfer of an inherited lock.                                                   |
| `flock_unix.go` build constraint, module and license | The source covers Darwin and Linux, uses `x/sys/unix`, and has a BSD 3-Clause license. The module's Go minimum fits the project. This does not prove crash or inheritance behavior.              |

`TryLock` alone is therefore not the launch design. Do not use reflection, fork the library, or unlock and let the child reacquire. The preferred implementation is a small descriptor-based adapter over the already installed `x/sys/unix.Flock`, with safely opened existing files and explicit inheritance through `exec.Cmd.ExtraFiles`. It addresses the two concrete library gaps: safe descriptor ownership and close-only handoff. Verify its actual Darwin/Linux semantics in Phase 7 before selecting it. Use the installed library for a role only if that role needs none of the missing guarantees. Avoid mixing wrappers merely to claim library reuse.

Remove the kernel semaphore launch gate from the design. A pre-spawn file lock that remains held by the inherited open file description also protects the pre-storage launch interval. Do not keep a second kernel ownership system for the accepted control-file stall. Consider a fallback only if step A proves a specific unmet requirement. Record the smaller option's failure, each alternative's complexity and recovery cost, and any protected behavior change before selection. No fallback is selected here.

#### A3. Initialize trusted objects outside the hook path

Provide an internal, explicit non-hook setup operation plus test setup. It provisions the private directory, stable coordination files, and a small versioned control state with an explicit enabled/off value. It does not add a public command or a relay RPC. Installation and user-facing lifecycle commands remain with their current owners.

Use a private 0700 directory and owned regular 0600 coordination/control files. Validate ownership, type, permissions, and parent paths before use. Serialize setup through a stable transition-lock inode. On first setup, use exclusive creation; a competing setup must open and validate the same existing inode and use a non-blocking claim. Hold transition ownership and singleton ownership before provisioning or repairing mutable state. Bound setup work; do not start a helper for each retry. Publish valid control state last through the selected durable replacement operation. Select the initial policy explicitly in setup; missing state is never an implicit enabled default.

Hooks only validate and open existing objects. Resolve from a trusted directory descriptor, reject symlink traversal, and validate the opened object's UID, mode, and regular-file type. Open without `O_CREATE`, `O_TRUNC`, or append flags. Use no-follow and close-on-exec flags, with explicit inheritance only for the selected launch descriptors. Prevent substituted special files from turning an open into an unintended device/FIFO operation. Read a fixed maximum control size and reject trailing or malformed state. A path check followed by an unchecked path reopen is not sufficient.

Missing, partial, unsafe, or unreadable setup returns `capture unavailable` with guidance to run the owning setup/repair operation. It permits the underlying action but neither capture nor a child launch. Do not repair permissions, create parents, unlink a lock, or initialize state from a hook. Repair must retain the stable lock inodes. It must refuse while ownership is held and preserve an existing off value. Unknown or corrupt control state stays non-enabled until explicit repair.

Use two file-lock roles through the same small adapter, not two singleton systems. The owner lock is exclusive and spans pre-spawn through final storage closure. A transition fence permits concurrent shared checks/admissions and exclusive setup/on/off transitions. This second file is needed because the live relay holds the owner lock for its lifetime; that lock cannot also admit hook readers. Fix the acquisition order as transition fence, then owner lock when needed. The relay's off operation never reacquires its own owner lock.

#### A4. Retain continuous ownership through launch and storage

Use this candidate protocol and prove it in Phase 7 step A:

1. The hook safely opens the existing transition fence and attempts a shared non-blocking claim. On contention, return a capture gap without waiting or starting a child. While it holds the fence, read and validate persistent control state. Off, missing state, or read failure stops before enqueue, event send, or launch.
2. If a ready relay exists, use deadline-bound IPC. Keep the shared fence through send/admission or abandonment, not through persistence or a control-result wait. The relay also serializes its own admission under the fence and current control state. This rejects data that arrived after a caller released its fence or timed out. Release the fence before an on/off control event tries exclusive transition ownership.
3. If startup is needed, open the existing owner lock safely and try exclusive non-blocking ownership while still under the transition fence. A loser closes its descriptors without a held-lock wait and never starts a child. An eligible control request may wait for the winner's readiness through deadline-bound IPC. A normal action reports the gap without waiting for readiness.
4. Only the winner may start one relay child. Pass the already locked owner descriptor and the transition descriptor in `exec.Cmd.ExtraFiles`. Go's local `os/exec` source passes these descriptors to `os.StartProcess`; it does not prove the OS lock semantics. The child must use those inherited descriptions, not reopen a path or take a replacement lock. It validates the inherited objects before storage access. An internal launch path without valid inherited ownership must refuse to open storage.
5. Bound caller waiting on process creation separately from readiness. If launch needs a worker, allow one only after the exclusive claim and transfer the descriptors to that worker before launch. Keep the claim and its charged launch slot until spawn has a known outcome or the owning process exits. A caller timeout must not close descriptors still used by that launch, start another attempt, or create another worker. Prove this path with delayed spawn and parent exit as well as delayed storage. This is bounded ownership plus a deadline, not a goroutine timeout alone.
6. After successful process creation, the parent closes only its copies. It must not call `LOCK_UN`, a wrapper whose close unlocks, or deferred unlock cleanup. The child's inherited owner reference keeps the original claim continuously held. A small bounded pipe message can confirm adoption, but ownership must not depend on the parent receiving it. A normal action does not wait for that message.
7. The child checks control while covered by the inherited transition fence, adopts owner responsibility, then closes its transition reference before long storage work. The owner lock remains held. It opens storage and completes recovery before advertising readiness, issuing IDs, or admitting durable work. No second child can start while open or recovery stalls.
8. Retain the owner descriptor through serving, shutdown persistence, storage descriptor closure, and final release. Idle stop cannot release ownership while work remains. Never expire ownership by time, steal it by PID, unlink a held lock, or retry under another path. A deadline stops waiting; it does not prove storage work ended.

Parent death before spawn releases its references and leaves no child. Parent death during successful spawn must leave the child with the original held description. If spawn fails without a child, close-only cleanup releases the last reference. Child death releases ownership only after the OS closes its remaining references. Test every boundary, including a lost adoption reply and both deaths. Do not claim that these inheritance properties have been proved by reading the Go API or by finding a non-blocking lock call.

Count capture-created children and helpers, not independent hook processes launched by the external application. The design permits one relay that has storage ownership, including a stalled startup or shutdown. Verify bounded retiring processes and parent-side cleanup under repeated crashes so fast restarts cannot accumulate helpers or unreaped children. The hook itself may stall at a control read or lock-file open; it creates no child before it has a valid claim.

The relay has one serialized persistence worker. Byte/count admission includes active work, queued work, and work left after caller return. Keep the reservation for a stalled operation. Bound connections and frames separately. No per-request storage workers are allowed. Feedback waits use their approved deadline and cannot wait indefinitely behind a writer. Startup spooling uses this same owner and accounting. If no owner can accept an eligible event, report a gap or unknown result; do not claim a durable spool copy.

Use separate Darwin/Linux proof cases for concurrent startup, parent death before/during/after handoff, child death, lost adoption replies, lock contention, and stale socket recovery. Hold real production record-open, recovery, and persistence boundaries past caller return. Assert continuous exclusion, finite child/work counts, no premature storage access or issuance, and release only after storage ownership ends. Test stalled control reads and lock opens separately. Show the accepted caller delay, no pre-claim child, and the documented result after release. Do not treat a cancelable fake filesystem as proof about ordinary file I/O.

#### A5. Verify the successful first-action sequence, UI1

Plan-wide TC7 requires an open Actalog-issued task ID for every action. Verify this as a server-side acceptance rule, not merely client advice.

The healthy sequence is:

1. Use the native session ID when available. Otherwise submit bootstrap through `submit-event` and wait only within the approved control-readiness budget.
2. Submit task start through `submit-event`. The relay durably creates or retrieves its task ID and explicit binding after storage recovery.
3. Return the usable task result only after the record, issuance mapping, and binding are durable together.
4. Submit the first action with that returned open task ID and explicit binding. The relay was already ready when task start succeeded. The action client does not wait for readiness.

No client or agent issues a task ID or fallback bootstrap key. Bootstrap and task start do not use another RPC. A pending or unknown control outcome contains no usable task result. Retry its original event ID to obtain the relay's original result.

This sequence removes the old independent-authority requirement. It does not guarantee continued availability after task start. Relay death, idle stop, reply loss, and a storage stall can intervene. Test those paths separately. A normal action after such a failure still must not wait for readiness. The underlying action continues and reports the actual gap or uncertain capture result, without a guessed ID.

Eligible pre-task metadata and failure events justify the startup spool. Healthy first actions do not need a spool while waiting for an ID that task start has already returned. Do not equate a spooled control event with successful task creation, or label an event without an issued task ID as a correlated action.

#### A6. Measure and approve one resource profile, TQ-4-2

In Phase 7 step A, run a small production-path prototype and measure real process launch through readiness. Include singleton admission, private-path checks, persistent-off checks, storage open, and recovery. Do not measure only an already-running socket or an in-process constructor.

Use many runs on both macOS and Linux, under normal and loaded conditions. Include empty storage and recorded recovered-data sizes. Record hardware, OS, run counts, load conditions, measurement boundaries, distributions, failures, and memory/process/descriptor peaks. Propose the measured cold-start-to-ready p99 plus a stated margin. Keep it well below the applicable hook timeouts. Task 1's single 213.8 ms readiness result and process-inclusive p95 of 161 ms are context only.

Propose one profile covering:

- Overall caller wait, the control-readiness sub-budget, and feedback-read wait.
- Startup, recovery, shutdown, and idle bounds.
- Event size, relay working memory, spool bytes, item count, and per-item size.
- Derived connection, frame, queue, active-work, launch, and recovery limits.

Readiness, launch, IPC, and persistence waits share the overall caller deadline. They must not accumulate as successive full budgets. Record stalled control-file reads and lock-file opens as the accepted TC4/UI2 exception. Do not present those operations as deadline-bounded or extend their exception to record/spool work. Account for sanitized objects, encoded buffers, temporary spool items, in-flight operations, recovery indexes, and transaction memory. A count limit alone does not bound bytes. Document what happens when historical data exceeds the approved working-memory or recovery profile; do not silently delete it.

Obtain user approval before dependent B-F implementation. Do not invent numeric defaults, retention durations, or separate public settings for every internal cap. Approved resource values are not permission to weaken privacy, durability, binding, or loss reporting.

Completion check for A: record the installed-lock and storage comparisons; verify safe setup and fail-closed hook access; prove continuous handoff, parent-death handling, contention, off serialization, and bounded launch/persistence on both OSes; prove the healthy control-to-first-action order; record the full measurement profile; obtain user approval. Hold stalled control access separately and show its accepted exception. These are Phase 7 execution gates, not missing Phase 5 votes. No proof, benchmark, or approval occurred in this re-plan.

### B. Define the provisional wire and record contract

Implement only `submit-event` and `get-feedback`. Session bootstrap, task issuance/start, binding, closure, retirement, and other deterministic control are event variants within `submit-event`. Expose local operations for Task 6 and Task 8 mapping without adding public lifecycle commands or another relay method.

Document typed request/response variants, version behavior, and explicit absence for:

- Event ID, event type, call ID, parent event/call links, surface, tool, and timestamp.
- Session key, native session ID, agent ID, Actalog task ID, native run/chat IDs, and linked session-record IDs.
- Data class, independent content consents, redaction actions, and feedback ID or explicit absence.
- Control operation and its durable issued result. The request cannot propose a new issued task ID as authority.

| Outcome          | Meaning and next step                                                                                                                                         |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pending          | The relay confirms admission but has not confirmed durability. No usable control result is issued.                                                            |
| Unknown          | The response was lost or the caller deadline expired after possible admission. Retry the same event ID. This does not prove storage stopped or failed.        |
| Durably spooled  | The owner's spool boundary completed. Record ingest is still pending. A spooled control event is not a completed control result.                              |
| Durably recorded | The record and all retry, binding, and issuance effects completed their transaction's durable boundary.                                                       |
| Existing result  | The same immutable identity already has a durable result. Return its original issued IDs and the currently permitted record view.                             |
| Rejected gap     | Invalid input, unavailable launch/admission, or full capacity rejected new work. Return a stable reason and repair guidance. The underlying action continues. |

A verified pre-admission rejection means no work was accepted. A timeout after possible admission does not. Keep these distinctions in the client result, logs, and tests. Return no durable acknowledgement before the durable boundary.

Verify relevant OTel GenAI source URLs and version/date. Map exact matching names, document unmatched fields and stability limits, and retain the source notes with the contract. Add no export dependency or outbound exporter.

Completion check for B: typed round trips, raw-wire errors, version tests, explicit absences, and the record documentation agree. Contract changes update the provisional version and conformance fixtures together.

### C. Build privacy-safe records and deterministic correlation

#### C1. Redact before each boundary

Use metadata by default. Require separate prompt, command, and file opt-ins. Sanitize before every queue, initial launch handoff, spool, record, diagnostic log, and send. Revalidate at relay ingress and replay under current consent. Never spool the original raw request for later filtering. Reject malformed input without including its body in diagnostics.

Treat verbatim task instructions and trigger payloads as content. Chat, routine, webhook, X tag, and email trigger types can have metadata without instructions. This task sends no routine webhook. Capture storage remains separate from recovery logs.

#### C2. Keep retry identity independent of content — TC3

The client assigns a random event ID before its first attempt and retains it for retries. The relay stores a typed immutable identity tuple of non-content facts: operation kind, original session/native identity, agent, task or issuance target, call ID, parent links, surface, tool, and original timestamp where applicable. Define fields by event variant. An issuance identity excludes the task ID that the relay will generate. Cooperative bootstrap names are identity metadata; disclose that property.

Keep a unique cooperative-name/native mapping independently of event retry identity. Different event IDs must not mint another permanent key for the same cooperative mapping.

The same event ID and immutable tuple return the existing result. Reuse with different immutable facts is a conflict. Prompt, command, and file bytes do not establish retry identity. Retain neither raw content nor a content hash merely to compare retries. Optional content is first-write-wins and can only become more restricted on retry. Different content under an existing identity cannot append another record or restore discarded content. A corrected event needs a new event ID.

Apply current restrictions before returning an existing record view or completing replay. Remove newly prohibited retained payloads and pending copies through the selected store's documented privacy operation. Account for storage pages, journals, and compaction; do not claim physical erasure from a logical field update. Preserve only the non-content retry/result state required for deduplication and revocation. A later broader policy must not reconstruct deleted content.

Test the combined TC3 regression through real storage: accept an opted-in event; lose its reply or spool cleanup; restrict consent; restart; replay the same event ID. Require one logical record, the original issued result, an existing-result response, successful spool disposition, and no restored prohibited content in any checked boundary. Test changed immutable identity separately.

#### C3. Serialize lifecycle and acceptance — TQ-4-5

Apply each accepted record, accepted-call index, retry result, and lifecycle change in one recoverable transaction. Readers cannot observe a task without its binding. Store recovery precedes issuance. Pending work is not a durable accepted call.

Use native session IDs when supplied. Claude main and subagents share the native session ID and have distinct agent IDs. Grok uses its permanent Bot ID for session and agent. Cooperative name bootstrap cannot prove the claimant's identity. Session keys provide correlation, not authentication. Do not use `active-agent.json`, semantic inference, or process proximity as binding evidence.

Every new action requires an open relay-issued task and valid explicit binding. Reject missing, unknown, stale, crossed-session, and closed bindings. Do not impose a one-open-task-per-session restriction. Preserve native run/chat IDs separately. Support task issuance before a routine starts, followed by the same task ID in its task-start record.

| Event or state               | Required behavior                                                                                                                                                                   |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Clear, resume, or fork       | Create a new linked record when the integration provides its parent ID. Do not silently transfer earlier calls.                                                                     |
| Task closure                 | Reject new actions. Do not reopen the task.                                                                                                                                         |
| Completion after closure     | Accept only a completion matching an already accepted call on its original session, agent, task, and binding. Mark it late. A merely pending call does not qualify.                 |
| Duplicate completion         | Return its existing result. Do not complete the same accepted call twice under new event IDs.                                                                                       |
| Retired key                  | Reject every new submission through it, including a new late completion. Preserve accepted history. An existing-result retry does not admit a new event.                            |
| Liveness                     | Use explicit lifecycle state only. No age expiry or inactivity heuristic. Idle relay shutdown does not end a session.                                                               |
| CLI without binding evidence | Record explicit unbound activity, not a successfully correlated task action.                                                                                                        |
| Retention and deletion       | Apply explicit user policy. Do not let deleted payloads recreate retired keys or old issuance. Escalate any conflict between complete deletion and required retry/revocation state. |

Completion check for C: interrupted transactions, restart, concurrent issuance, reply loss, privacy replay, invalid binding, late completion, retirement, and shared-store isolation pass. No semantic assignment or identity product exists.

### D. Add private transport and minimal fake feedback — TQ-4-8

Use Unix domain sockets only. Require directory mode 0700, socket mode 0600, and peer UID checks at both ends on Darwin and Linux. Validate object type, ownership, symlinks, path length, and replacement races. Use descriptor-relative checks where supported. Never delete another owner's socket or lock. Same-UID processes remain outside this protection claim.

Apply the approved connection, frame, queue, and outstanding-work limits. Bound reads, writes, and feedback waits by the caller deadline. Close releasable sockets on cancellation. Keep persistence reservations charged until the actual owner completes or verified termination makes release safe.

Hold the actual production persistence boundary past caller cancellation. Confirm caller return, pending/unknown reporting, finite remaining work, and full-capacity rejection. Do not use an automatically canceling fake filesystem as evidence that ordinary file sync stops. Use channel gates around the production persistence call and process fault tests; distinguish these tests from an actual OS storage-stall experiment.

Use a deterministic, non-consuming fake feedback producer and explicit absence. Repeating the same request does not consume feedback. Check liveness and confirmed binding immediately before delivery, including after an injected wait. Closure or retirement during that wait cannot send feedback to a stale or successor binding. Task 8 owns production feedback generation, persistence, consumption, and MCP tools. Add no production feedback queue here.

Completion check for D: real sockets prove permissions, safe paths, wire errors, resource bounds, and fake-feedback isolation. Keep injected UID mismatch tests distinct from live different-UID denial. Verify no network listener and no exporter construction even when telemetry credentials exist.

### E. Add lazy start, bounded spooling, idle stop, and persistent off

Use A3/A4's existing-file checks, transition fence, and continuous owner-lock handoff. Before any launch, enqueue, or event send, read persistent off while holding a shared non-blocking transition claim. An off value returns disabled. A missing, unsafe, unreadable, malformed, or failed read returns a capture gap and repair guidance. Neither result permits capture or a child. This rule applies to a fresh hook with no relay and no process-local cache. Do not interpret a read error as enabled. Stalled control reads and lock opens have only the accepted TC4/UI2 budget exception.

A cold client with a valid enabled state can request one background start only after it wins the owner lock. Other clients may use the pending start within the control deadline or report unavailable. They never wait for a held lock or spawn competing children. Detach interactive streams. Bound the initial pipe payload and write time. Keep its data redacted. Do not treat pipe adoption or a bound socket as completed storage recovery.

Only task start and bootstrap without a native session ID may wait for readiness. Normal actions never wait for readiness. Once task start returns its durable result, its immediate first action uses that open task and binding. Test both successful cold start and a relay that fails between those requests.

Keep the startup spool small in scope. Eligible pre-task metadata and failure events may enter it through the owner. Events lacking an issued task ID stay explicitly unbound or gaps. A control item may retain pending work but cannot fabricate a usable result. Do not route every healthy first action through a spool.

Reserve spool count, bytes, per-item size, temporary publication space, and active writes before admission. Publish only complete sanitized items. Acknowledge durable spooling only after its durable boundary. Accepted items have no age expiry. A full spool visibly rejects new work; it never silently evicts accepted items. Return honest failures for unreadable or failed-persistence items.

Ingest through the same privacy, immutable retry identity, binding, and transaction rules as direct submission. Preserve causal control ordering. Remove an item only after confirmed durable ingest or its matching durable existing result. A crash after ingest but before removal must replay without another record or task and then finish cleanup. Keep failed items intact unless an explicit permitted operation disposes of them.

Expose deterministic local lifecycle operations for Task 6 without implementing its user-facing commands. Control events still use `submit-event`; add no relay RPC. The owner obtains exclusive transition-fence ownership before on/off. A hook's shared fence and the owner's exclusive fence serialize off with launch, sends, and admission. Use a non-blocking claim and report contention honestly; do not hold a caller-side shared fence while an off request waits for the exclusive fence. No event admission proceeds during the transition. The owner releases the fence only after the operation has its final result. This prevents a fresh hook from launching or sending after successful off.

Freeze spool ingestion and cleanup for the off transition. Keep all spool items unchanged during off and while off. Use exactly this order under TQ-4-6:

1. Durably record the off audit event. On failure, report off failed at audit. Capture stays on. Attempt neither stop nor persistent disablement.
2. Stop relay service and confirm it no longer accepts or serves requests. Settle admitted work as required without consuming the frozen spool. On failure, report off failed at stop. Do not persist off.
3. Persist off durably, then release transition and singleton ownership when cleanup permits. On failure, report off failed at persistence. Do not claim restart prevention.

The same bounded shutdown owner retains the owner lock and control descriptor after serving stops, solely to perform step 3 and cleanup. Stop means no serving or new admission, not that this final owner already exited. All control persistence stays out of the hook. A timeout can end the caller's wait while this charged owner remains; report pending or unknown, not successful off. Do not release its lock into unfinished persistence or claim that closing the socket proves process termination.

An explicit non-hook on operation uses the same exclusive transition fence and owner rules. When no relay exists, it uses one bounded internal owner, not hook-side file writes. It clears persistent disablement durably before it permits start/admission. It must not let setup or repair silently turn off into on. Test concurrent on/off/start/admission under the same lock order. Later commands can call these internal operations; this task adds no new public command.

Abort at the first failed step and attempt no later step. Earlier completed steps remain history. Only all three successful steps mean off succeeded. After successful off, hooks do nothing, including after restart, until explicit on clears persistent disablement. The owner checks off before readiness or issuance. Idle stop respects outstanding work and preserves session liveness. Add no OS service file, launch agent, or linger.

Completion check for E: concurrent cold starts with continuous ownership; delayed recovery; bootstrap-to-task-to-immediate-action success; expired control wait and continued action with a gap; response-loss retry; spool-full and write failures; crash before cleanup; idle restart; and bounded child/persistence counts while record open, recovery, or sync is held. A normal action never waits for readiness, including after idle stop or relay loss.

Run the real first-hook path after successful off with no relay and no process-local state. Assert zero child starts, queue insertions, event sends, new spool items, ingest, and capture. Test missing/unsafe/uninitialized control objects and failed or unreadable off-state reads. Assert no capture permission and no caller creation, write, fsync, record/spool open, held-lock wait, or unbounded helper. Hold a control read and a lock-file open separately. Show their accepted delay, then release each and check the result. Test concurrent on/off/start/admission and each audit-stop-persist failure independently. Require abort at the first failed step, no later step, unchanged spool, and an honest final state. Fresh-process results do not prove actual reboot behavior.

### F. Complete production-code conformance and regressions

Exercise real relay and storage code with fake hook and MCP-shaped clients. Use separate processes for distinct Bots sharing the same store. Use distinct subagents in one native session. Task 1 fixtures and process-local rejection alone do not prove production isolation.

Cover temporary destructive shell and file targets, multi-step exchanges, native run/chat metadata, routine pre-issuance, linked lifecycle events, and fake feedback. For outage, invalid wire, timeout, resource exhaustion, and write failure, assert both continued underlying action and honest capture status. Do not substitute the gap path for healthy first-action correlation.

Run actual Darwin and Linux checks in available environments. Record real same-UID checks at both ends, injected mismatches, live different-UID denial, fresh-process recovery, actual reboot persistence, and actual macOS Background Items observation separately. Cross-compilation is not runtime evidence. No service file is not proof of a Background Items observation. List unavailable evidence; a required missing OS check prevents an unqualified completion claim.

Run the configured CLI checks against the implementation:

```sh
go -C /Users/b-mendoza/.t3/worktrees/bedrock/t3-827433c0-3c034ab667aa6201/cli tool task lint
go -C /Users/b-mendoza/.t3/worktrees/bedrock/t3-827433c0-3c034ab667aa6201/cli tool task test
```

The test task includes the race detector. Report failures, warnings, and unavailable checks. No product test, timing run, or resource approval occurred during this plan-only update.

| Completion requirement                        | Required evidence                                                                                                                                                                                                                                                                                                                           |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| DoD 1, provisional contract and record schema | B/F: two methods, typed fields, absence, raw-wire rejection, version/conformance lockstep.                                                                                                                                                                                                                                                  |
| DoD 2, OTel names                             | B: verified source/version table and unmatched fields, without export.                                                                                                                                                                                                                                                                      |
| DoD 3, isolation                              | D/F: real OS sockets, private permissions, both-end credentials, unsafe paths, no network listener.                                                                                                                                                                                                                                         |
| DoD 4, launch and persistence                 | A/C/E/F: installed-lock comparison; safe non-hook setup; continuous pre-spawn handoff and parent death; contention and stalled storage on both OSes; approved measurements; bounded admission; recovery before issuance; first action; retry; spool; idle; serialized pre-launch off; read errors; accepted control stalls; each off abort. |
| DoD 5, privacy                                | C/E/F: independent opt-ins at every boundary and combined consent-change/replay without restored content.                                                                                                                                                                                                                                   |
| DoD 6, standalone conformance                 | D/F: production code, fake clients, destructive temporary targets, non-consuming fake feedback and absence.                                                                                                                                                                                                                                 |
| DoD 7, correlation                            | C/D: relay-issued IDs, explicit binding, closed-task late match, lifecycle-only liveness, retirement, unbound CLI.                                                                                                                                                                                                                          |
| DoD 8, fail-open and regressions              | D/E/F: action continuation, gap/pending/unknown distinctions, bounded work, no export, lint, race-enabled suite.                                                                                                                                                                                                                            |
| T1-GAPS 2                                     | C/D/F: required keys, every invalid key/task branch, isolation between live sessions.                                                                                                                                                                                                                                                       |
| T1-GAPS 4                                     | D/E/F: relay loss and record-write failure end to end through real code.                                                                                                                                                                                                                                                                    |
| T1-GAPS 5                                     | C/E/F: independent consent and redaction through real storage/replay paths.                                                                                                                                                                                                                                                                 |
| T1-GAPS 7                                     | C/F: separate fake per-Bot client processes share one store without crossing bindings.                                                                                                                                                                                                                                                      |

Completion check for F: trace every row to an actual result or a stated gap. Missing required evidence is not completion. Task 11 retains the broad architecture and release audit.

## File-Level Strategy

Paths here are repository-relative. Capture paths are proposed, not existing files. Create only those required by the selected implementation. This planning run changes only this execution plan.

| Path                                                              | Task-specific change                                                                                                                                          |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cli/internal/capture/protocol.go` and tests                      | Two typed methods, draft version, framing, outcomes, and fixed errors.                                                                                        |
| `cli/internal/capture/redaction.go` and tests                     | Independent content consent before all boundaries.                                                                                                            |
| `cli/internal/capture/correlation.go` and tests                   | Relay-only issuance, explicit binding, accepted calls, closure, retirement, and liveness.                                                                     |
| `cli/internal/capture/store.go` and tests                         | Selected storage integration, transactions, retry results, privacy restriction, and recovery.                                                                 |
| `cli/internal/capture/owner.go` and tests                         | One persistence worker, finite byte/count reservations, continued-work accounting, and readiness.                                                             |
| `cli/internal/capture/launch.go`, `lock.go`, and tests            | Existing-file claims, inherited owner descriptor, close-only handoff, bounded launch, and transition fence. Add OS-specific files only where the API differs. |
| `cli/internal/capture/paths.go`, `control.go`, and tests          | Private path checks, internal non-hook initialization/repair, explicit enabled/off state, fail-closed reads, and race-safe cleanup.                           |
| `cli/internal/capture/peer_darwin.go`, `peer_linux.go`, and tests | Peer UID checks at both ends.                                                                                                                                 |
| `cli/internal/capture/client.go`, `relay.go`, and tests           | Deadline-bound IPC, restricted control-readiness waits, no action-readiness wait, no network/export.                                                          |
| `cli/internal/capture/spool.go`, `lifecycle.go`, and tests        | Bounded publication/ingest, retry cleanup, idle, and serialized audit-stop-persist-off.                                                                       |
| `cli/internal/capture/conformance_test.go` and needed `testdata/` | Real process/socket/storage tests and sensitive sentinels. Reuse Go test helper processes.                                                                    |
| `cli/main.go`, `main_test.go`                                     | Minimal internal capture dispatch and construction guards. Preserve `serve`, recovery, and normal agent launch commands.                                      |
| `cli/internal/config/config.go`, `config_test.go`                 | Capture-specific validated configuration. Keep environment access here and existing modes independent.                                                        |
| `cli/go.mod`, `go.sum`                                            | Tool-managed dependency changes only for the selected storage/platform integration.                                                                           |
| `cli/docs/capture-contract.md`                                    | Task-specific wire, records, ownership, retry, privacy, approved profile, and source/version notes.                                                           |
| `cli/docs/architecture.md`                                        | Minimal factual update after implementation exists.                                                                                                           |

Do not change recovery storage, health telemetry, frontend, native adapters, installation, signing, service-manager files, or full MCP/feedback behavior for convenience. Tasks 5-11 retain those responsibilities. Do not add a classifier, judge, identity product, hold/resume, input rewrite, secrets, or remote code. ACT-73's Grok bridge is outside this task.

## Risks and Considerations

- The owner lock must precede spawn and remain continuously held by the inherited description. Path reopen, release/reacquire, or a parent-side explicit unlock breaks that guarantee. Phase 7 must prove the actual Darwin/Linux behavior.
- A stable transition fence is required because lifetime owner locking alone cannot serialize enabled checks and on/off admission. Do not replace or unlink a held coordination inode. No PID or time lease overrides a live lock.
- Safe initialization belongs to an explicit non-hook operation. Partially created state must fail closed, not trigger automatic hook repair or capture.
- Stalled control-file reads and lock-file opens may delay callers beyond their budget. This is the accepted TC4/UI2 limit. Record/spool open, recovery, and sync must remain in the bounded owner; its remaining work stays charged after the caller returns. No OS real-time guarantee is claimed.
- Ready means recovered storage, not merely a bound socket. A durable task response proves readiness at that point, not perpetual relay availability.
- A task ID request can time out after durable issuance. Only a same-ID retry recovers that result without another task. Pending work is not a usable task ID.
- Content filtering changes representation. Retry identity must not depend on that representation. Storage reclamation limits must not become unsupported physical-erasure claims.
- Accepted spool data has no age expiry. Capacity exhaustion rejects new work. Retention remains explicit and user-controlled.
- Permissions and peer UID checks do not isolate mutually hostile same-UID processes. Cooperative keys are not authentication.
- Off can fail after its audit or after relay service stops. Report the failed step, preserve prior facts, and perform no later step. Do not claim off or restart prevention prematurely.

## User Impact Assessment

| Choice                                                           | Concrete user effect                                                                                                                                                                  |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Relay-only durable issuance and restricted control wait          | A healthy new task has its real ID before its first action. Only task start and needed bootstrap incur readiness latency. The approved amount remains TBD until step A.               |
| No action-readiness wait                                         | Relay failure does not hold the underlying action. The record can have an explicit gap; the client does not invent a binding.                                                         |
| One bounded persistence owner and continuous pre-spawn file lock | A slow record store cannot create unlimited children or background persistence work. Full capacity rejects capture explicitly. Descriptor handoff avoids a release/reacquire gap.     |
| Explicit setup and fail-closed pre-launch off check              | A fresh hook after off starts no child and sends no event. Missing or unreadable state reports a capture gap and repair guidance without silently enabling capture.                   |
| Small control reads with the accepted stall exception            | A hung control-file read or lock-file open may delay the underlying action beyond the caller budget. This limitation is explicit; it does not permit caller-side record or spool I/O. |
| Pending/unknown separate from durable results                    | Users and adapters can distinguish uncertain capture from a saved record. Same-ID retry does not create another task.                                                                 |
| Metadata default and independent opt-ins                         | Prompt, command, and file content remain absent without matching consent. Stricter consent does not strand valid retries or restore removed content.                                  |
| Transactional-store preference                                   | Reduces custom recovery code around records and bindings. Dependency and measured memory costs still need step A verification.                                                        |
| Private local socket without export                              | Capture stays on the integration machine. This does not protect against other processes owned by the same OS user.                                                                    |
| Bounded spool without age expiry or eviction                     | Already accepted events survive capacity pressure. New rejected capture is visible rather than silently replacing old records.                                                        |
| Matched late completion and lifecycle-only liveness              | Late results stay attached to their original accepted call. Idle relay shutdown does not end the session. Retirement prevents new work without deleting history.                      |
| Audit, stop, then persist off                                    | Off succeeds only after all steps. Audit failure leaves capture on, as explicitly accepted. A later failure reports its actual state.                                                 |
| Non-consuming fake feedback and separate OS evidence             | Task 4 proves routing without claiming production judging or platform checks that did not run.                                                                                        |

## Blockers / Ambiguities

None. The regenerated brief resolves the selected task's dependencies and questions. Both decision iterations apply. Relay-only issuance with the approved kind of control wait removes the old independent-authority conflict. TC4/UI2 permit safe control reads and a pre-spawn file-lock claim; the plan no longer requires a kernel semaphore gate.

The numeric profile, user approval, and proof of safe initialization, continuous descriptor handoff, bounded work, and serialized off are Phase 7 step A gates. They have not run and PLAN: PASS does not imply they have. Complete them before dependent implementation. Missing required OS evidence prevents a later unqualified Task 4 completion claim, not this Phase 5 plan.

If step A finds that a protected guarantee cannot be met, name the exact requirement, evidence, smaller option's failure, and alternatives with their costs. Stop dependent work and escalate. Keep that engineering proof separate from approval of resource numbers. Do not replace continuous ownership with reacquisition, restore a second issuer, or change audit-stop-persist ordering.

Only this execution plan may change in this planning pass. Do not change product code, tests, other planning artifacts, tracker state, or git state.
