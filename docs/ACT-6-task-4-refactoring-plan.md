# Refactoring Recommendation - ACT-6 Task 4: Build the local capture relay and conformance contract

## Verdict

No refactoring needed.

This recommendation covers ACT-6 Task 4 and ACT-53 only. The brief, execution plan, test specification, and decisions file identify the same task. Both decision iterations apply. Preserve the six iteration 1 decisions, the TQ-4-8 disposition, and the TC3 engineering requirement. Iteration 2 TC4/UI2 permits safe private control reads and an existing-file non-blocking claim before launch. It accepts control-read and lock-file-open stalls but keeps record and spool persistence in the bounded relay owner.

The proposed `cli/internal/capture` package does not exist. Its protocol, ownership, records, correlation, redaction, transport, spool, and lifecycle are feature work. No existing-code cleanup must precede that work.

The inspected code already provides the required extension points:

- `cli/main.go` sends only explicit `serve` without extra arguments to `runHealth`. `dispatch` keeps recovery separate through `runLocal`. `startupDependencies` exposes health construction to tests. Add only the internal capture dispatch that the selected design needs.
- `cli/internal/config/config.go` selects parsing through `config.Load(mode)`. `Local` and `Health` validate different settings. Add capture-specific validation without replacing the existing configuration API.
- `cli/main_test.go` has `localStartupGuard`. It observes telemetry construction, HTTP startup, exporting-log use, and telemetry shutdown. Reuse this guard for the new dispatch branch.
- `cli/internal/recovery/recovery.go` has private-directory and file-sync code. These operations do not supply capture transactions, retry identity, bounded persistence ownership, or peer/path isolation. Do not turn recovery storage into capture storage.

Apply the shared conventions and code-design, workflow, testing, and verification guides. Apply `cli/AGENTS.md`, `cli/docs/conventions.md`, and the CLI lint configuration to eventual implementation.

References fetched: none. The local code and planning contracts are sufficient for this recommendation. It does not select or endorse a storage library or OS launch mechanism.

## Before Implementation

None. No behavior-preserving cleanup is required before Task 4.

Phase 7 step A remains a design, measurement, and approval gate. It is not a refactoring prerequisite or an unresolved Phase 5 question.

- Under TC1, select reversible engineering details and record each reason. Compare an eligible embedded transactional library with a custom append/replay design. Existing sync helpers do not establish a transaction system.
- Compare a pre-spawn file-lock claim first. Assess installed `gofrs/flock` for safe existing-file opens, descriptor handoff, and parent cleanup. A non-blocking lock call alone does not prove a safe open or continuous ownership. The plan proposes a small descriptor adapter over installed `x/sys/unix.Flock` with explicit inheritance. Prove its actual behavior on macOS and Linux before relying on it.
- Keep ownership continuous from the pre-spawn claim through child inheritance, storage access, shutdown, and final release. Release followed by child reacquisition does not qualify. Test parent death, contention, stalled record open/recovery, and finite capture-created child/helper counts. Remove the old kernel semaphore gate. Consider a fallback only after evidence shows a specific unmet requirement and records each alternative's complexity and recovery cost.
- Provision trusted private control and coordination objects through explicit non-hook setup under bounded ownership. Hooks may validate and open existing objects but never create or repair them. Missing, unsafe, or unreadable state must not enable capture. Add no public setup command or relay RPC.
- Measure real launch through readiness, including store open and recovery. Use many normal and loaded runs on both macOS and Linux. Record conditions, run counts, distributions, failures, recovered-data size, and resource peaks.
- Propose one resource/timing profile with measured readiness p99 plus a margin below applicable hook timeouts. Include overall caller wait, control readiness, feedback, startup/recovery/shutdown, idle, event size, memory, and spool limits. Derive internal count and byte limits from it. Launch, readiness, IPC, and persistence waits share the overall caller deadline. Only stalled control-file reads and lock-file opens have the accepted TC4/UI2 exception.
- Obtain user approval of that profile before dependent B-F implementation. No numeric budget is approved here. Task 1 fixture timings and capacities are observations, not defaults.
- Escalate changes to privacy, data loss, latency, binding, public configuration, or other visible behavior. If step A cannot satisfy the ownership and responsiveness requirements together, name the exact conflict and stop dependent work.

Do not restore Q1-Q8 approval bundles. Reversible engineering choices do not need separate user votes. Resource approval and changes to protected behavior still do.

## During Implementation

None as a separate refactoring step. Extend existing code only where the approved feature requires it. Keep new capture code in one package with files by responsibility unless step A establishes a concrete need for another boundary. Do not add packages or interfaces for possible future consumers.

Preserve the execution plan's A-F order and completion checks:

| Step                             | Required implementation boundary                                                                                                                                                        |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A. Design and resource approval  | Prove safe non-hook setup, continuous inherited ownership, bounded work, and serialized off checks. Measure both OSes and obtain profile approval before dependent work.                |
| B. Provisional contract          | Keep only `submit-event` and `get-feedback`. Carry bootstrap, task issuance, and lifecycle control as event variants. Change the provisional version and conformance fixtures together. |
| C. Records and correlation       | Keep privacy filtering, non-content retry identity, durable results, bindings, and issuance consistent across transactions and restart.                                                 |
| D. Transport and fake feedback   | Use private Unix sockets with both-end UID checks. Apply approved limits. Keep fake feedback deterministic and non-consuming, with explicit absence.                                    |
| E. Startup, spool, and lifecycle | Preserve restricted readiness waits, one storage owner, eligible spooling, idle liveness, and exact abort-on-failure off order.                                                         |
| F. Conformance and regressions   | Exercise production paths with fake clients and separate Bot processes. Report actual OS evidence and unavailable checks separately.                                                    |

Keep these constraints explicit in the new implementation:

1. The relay alone issues task IDs and bootstrap keys. It is the sole owner of record and spool storage. Claim the existing trusted owner lock before spawn and inherit its held descriptor in the child. Retain ownership through storage open, recovery, mutation, shutdown, and storage closure. Parent cleanup closes only its own copies without an explicit unlock. Clients use deadline-bound IPC and never open or sync record or spool storage.
2. Only task start and bootstrap without a native session ID may wait for readiness within the approved bound. A successful task result includes a durable open task and explicit binding. The immediate first healthy action therefore uses an already-ready relay. Normal action events never wait for readiness. Later relay failure or idle stop can still produce a gap.
3. Pending or unknown control acceptance is not a usable task result. On control timeout or relay failure, let the underlying action continue with an explicit capture gap and no guessed ID. Retry the original event ID to recover the relay-issued result. Do not restore the old independent-issuer/no-control-wait requirement.
4. TC2 bounds caller waiting for record/spool work and work that remains after timeout. Keep the persistence worker and byte/count reservations charged until work actually finishes or safe termination is established. Reject new work when capacity is full. A goroutine timeout or socket closure does not prove that file I/O stopped. TC4/UI2 accepts caller-budget overruns only for stalled control-file reads or lock-file opens, not for record/spool persistence.
5. Limit startup spooling to eligible pre-task metadata and failure events. Healthy first actions do not require a startup spool. An unissued event stays unbound or a gap. A spooled control event is not successful task issuance. Use the same owner, privacy, binding, and retry rules for direct and spooled submissions.
6. Accepted spool data has no age expiry or silent eviction. Full capacity rejects new work visibly. Remove an item only after confirmed durable ingest or its durable existing result. Report unreadable, publication, persistence, and cleanup failures honestly.
7. Redact before every queue, launch handoff, spool, record, diagnostic log, and send boundary. Keep independent prompt, command, and file consent. Under TC3, immutable non-content facts establish retry identity. Do not retain raw content or a content hash merely for retry comparison. A stricter policy must not create a permanent retry conflict or restore prohibited content.
8. Accept late completion only for an already accepted call on its original binding. Mark it late without reopening the task. Reject new submissions through retired keys and preserve accepted history. Use explicit lifecycle state for liveness. Idle relay stop does not end a session.
9. Before launch, enqueue, or event send, read persistent off through the trusted private control path. Serialize that check and admission with on/off transitions. After successful off, a fresh hook with no relay or cached state must start no child and enqueue or send no event. Missing, unsafe, malformed, unreadable, or failed control state never permits capture. Return disabled or a capture gap while preserving the underlying action. A stalled control read or lock-file open may delay that return under the accepted exception.
10. Permit hooks to read small private control files, perform the required safe path checks, and attempt non-blocking locks on existing trusted coordination files. Prohibit caller file creation, writes, fsync, record/spool opens, held-lock waits, and unbounded helpers. Keep initialization and repair in the explicit non-hook operation. The plan's transition fence and owner lock have different roles; retain a fixed acquisition order and stable coordination inodes.
11. Freeze spool ingestion and cleanup for the off transition. Perform exactly audit, stop relay service, then persist off. Abort at the first failure, name that step, and attempt no later step. Audit failure leaves capture on. Keep spool items unchanged during the transition and while off. Retain one bounded non-serving shutdown owner through the final control write and cleanup. Explicit on uses the same serialization and clears disablement durably before admitting capture. Do not introduce another storage owner or reverse the sequence.

Add test controls only when a required behavior cannot be exercised through the real API or process boundary. Keep them local to the capture implementation:

- Use a constructor-injected operation or a small consumer-defined interface only for the specific write/sync, publication, response, or launch handoff boundary that needs a controlled hold or failure. Keep the real store and relay beneath the control. Do not add a general filesystem or repository abstraction.
- Use an injected clock where deadline or idle behavior needs deterministic control. Use channels, pipes, and barriers to hold actual operations past caller cancellation and observe their later completion. Do not make fake file I/O cancel automatically.
- Inject only the deterministic feedback producer needed by `get-feedback`. Recheck liveness and binding at delivery. Add no production feedback queue or consumption system.
- Observe sanitized values at actual boundaries when final-record inspection cannot prove privacy. Do not duplicate the relay or storage algorithm in test helpers.

These controls support feature tests. They do not justify extracting unrelated recovery or health code, replacing existing APIs, or building a test framework. Safe initialization, fail-closed control checks, lock inheritance, and on/off serialization add required behavior. They are not behavior-preserving refactors.

## Out of Scope

- A generic command dispatcher, configuration framework, dependency registry, event bus, or adapter registry. The current `dispatch`, `config.Load`, and explicit dependency parameters can support this task.
- Shared recovery/capture storage, generic filesystem utilities, or a broad recovery refactor. Similar file operations do not imply the same durability, privacy, or ownership contract.
- Multiple production stores, a custom transaction framework without an eligibility reason, or a general storage benchmark project. Keep the step A comparison bounded.
- A second kernel ownership system without a demonstrated unmet requirement, a generic process supervisor, or persistent service-manager setup. Complete the existing-file lock comparison and inherited-ownership proof first.
- Broad test rewrites, moved test files, lint-policy changes, or cleanup of unrelated documentation. A small factual update to `cli/docs/architecture.md` belongs only after the capture implementation exists.
- Native adapters, real MCP registration, production feedback semantics, user-facing lifecycle commands, installation, signing, and release audit work. Preserve the later task owners.
- Classification, judging, semantic task inference, an authentication product, session hold/resume, input rewrite, export, or a network listener. Preserve normal agent launch commands and local-only capture.

## Impact on Existing Tests

Retain the existing tests. This recommendation requires no test deletion, relocation, or general rewrite.

Extend `cli/main_test.go` for internal capture dispatch. Reuse `localStartupGuard` and require all four health counters to remain idle, including with valid health credentials. Preserve empty-argument and invalid-command results, rejection of extra `serve` arguments, explicit health validation, recovery output, recovery storage, and exit behavior.

Extend `cli/internal/config/config_test.go` for the selected capture mode. Preserve `TestLoadLocalIgnoresHealthSettings` and `TestLoadHealthIgnoresLocalStorage`. Add cross-mode cases so invalid capture settings cannot break recovery or health, and invalid health settings cannot break capture. Keep raw environment parsing in `config.Load`. Use the approved production limits when checking their wiring; fixture values are not defaults.

The new capture tests are feature tests. Follow G1-G15 in `docs/ACT-6-task-4-test-spec.md`, especially:

- G1, G4, and G5 prove the step A gate, healthy bootstrap/task/first-action order, no normal-action readiness wait, and finite work after caller timeout. Use independent lock contenders to prove continuous exclusion through child handoff, parent death, stalled storage, and final release on both OSes. Review close-only parent cleanup with those process tests. A mocked call sequence or release/reacquire result is insufficient.
- G3, G6, and G7 cover lost response or spool cleanup, stricter consent, restart, and same-ID replay together. Require one logical record, the original result, successful spool disposition, and no restored prohibited content.
- G8-G10 preserve invalid-binding rejection, shared-store isolation, accepted-call late completion, lifecycle-only liveness, retirement, and non-consuming fake feedback.
- G11 independently fails each off step. Assert no later operation, truthful off status, and unchanged spool. Test a fresh hook after successful off with no relay or cached state. Require zero children, queue insertions, event sends, new spool items, ingest, and capture. Race on/off with launch and admission.
- G12-G14 cover real sockets and paths, continued underlying actions, construction guards, and existing-mode regressions. T1-GAPS 2, 4, 5, and 7 still require production-code evidence, including separate fake per-Bot client processes sharing one real store.
- G15 covers non-hook initialization, interrupted setup, repair, failed/unreadable off state, and allowed control reads and existing-file claims. Observe forbidden caller operations rather than relying on final file equality. Hold control reads and lock-file opens past the caller budget in separate cases, then release them and check the result. These accepted delays do not relax G5/G7's record/spool wait and ownership checks.

Use the checks defined in `cli/Taskfile.yml` during implementation:

```sh
go -C /Users/b-mendoza/.t3/worktrees/bedrock/t3-827433c0-3c034ab667aa6201/cli tool task lint
go -C /Users/b-mendoza/.t3/worktrees/bedrock/t3-827433c0-3c034ab667aa6201/cli tool task test
```

Run lint after substantive code changes and the race-enabled suite for final verification. No product tests, lint, timing measurements, or OS experiments ran for this plan-only recommendation.

Report actual macOS/Linux checks separately from injected UID failures and live different-UID checks. A cross-compile is not a runtime check. Fresh-process persistence is not an actual reboot. Absence of service files is not a Background Items observation. Do not add those observations as new prerequisites, or use substitutes to claim missing required evidence.

## Blockers / Ambiguities

None prevents this recommendation or Phase 5 planning completion.

Phase 7 step A must still prove safe non-hook initialization, continuous inherited ownership, finite launch/persistence work, and serialized pre-launch off checks. It must obtain approval for the measured resource profile. These gates have not run. No resource number, storage library, or visible-behavior change gains approval from this verdict. Lock mechanics remain an engineering choice subject to those proofs. Dependent B-F implementation must wait for the step A approval.

The accepted control-read and lock-file-open stall limit is not an unresolved blocker. Read failure never permits capture. This exception does not permit caller-side record/spool persistence or a held-lock wait.

If feasibility fails, report the exact unmet requirement and evidence before selecting a fallback. State each alternative's complexity and recovery cost. Do not add an issuer, unbounded helpers, caller-side persistence, or a new service to avoid that proof. If a required OS check is unavailable, record the missing evidence and do not claim unqualified Task 4 completion.

This run replaces only this refactoring recommendation. It changes no product code, tests, configuration, other planning artifact, tracker state, or git state. Keep this artifact unstaged and uncommitted. Do not execute git operations as part of this recommendation.
