CRITIQUE: PASS
Ticket: ACT-6 | Mode: critique | Task: 4
Artifact: docs/ACT-6-task-4-critique.md

## Critique Report

### Artifacts Reviewed

- `MAIN_PLAN_FILE`: `docs/ACT-6-tasks.md`, including Task 4, the later task owners, and the Decisions Log.
- `ARTIFACTS`:
  - `docs/ACT-6-task-4-brief.md`
  - `docs/ACT-6-task-4-execution-plan.md`
  - `docs/ACT-6-task-4-test-spec.md`
  - `docs/ACT-6-task-4-refactoring-plan.md`
- Iteration: 3, the final allowed iteration. This report replaces the iteration 2 critique.
- Prior decisions: Read both iterations of `docs/ACT-6-task-4-decisions.md`. Judge their substance, not their IDs. Do not reopen the accepted control-file stall limit, relay-only persistence, restricted readiness wait, or off order.
- Local evidence: Product decisions, relevant planned-design and architecture sections, shared conventions and code-design/testing/verification guides, CLI guide and conventions, manifests, lint and test configuration, dispatch/configuration code, representative tests, recovery persistence, and installed lock-library source.
- Current external evidence: Retrieved official Go `os/exec` and pinned `gofrs/flock` v0.13.1 documentation on 2026-11-09. Both reads succeeded. No helper was dispatched.
- Scope: No product test, benchmark, lock-handoff experiment, or OS fault experiment ran. Only this critique file was written. No source, other planning artifact, tracker, or git state was changed.

### Codebase Verification

| Check                      | Finding                                                                                                                                                                                                                                                                                                                                      |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Package manager            | Go modules. `cli/go.mod:1-20` declares the module and direct dependencies.                                                                                                                                                                                                                                                                   |
| Runtime                    | `cli/go.mod:3` declares Go 1.27.3. The review environment is Darwin. This does not prove relay behavior on either supported OS.                                                                                                                                                                                                              |
| Framework                  | Standard-library command dispatch and HTTP. Only explicit `serve` enters health startup at `cli/main.go:73-100`. The proposed relay must remain separate.                                                                                                                                                                                    |
| Test framework             | Go `testing` and `testify/require`, as shown at `cli/main_test.go:3-25`. The configured suite uses `go test -race -cover ./...` at `cli/Taskfile.yml:26-29`.                                                                                                                                                                                 |
| Key dependencies           | UUID support is direct. `gofrs/flock` v0.13.1 and `x/sys` v0.49.0 are indirect at `cli/go.mod:159` and `:335`. No embedded capture store is selected or implemented.                                                                                                                                                                         |
| Existing patterns          | `config.Load(mode)` isolates local and health settings at `cli/internal/config/config.go:41-74`. Recovery performs ordinary file writes and syncs at `cli/internal/recovery/recovery.go:118-147`. Those operations are not a capture transaction or a cancellable storage service.                                                           |
| Installed lock             | `/Users/b-mendoza/go/pkg/mod/github.com/gofrs/flock@v0.13.1/flock.go:62-84` defaults to file creation. `:95-100` makes `Close` call `Unlock`. `flock_unix.go:149-160` opens the file before the non-blocking lock attempt; `:104-110` explicitly unlocks before closing. These facts support the plan's narrow descriptor-based alternative. |
| Feature boundary           | `cli/internal/capture` does not exist. Setup, relay ownership, capture records, and their conformance tests are proposed feature work, not existing behavior.                                                                                                                                                                                |
| Verification configuration | `cli/.golangci.yml` defines the lint checks. Backend CI selects Ubuntu at `.github/workflows/backend-checks.yaml:30` and runs the test task at `:95`. Neither configuration proves future runtime conformance.                                                                                                                               |

Current source findings:

- Official [Go `os/exec` documentation](https://pkg.go.dev/os/exec) says `ExtraFiles` specifies "additional open files to be inherited by the new process" and maps entry `i` to descriptor `3+i`. It also requires `Wait` after a successful `Start` to release associated resources. It does not promise flock inheritance or correct parent-side unlock behavior. The plan correctly leaves those application guarantees to the separate Darwin/Linux proof cases.
- Official [`gofrs/flock` v0.13.1 documentation](https://pkg.go.dev/github.com/gofrs/flock@v0.13.1) says "The actual file lock is non-blocking" and "Close is equivalent to calling Unlock." Its documented API does not expose an inherited file descriptor. The installed source confirms the specific gaps that the proposed adapter addresses.
- No material evidence conflict remains. Neither source establishes that the proposed implementation already works. Storage-library eligibility and OTel field mapping remain explicit execution checks, not verified technology selections in this review.

### Technology Critique Items

| Item ID | Severity | Decision made | Source artifact | Alternatives | Why this matters |
| ------- | -------- | ------------- | --------------- | ------------ | ---------------- |

No unresolved technology critique items remain. No new defect was found that would direct Phase 7 to implement wrong or unsafe behavior, or make a Task 4 completion item unachievable.

### User Impact Critique Items

| Item ID | Severity | Implementation decision | User-facing consequence | Problem-framing link |
| ------- | -------- | ----------------------- | ----------------------- | -------------------- |

No unresolved user-impact critique items remain. In particular, the setup prerequisite does not require a new user command in this plan, and missing setup does not return silent capture success.

### Items Not Raised

#### Prior decisions are applied

| Decision                    | Verified application                                                                                                                                                                                                                                                                                                                                                                                                                  |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Task-scoped TC1             | Reversible details remain with the implementer. The plan compares a transactional library with custom storage and requires reasons for the choice. Resource budgets and protected behavior changes still require approval. See execution plan `:43-59` and `:130-147`.                                                                                                                                                                |
| Task-scoped TC2             | One bounded owner performs record/spool persistence. Outstanding work stays charged after caller timeout. Pending or unknown does not mean durable. Full capacity rejects new work with an explicit gap. See execution plan `:100-111`, `:160-169`, and test specification `:83-103`.                                                                                                                                                 |
| Amended UI1                 | Only task start and bootstrap without native identity may wait for readiness. Recovery and durable binding precede usable issuance. Normal actions never wait for readiness. Reply-loss retries retain the event ID. See execution plan `:113-128` and test specification `:69-81`.                                                                                                                                                   |
| TQ-4-2                      | Step A measures real startup/recovery on both OSes under normal and loaded conditions. It proposes p99 plus margin and requires approval before dependent implementation. Accepted spool data has no age expiry or silent eviction. See execution plan `:130-147`, `:238-240`, and test specification G1/G7.                                                                                                                          |
| TQ-4-5                      | Late completion must match an accepted call on its original binding. Retired keys reject new submissions. Liveness comes from explicit lifecycle state, not elapsed time or relay uptime. See execution plan `:195-212` and test specification G8-G10.                                                                                                                                                                                |
| TQ-4-6                      | The order remains audit, stop service, then persist off. Failure aborts later steps. A bounded non-serving owner completes the final write; the caller does not take over persistence. Spool contents remain unchanged during off. See execution plan `:242-254` and test specification `:170-187`.                                                                                                                                   |
| TQ-4-8                      | Feedback remains deterministic, non-consuming test support with explicit absence. Production feedback stays in Task 8. Real OS evidence is distinct from injected checks and unavailable evidence. See execution plan `:216-226`, `:260-266`, and test specification G10/G14.                                                                                                                                                         |
| TC3 engineering requirement | Retry identity uses immutable non-content facts. The combined lost-reply/cleanup, stricter-consent, restart, and replay test is explicit. No raw-content equality or retained content hash is required. See execution plan `:183-193` and test specification `:52-67`.                                                                                                                                                                |
| TC4                         | The semaphore gate is removed. The installed lock comparison identifies concrete API gaps before proposing a small adapter over the existing `x/sys` dependency. Ownership must remain continuous through child handoff, parent death, storage work, and shutdown. Parent cleanup must close without unlocking. See execution plan `:61-111` and test specification G5. This is a required proof, not a claim that the proof has run. |
| UI2                         | Hooks check persistent off before launch, enqueue, or send. The check and admission serialize with on/off. Failed, missing, unsafe, or unreadable state never permits capture. Fresh-process off tests require zero child starts, sends, and queue insertions. See execution plan `:230-258` and test specification G11/G15.                                                                                                          |

The permitted hook work is consistent across the artifacts. It is limited to private control reads, required path checks, and non-blocking existing-file lock attempts. Hooks may not create or write files, fsync, open record/spool storage, wait for held locks, or start unbounded helpers. Control-read and lock-open stalls remain the accepted exception to the caller budget. Record/spool stalls do not gain that exception. See brief `:25-30`, execution plan `:63-88`, test specification `:221-235`, and refactoring plan `:54-66`.

#### Explicit setup does not contradict lazy start or task ownership

- The new operation provisions private control and coordination objects; it does not install or run a persistent service. A later eligible hook still starts the relay lazily. One-time setup already belongs to the product model at `docs/ACT-6-tasks.md:90` and `:395-433`, and `docs/product-decisions.md:74-80`. Plan-wide TC9 at `docs/ACT-6-tasks.md:1236` selects lazy relay startup, not a prohibition on provisioning files during that existing setup.
- Task 4 supplies an internal operation and its tests. It does not add a public setup command, native registration, or a terminal-only workflow. See execution plan `:80-88` and test specification G15.1-G15.3 at `:227-229`. Fake clients can call this operation to create their own fixtures. They do not need Task 7's installer or Task 6's public commands. This preserves standalone completion under plan-wide TC11 at `docs/ACT-6-tasks.md:1237` and Task 4's dependency rationale at `:317`.
- Task 7 remains the owner of installation/setup/removal and calls the lower-level operations. Task 6 remains the owner of public lifecycle and audit commands. The execution plan explicitly preserves those boundaries at `:82`, `:242-252`, and `:317`. The current main-plan responsibilities at `docs/ACT-6-tasks.md:369-375` and `:407-413` allow that split. Nothing requires a second setup action by the user after normal installation.
- A user who has never completed setup gets no capture, but this is not specified as silent success. Execution plan `:88` requires `capture unavailable` and setup/repair guidance. `:230` requires a capture gap for missing or failed control state. Test specification G15.3 at `:229` checks that result and continued underlying action, with no child, queue insertion, or send. Task 4 proves the client result. Later public commands and adapters must expose it; their final user presentation is not delivered by this task.
- Preserving an existing off value during repair is explicit at execution plan `:88` and test specification `:228`. Setup cannot silently substitute for `on`. No initial enabled default is inferred from an absent file.
- Therefore, no HIGH item is justified merely because an internal setup operation exists. Raising one would conflate the already planned one-time installation with relay startup, or require later public integration before Task 4 could finish.

#### Complexity and artifact consistency

- The owner lock and transition fence have different necessary roles. The first excludes competing relay/storage owners for the whole lifetime. The second permits concurrent enabled checks and excludes them during on/off/setup. Execution plan `:90` states why one lifetime-exclusive lock cannot also admit those readers. This does not recreate the rejected independent semaphore ownership system.
- The descriptor adapter addresses verified limits in the installed wrapper. It does not add a general process supervisor, new lock dependency, reflection, or a library fork. Its remaining OS proof belongs to step A. No simpler verified substitute was found that preserves the accepted handoff contract.
- The spool remains an approved requirement, not a new queue added by this re-plan. The plan narrows its use, shares the bounded persistence owner, and permits a gap when no owner can accept an event. It does not require a second persistence worker or promise that a blocked store still writes a spool. See execution plan `:109`, `:128`, and `:236-240`. Do not reopen caller-side spooling or remove the approved spool merely to simplify the plan.
- All four artifacts agree on A-F ordering, internal setup, the permitted control-file work, continuous ownership, restricted readiness waits, relay-only issuance/persistence, exact off order, and fake-client completion. The refactoring recommendation does not require cleanup before feature work.
- Some brief/main-plan notes still describe regeneration as pending. The supplied execution, test, and refactoring artifacts already contain TC4/UI2. That stale preparation status does not change the executable requirements or justify another user decision. It can be reconciled in the owning workflow update, outside this review's mutation scope.
- Keep actual reboot and macOS Background Items observations separate from fresh-process and no-service-file checks. Do not add them as new Task 4 prerequisites. The already required Darwin/Linux conformance and ownership evidence must still be obtained.

### Summary

- Problem-framing items: 0.
- Technology critique items: 0.
- User-impact items: 0.
- Severity counts: HIGH=0, MEDIUM=0, LOW=0.
- HIGH-or-higher items: None.
- Both decision iterations are applied in substance. Explicit internal setup preserves lazy startup, fake-client completion, later task ownership, and visible failure results for uninitialized capture.
- Phase 7 step A must still prove the mechanism, measure the resource profile, and obtain user approval before dependent implementation. No runtime result or numeric budget is approved by this critique.
- `CRITIQUE: PASS` means the review completed with the required inputs and current evidence. It is not an implementation-verification result.
