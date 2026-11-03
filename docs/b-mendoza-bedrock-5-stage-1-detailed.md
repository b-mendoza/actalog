# b-mendoza-bedrock-5 - Detailed Task Plan

> Source: docs/b-mendoza-bedrock-5.md Generated on: 2026-11-03 00:39 UTC
> Re-plan source: approved Phase 3 Decisions Log in docs/b-mendoza-bedrock-5-tasks.md

## Issue Summary

Build local git snapshot and rollback with an unsigned operation log and results that agents can act on. Capture tracked files, non-ignored untracked files, and the ignored paths selected by YAML defaults or a per-snapshot CLI replacement list. Prove recovery in a supported disposable repository, then deliver tests, architecture references, README steps, and a scripted terminal demo. Use one PR per task on stacked branches, and complete Task H before starting local Postgres work without waiting for a merge to `main`. The user records the video, and this plan authorizes no commit, push, PR, or other publication.

## Problem Framing

### End User

The issue names teams that run coding agents. The direct callers of this slice are developers and agents that run snapshot and rollback commands against a local test repository. The Postgres extension serves the same developer in a disposable database.

### Underlying Need

Inference: the developer needs a known recovery point before a destructive action. The recovery must preserve uncommitted work, not only committed history. The developer also needs evidence that the restore succeeded and a local record of the operation.

### Proposed Solution

Add a snapshot package under `cli/internal/`. Store git snapshot records under `.git/bedrock/`. Provide local snapshot and rollback commands, with explicit tests for destructive changes, unknown IDs, and repeat rollback. Write completed operations to a local append-only log and log failed attempts on a best-effort basis. Hold a lock across the state change and append. Report what took effect and the next safe action, including when an append fails after a state change. After the git slice is complete, use a local Postgres fixture to prove recovery after `DROP TABLE`.

### Solution-Problem Fit

The git tests directly prove recovery of the state that a normal checkout cannot fully preserve. The database test proves a separate, local restore path. Neither test proves recovery of a production database, automatic interception, or recovery after the snapshot store is deleted. The slice has no signed record and no approval control. It must not claim those features as implemented.

### Alternative Approaches Not Explored

The issue lists hidden refs, `git stash create`, and a worktree copy as git options. The approved TQ-1-1 decision requires Task A to evaluate private git objects retained by hidden refs first, then compare a private-copy method. No candidate may change the shared stash stack. Stop and report the gap if neither method meets CQ1, CQ1a, and CQ2. The issue lists `pg_dump` and a template database copy for Postgres. Task I chooses one, not both. Inference: committed-history recovery alone would be simpler, but it would not meet the index and untracked-file requirements. Provider branches and a general target-plugin system are outside this slice.

### Evidence Basis

The issue supplies executable acceptance examples, but `## Acceptance Criteria` and `## Comments` contain no separate requirements. It says the undo engine is design only. A read of `cli/main.go`, `cli/internal/`, and `cli/Taskfile.yml` confirms that the local code has an HTTP health service and telemetry, but no snapshot or rollback implementation. The issue does not supply interview evidence that this approach solves a customer incident. Customer interviews remain excluded by the user's scope decision.

The snapshot's frontend status is older than this checkout. `frontend/src/routes/index.tsx` and the landing modules contain the public landing implementation. Its current flow and security copy mark the undo features as planned. `README.md` does not exist at the repository root. It is a proposed new file, not a file to update in place.

## Assumptions and Constraints

1. The authoritative requirements source is `docs/b-mendoza-bedrock-5.md`. The user's pre-planning scope decisions and the approved Phase 3 Decisions Log in `docs/b-mendoza-bedrock-5-tasks.md` apply to this re-plan. Local code determines implementation facts when the snapshot is older.
2. Complete the git work in Tasks A through H first. Tasks I through K are planned work, not an automatic time-based omission. Every Postgres task depends on Task H and its complete git gate. Ask the user before deferring Postgres.
3. Current-Child-Issue Mode is not active. The issue calls itself the main tracking issue. Its metadata does not identify it as child work. The snapshot lists no child issues or linked issues.
4. Scope is local git and one local Postgres test database. Keep the first slice small. State its supported repository forms and filesystem behavior before implementation. Windows and hosted use remain excluded.
5. Git snapshot metadata stays under `.git/bedrock/`, as the concrete git checklist requires. The open question about a user-level store does not override that requirement. Task A must define how this path relates to the supported repository form.
6. Proposed new package paths and new script names below are planning choices. They do not exist yet. Keep snapshot and rollback use cases explicit. Do not introduce a general engine, plugin registry, or shared application wrapper for future targets.
7. Apply CQ1 and CQ1a. Capture tracked files, non-ignored untracked files, and a defined set of ignored paths. A small dedicated YAML config file supplies the default ignored-path list. A repeatable per-snapshot CLI flag replaces that list for the run; it does not merge with it. Without the flag, use the config list. With neither source, capture no ignored paths. Rollback leaves other ignored paths unchanged. This is not a full filesystem backup. Captured paths can contain secrets kept in local private git objects for the snapshot lifetime. Resolve the config name and location in DQ-1-a before Task A.
8. Apply CQ3. Log completed operations and, on a best-effort basis, failed attempts. If a state change succeeds but its append fails, return an error that says the change took effect and retain the snapshot. Reject overlapping commands with a lock held across the state change and append. Every success or failure states what took effect, snapshot and operation IDs, the failure cause, and the next safe command or recovery action. The log is unsigned and locally editable. Make no tamper-evidence or crash-atomic claim. Task E defers the output mode and schema to DQ-5-a; it does not defer these result requirements.
9. Local snapshot commands must not require the HTTP server, a PostHog token, or a network service. Preserve the existing no-argument HTTP entry point. Read any new environment values only through `cli/internal/config/config.go` and `config.Load()`.
10. Apply CQ2. Support one ordinary non-bare repository with existing commits and no concurrent writer. Reject linked worktrees, submodules, in-progress Git operations, and unsupported index forms before any change. Preserve HEAD, branch, index, work tree, included untracked and ignored state, executable modes, and symlinks. Make no promise for ownership, timestamps, ACLs, or extended attributes. Never rewrite unrelated refs. Run destructive verification only in generated temporary repositories and a generated local database. Do not run the demo in the developer's checkout or put real code, secrets, database credentials, or dumps in committed fixtures.
11. Backend lint and test commands come from `cli/Taskfile.yml`. Frontend commands come from `frontend/package.json`. A missing tool or fixture must cause a visible failure in the check that requires it, not a hidden test skip. This planning run does not execute tests or CI.
12. Deliver application code, tests, `docs/architecture.md`, `cli/docs/architecture.md`, root README demo steps, and a scripted terminal demo. The user records the video. Keep current architecture references accurate in each code change rather than waiting for the last documentation task.
13. Exclude customer interviews, license choice, repository/module/binary renaming from `bedrock` to Actalog, YC application text, and alignment of `archive/docs/ARCHITECTURE.md`. Preserve Actalog as the public name without changing the existing code names.
14. Exclude every item under the issue's `Out of scope for now`: MCP proxy, harness hooks, `bedrock run`, policy file, approval queue, signed log, verify command, Neon, Supabase, S3, R2, timeline UI, payment interception, hosted service, Windows, and enterprise SSO. CQ1a adds one exception: the dedicated ignored-path YAML config file and its per-snapshot CLI override. This exception does not add the planned policy system.
15. The broader product direction remains context only for this slice. Do not implement agent identity, delegation, grants, credential brokering, payment controls, or revocation. Do not add encryption or retention features merely because the landing describes them as plans.
16. Apply revised TC1. Use one PR per task on stacked branches. Base each task branch after Task A on the previous task's branch. While that branch is unmerged, use it as the PR base. The next task need not wait for the previous PR to merge to `main`. Merge the stack to `main` in order. The completed Task H branch and PR close the git gate before Task I; a merge to `main` is not required. The issue's deadlines do not weaken checks. This plan does not authorize commits, pushes, PR creation, deployment, or tracker writes.

## Cross-Cutting Open Questions

None. CQ1, CQ1a, CQ2, and CQ3 are approved constraints. The five deferred questions remain only in their assigned task fields.

## Tasks

### Task A: Define the git recovery contract and snapshot method

**Objective:** Choose the smallest git method that preserves the required state. Record its behavior and limits before implementation.

**Relevant requirements and context:** The git checklist requires a method paragraph and a record with ID, repository path, time, HEAD, branch, and state ref. HEAD, the index, and the work tree can differ. A single commit of the work tree does not by itself describe every required state. The existing Go service has no snapshot contract.

- Traces to: Description / `Git snapshot and rollback`, method, package, record, capture, restore, and local JSON checklist items; Description / `Open questions`, git method, ignored files, and record location; scope decisions 1 and 2; approved Decisions Log / TQ-1-1, CQ1, CQ1a, CQ2, CQ3, and deferred DQ-1-a.

**Questions to answer before starting:** DQ-1-a. What are the name and location of the YAML config file for the ignored-path list? What is its relationship to the planned `bedrock.yaml` policy file? This answer defines the config boundary; do not assume a name or add policy behavior. [DEFERRED: ask before Task 1 execution.] TQ-1-1 is confirmed. Evaluate private git objects retained by hidden refs first, compare a private-copy method, and record a one-paragraph choice that meets CQ1, CQ1a, and CQ2. No candidate may change the shared stash stack. If none meets the contract, stop Task A and report the gap.

**Implementation notes:** Follow TQ-1-1's evaluation order without changing the shared stash stack. Define separate saved index and work-tree states. Capture tracked files, non-ignored untracked files, and only the selected ignored paths. Keep excluded ignored paths unchanged on rollback. Define the YAML default list and repeatable CLI replacement behavior under CQ1a, using DQ-1-a's answer. Retain the effective path set with each snapshot so later config changes cannot change its recovery scope. State that this is not a full filesystem backup and that captured secrets remain in local private git objects for the snapshot lifetime. Apply CQ2's ordinary-repository boundary, pre-change rejections, preserved modes and symlinks, and unrelated-ref protection. Define the repository lookup used by `Rollback(id)` so a new process can find the intended local store. Define how IDs and stored paths cannot select files or refs outside that store. Define CQ3's result fields for agents, including unavailable snapshot IDs before capture has produced one. Do not invent an ID for a snapshot that does not exist. Specify required Git availability and no-change validation errors. Keep the one-paragraph method choice with the backend reference and mark it as planned until implemented. If neither candidate meets CQ1, CQ1a, and CQ2, stop and report the gap.

**Definition of done:**

- [ ] A reviewable paragraph chooses one method and explains why the other candidates do not better meet this slice.
- [ ] The record fields include all six fields from the issue and any extra state references needed to retain the index and untracked data.
- [ ] The contract distinguishes HEAD, the saved branch ref, index state, tracked work-tree state, untracked files, and ignored files.
- [ ] The contract defines CQ2's supported repository, pre-change rejections, preserved executable modes and symlinks, excluded filesystem metadata, and protection of unrelated refs.
- [ ] The contract defines local record lookup, required no-change errors, and the per-snapshot path set that controls later recovery.
- [ ] DQ-1-a has an explicit answer. The YAML default list and repeatable CLI replacement behavior meet CQ1a without adding policy behavior.
- [ ] The documented boundary states that this is not a full filesystem backup and that captured secrets remain in local private git objects for the snapshot lifetime.
- [ ] The chosen method meets CQ1, CQ1a, and CQ2. No candidate changes the shared stash stack. If none fits, Task A stops with a reported gap.
- [ ] CQ3's result fields and overlap rejection are part of the contract. Any remaining uncertainty stays explicit.

**Likely files / artifacts affected:** `cli/docs/architecture.md`; proposed types in `cli/internal/snapshot/` during the following implementation task. Read `cli/main.go`, `cli/internal/config/config.go`, and `cli/Taskfile.yml` as context only in this task.

### Task B: Capture and persist git snapshots

**Objective:** Implement `Snapshot(repoPath)` for the approved repository boundary. Return an ID only when the snapshot data and record are usable by a later process.

**Relevant requirements and context:** The snapshot must preserve the saved HEAD, branch, index, work tree, non-ignored untracked files, and selected ignored paths under CQ1 and CQ2. CQ1a defines YAML defaults and a replacing CLI list. Records live under `.git/bedrock/`. This task depends on Task A. The issue needs local persistence, not an in-memory demo.

- Traces to: Description / `Git snapshot and rollback`, snapshot package, snapshot record, `Snapshot(repoPath)`, local JSON records, and temporary-repository capture test; approved Decisions Log / CQ1, CQ1a, CQ2, and deferred DQ-2-1.

**Questions to answer before starting:** DQ-2-1. Which failure-safe publication order fits Task A's chosen objects and JSON records? If an intermediate write fails, specify which incomplete private artifacts can remain and how callers avoid treating them as a valid snapshot. Publishing private state before the validated record remains a proposal, not a decision. [DEFERRED: ask before Task 2 execution.]

**Implementation notes:** Use concrete Go types for persisted records. Reject CQ2's unsupported repository forms and states before any change. Capture tracked files, non-ignored untracked files, and the selected ignored paths. Persist the effective ignored-path set for later rollback. Apply the config default list unless the per-snapshot CLI list replaces it; with neither source, capture no ignored paths. Keep excluded ignored paths unchanged. Keep temporary state separate from the user's real index. Use explicit process arguments and bounded process lifetimes. Do not follow a captured symlink outside the supported tree to read file contents. Keep private snapshot storage out of the snapshot itself. Preserve old records and avoid ID collisions. Reject overlapping operations according to the approved contract. Update the architecture references with the implemented capture behavior and its limits.

**Definition of done:**

- [ ] A temporary repository with distinct committed, staged, unstaged, non-ignored untracked, and selected ignored content produces a durable snapshot record with the required fields and effective ignored-path set.
- [ ] A fresh instance or process can read the stored record and all referenced snapshot data.
- [ ] Capture leaves the user-visible HEAD, branch, index, work tree, and stash unchanged.
- [ ] Tests cover CQ2's pre-change rejections, invalid input, failed storage writes, and capture of selected ignored paths without capture of excluded ignored paths. Tests use synthetic secrets only.
- [ ] Captured executable modes and symlinks match the source. Capture does not follow symlinks to read outside files.
- [ ] Incomplete capture does not return a usable success ID or replace an older valid snapshot.
- [ ] Backend lint and affected tests pass. `docs/architecture.md` and `cli/docs/architecture.md` match the implemented capture code.

**Likely files / artifacts affected:** Proposed `cli/internal/snapshot/` capture, record, and test files; `docs/architecture.md`; `cli/docs/architecture.md`.

### Task C: Restore the saved git state

**Objective:** Implement `Rollback(id)` against durable local snapshots. Restore every state component in Task A's contract without changing unrelated repositories or refs.

**Relevant requirements and context:** Under CQ1 and CQ2, rollback must restore HEAD, the saved branch, index, work tree, non-ignored untracked files, and the ignored paths selected at capture. Preserve executable modes and symlinks, leave other ignored paths unchanged, and never rewrite unrelated refs. Unknown IDs must change nothing. Repeating rollback must produce the same restored repository state. This task depends on Tasks A and B.

- Traces to: Description / `Git snapshot and rollback`, `Rollback(id)`, destructive reset test, unknown-ID test, and repeat-rollback test; approved Decisions Log / CQ1, CQ2, CQ3, and deferred DQ-3-1.

**Questions to answer before starting:** DQ-3-1. Which restore steps can fail after another step changes the repository? Define the observable failure result and retained recovery data for that case. Use CQ2's approved boundary; do not add broader branch or repository support as a fallback. An explicit partial-restore error with retained snapshot data remains a proposal for the detailed result, not a resolved answer. CQ3 already requires the result to state what took effect and the next safe action. [DEFERRED: ask before Task 3 execution.]

**Implementation notes:** Resolve and validate the full record and its referenced state before changing user data. Reject linked worktrees, submodules, in-progress Git operations, and unsupported index forms before any change. Restore against the snapshot's saved path set, not the current YAML or CLI settings. Preserve executable modes and symlinks. Never rewrite unrelated refs. Reject unknown IDs, malformed records, invalid refs, target mismatches, and missing snapshot objects first. Restore the saved index independently of unstaged content. Remove post-snapshot files only inside the approved recovery scope. Preserve excluded ignored files and the snapshot store. Keep snapshots available after restore so retry remains possible. Do not promise an all-or-nothing restore across filesystem and git failures. Preserve both the operation error and cleanup error with the backend's chosen cleanup pattern.

**Definition of done:**

- [ ] A repository with at least two commits survives the required deletion, `git reset --hard HEAD~1`, and new-untracked-file scenario.
- [ ] After rollback, HEAD, branch identity and ref, index contents, tracked work-tree contents, non-ignored untracked files, selected ignored paths, executable modes, and symlinks match the saved baseline.
- [ ] Excluded ignored paths and unrelated refs remain unchanged. A later config change does not change the snapshot's recovery scope.
- [ ] A test with different staged and unstaged versions proves that rollback does not collapse them into one state.
- [ ] Unknown ID and invalid stored state return clear errors before any repository change.
- [ ] A second rollback leaves the restored repository state unchanged. The snapshot remains usable.
- [ ] Tests cover CQ2's pre-change rejections, the included and excluded ignored-path boundaries, and an observable partial restore failure. The failure result follows CQ3 and the approved DQ-3-1 answer.
- [ ] Backend lint and affected tests pass. Both architecture references describe the actual restore boundary.

**Likely files / artifacts affected:** Proposed rollback code and tests in `cli/internal/snapshot/`; `docs/architecture.md`; `cli/docs/architecture.md`.

### Task D: Record git snapshot and rollback operations locally

**Objective:** Append one local record for each completed snapshot or rollback operation and attempt to record failed attempts. Reject overlap and report failures without hiding what took effect.

**Relevant requirements and context:** The issue permits an unsigned append-only log. It does not request signatures, hash chains, verification, sessions, or remote telemetry. This task depends on Tasks B and C and implements the approved CQ3 semantics.

- Traces to: Description / `Git snapshot and rollback`, one-line local append-only log checklist item; Description / `Out of scope for now`, signed log and verify command; approved Decisions Log / CQ3.

**Questions to answer before starting:** Choose the minimal line format and how the local store identifies a record's operation and snapshot within CQ3. CQ3 already defines success, failure, overlap rejection, and append-failure behavior; do not reopen those decisions. Keep the line format with the persisted contract.

**Implementation notes:** A typed JSON Lines record is a candidate format. Use the operation type, snapshot ID, operation ID, time, and result fields required by CQ3. Log completed operations and attempt to log failures on a best-effort basis. If a state change succeeds but the append fails, return an error that says the change took effect and retain the snapshot. Hold a lock across the state change and append, and reject overlapping commands. Every success and failure must report what took effect, snapshot and operation IDs, the failure cause, and the next safe command or recovery action. Represent an unavailable snapshot ID as unavailable, not as a fabricated successful capture. Keep snapshot file contents and secrets out of log lines. Append without truncating prior lines. Apply the lock to both the state change and its record. Make no crash-atomic or tamper-evidence claim. Keep capture and restore integration explicit at each use case. Do not introduce a general workflow executor to join the two operations. Retain the distinction between repository-state idempotence and an additional record for a repeated rollback.

**Definition of done:**

- [ ] Snapshot and rollback each append one complete line under the approved success semantics.
- [ ] Tests show that later operations preserve prior lines and that two rollback calls leave the same repository state while producing the required operation records.
- [ ] Failure tests prove best-effort failed-attempt logging. If an append fails after capture or restore succeeds, the result is an error that states the change took effect, and the snapshot remains usable.
- [ ] Overlap tests prove that the lock covers the state change through the append and that a rejected command does not perform its state change.
- [ ] Success and failure results contain what took effect, snapshot and operation IDs or explicit unavailability, failure cause or no failure, and the next safe action. Tests reject false-success output.
- [ ] Log contents contain no file payloads or credentials. The local commands do not send these records to PostHog.
- [ ] Backend lint and affected tests pass. Architecture references state that the log is unsigned and has no tamper-evidence guarantee.

**Likely files / artifacts affected:** Proposed operation-record code and tests in `cli/internal/snapshot/`; capture and rollback call sites; `docs/architecture.md`; `cli/docs/architecture.md`.

### Task E: Expose local snapshot and rollback commands

**Objective:** Add a small command entry point that developers and agents can use to create a snapshot and restore it by ID. Keep the existing HTTP service behavior intact.

**Relevant requirements and context:** The issue allows subcommands or a test harness if a CLI change is too large. `cli/main.go` currently runs the HTTP server without command dispatch. Its `run` function calls `config.Load()` and creates PostHog clients. `cli/Taskfile.yml` builds the binary as `bedrock`. This task depends on Tasks B through D.

- Traces to: Description / `Git snapshot and rollback`, CLI entry-point checklist item; Description / `Naming`; Description / `First vertical slice`, no harness or proxy; scope decision 3, no binary rename; approved Decisions Log / CQ1a, CQ3, and deferred DQ-5-a.

**Questions to answer before starting:** Which minimal argument form selects the repository for snapshot and later local ID lookup? Prefer `snapshot` and `rollback <id>` with an explicit documented repository context. If extending `main.go` is too large, present the issue's test-harness option rather than adding a command framework. DQ-5-a. Does output that an agent can act on need a machine-readable mode, such as `--json`? If so, what is its schema? Keep the mode and schema unresolved until task critique; CQ3's required information applies either way. [DEFERRED: ask before Task 5 execution.]

**Implementation notes:** Dispatch local operations before HTTP configuration and telemetry initialization. Preserve the no-argument HTTP path. Do not rename `bedrock` or add `bedrock run`. Add the small dedicated YAML config file at the name and location approved in DQ-1-a. Read and validate its default ignored-path list at the command boundary. Add a repeatable per-snapshot CLI flag whose list replaces, rather than merges with, the config list. Without the flag, use the config list; with neither source, capture no ignored paths. Pass the effective list to capture and persist it in the snapshot. Do not reselect paths during rollback. Follow DQ-5-a's approved output mode and schema without assuming `--json`. Every success and failure reports what took effect, snapshot and operation IDs or explicit unavailability, failure cause or no failure, and the next safe command or recovery action. Preserve the CQ3 error when the state change succeeded but the append failed. Use an injected logger and a parseable snapshot-ID result that comply with `cli/.golangci.yml`. Do not copy a prohibited `fmt.Print` pattern. Invalid commands must return nonzero without starting the server or changing state. Keep repository input validation at its boundary. New environment configuration, if needed, belongs only in the service schema; it must not become a second raw-environment reader.

**Definition of done:**

- [ ] A built binary creates a snapshot and restores it by ID in separate invocations.
- [ ] Local commands succeed without HTTP or PostHog configuration and without a network connection.
- [ ] Usage, repository selection, ID output, error output, and exit status have command-level tests. Success and failure output supply CQ3's required information in DQ-5-a's approved form.
- [ ] Command tests prove YAML-only defaults, replacement by repeated CLI flags without merging, and no ignored capture when neither source exists. Invalid config or flag input fails before any repository change.
- [ ] Config and CLI tests use DQ-1-a's approved file contract and prove that rollback uses saved capture scope. The command adds no policy behavior.
- [ ] Unknown ID and malformed arguments return nonzero and change no repository data.
- [ ] Existing health, HTTP configuration, request logging, and shutdown tests still pass.
- [ ] Backend lint, tests, and build pass. Architecture references describe the actual entry points.

**Likely files / artifacts affected:** `cli/main.go`; `cli/main_test.go`; proposed command and ignored-path config code and tests under `cli/internal/` if needed; proposed dedicated YAML config file at DQ-1-a's approved path; `cli/Taskfile.yml` only if its build or test wiring must change; `docs/architecture.md`; `cli/docs/architecture.md`.

### Task F: Prove the git slice through regression tests and CI

**Objective:** Make the full git recovery contract run through the real command boundary and required backend CI checks.

**Relevant requirements and context:** The issue requires tests in CI. Package tests alone do not prove command dispatch, persisted ID lookup, or log integration. `.github/workflows/backend-checks.yaml` runs the backend Taskfile lint and race-enabled test commands. This task depends on Tasks B through E.

- Traces to: Description / `Git snapshot and rollback`, all four required test scenarios; Description / `Done means`, tests pass in CI; approved Decisions Log / CQ1, CQ1a, CQ2, and CQ3.

**Questions to answer before starting:** None. Task A defines the state contract. Use command and package tests already added before creating more fixtures.

**Implementation notes:** Complete the existing tests with the minimum command-level recovery scenario. Generate disposable repositories with at least two commits and distinct staged, unstaged, non-ignored untracked, selected ignored, and excluded ignored content. Use synthetic secrets. Exercise YAML defaults, replacing CLI flags, and the no-source case. Verify executable modes, symlinks, and unchanged unrelated refs within CQ2. Test unsupported forms and states before any change. Exercise append failure after a successful state change, best-effort failed-attempt logging, and lock rejection through the command boundary. Check CQ3's result information on success and failure. Record baseline state using independent git and filesystem reads, not only the implementation's own record reader. Test application choices, not Git's own behavior. Keep setup helpers local to each test file and call the operation under test explicitly. Use deadlines and process completion signals, not sleeps or skips. Check each setup and cleanup error. Add only the CI changes needed for the new tests or prerequisites.

**Definition of done:**

- [ ] The CI-run tests cover capture, the destructive reset scenario, unknown ID without changes, and repeat rollback.
- [ ] At least one command-level test reads an ID from capture output and restores with a fresh invocation.
- [ ] The asserted baseline includes branch and HEAD, index contents, work-tree content, non-ignored untracked files, selected ignored paths, executable modes, and symlinks. Excluded ignored paths and unrelated refs remain unchanged.
- [ ] The command-level coverage proves the CQ1a precedence rules and CQ2 pre-change rejections.
- [ ] Failure coverage proves CQ3's result fields, retained snapshot after append failure, best-effort failed-attempt logging, and overlap rejection through the append.
- [ ] Git or fixture failure makes the test fail visibly. Tests do not use the developer's repository or shared stash.
- [ ] `go -C cli tool task lint` and `go -C cli tool task test` pass locally. The required backend CI jobs pass before the git delivery gate closes.
- [ ] Any gap in supported states or automated failure coverage is listed rather than claimed as tested.

**Likely files / artifacts affected:** Tests in `cli/internal/snapshot/` and `cli/main_test.go`; `cli/Taskfile.yml`; `.github/workflows/backend-checks.yaml` and `.github/actions/backend/setup-env/action.yaml` only if a required prerequisite is absent.

### Task G: Keep landing claims within the implemented slice

**Objective:** Check the landing's snapshot and rollback claims against the completed git behavior. Change only statements that would be false or misleading at the delivery point.

**Relevant requirements and context:** The issue requires application and landing text to match the code. Current landing modules label the flow and security guarantees as planned. The current illustrative command is `actalog undo <snapshot-id>`, not the existing binary name. It may stay only if the copy clearly distinguishes the proposed future flow from the working local `bedrock` command. This task depends on Tasks E and F.

- Traces to: Description / `Done means`, application and landing text; Description / `Naming`; scope decision 3, YC text and binary rename excluded; approved Decisions Log / CQ1, CQ2, CQ3, and TC1.

**Questions to answer before starting:** None. Use the implemented command and supported-state contract as evidence. If public release or merge status is not known, retain planned wording rather than asserting shipment.

**Implementation notes:** Inspect the flow, coverage, FAQ, and security copy. Separate local git support from planned Postgres/provider support, signed records, secret handling, and automatic interception. Explain that capture covers tracked files, non-ignored untracked files, and the selected ignored paths. State that it is not a full filesystem backup, excluded ignored paths remain unchanged, and captured secrets stay in local private git objects for the snapshot lifetime. Keep public shipment claims tied to merge status even though later stacked tasks can start before merge. Do not turn a local restore test into a production-safety claim. Preserve accurate planned wording. Do not redesign the landing, add a new product feature, choose a license, or replace owner-only video placeholders with fabricated evidence. Read the frontend guides before any edit. Use existing tests and add an assertion only for a changed status distinction.

**Definition of done:**

- [ ] A claim review identifies which statements describe implemented local behavior and which remain plans.
- [ ] Any changed copy names the actual supported command or labels a different command as a proposed flow.
- [ ] No copy claims a signed log, tamper evidence, crash-atomic recovery, a full filesystem backup, complete secret exclusion, automatic interception, provider restore, or production database recovery from this git slice. Any changed capture description states the selected ignored-path boundary and local secret retention.
- [ ] If no text change is needed, record that result with the checked claims; do not manufacture a diff.
- [ ] If frontend source changes, `pnpm --dir frontend lint` and `pnpm --dir frontend test` pass. Run the affected configured end-to-end tests when changed copy has end-to-end assertions.

**Likely files / artifacts affected:** Existing landing modules under `frontend/src/domains/landing/`, especially `landing-how-it-works.mod.tsx`, `landing-coverage.mod.tsx`, `landing-faq.mod.tsx`, `landing-security.mod.tsx`, and their affected tests. No YC application file or video artifact.

### Task H: Deliver the scripted git demo and close the git gate

**Objective:** Give the user a repeatable, short terminal demo with root README steps. Close the git delivery gate before any Postgres work starts.

**Relevant requirements and context:** The issue asks for a demo under 60 seconds and a clean-clone run. The user replaced the recording task with a script and will record the video personally. There is no root README today. This task depends on Tasks A through G. Under TC1, the completed Task H branch and PR in the stack are the git gate before Task I. The gate does not require a merge to `main`.

- Traces to: Description / `Git snapshot and rollback`, terminal demo and architecture checklist items; Description / `Done means`, clean-clone README demo and CI; scope decisions 1 and 2; approved Decisions Log / TC1, CQ1, CQ1a, CQ2, and CQ3.

**Questions to answer before starting:** None. Use Task E's actual command and output format. Keep dependency installation and binary build outside the recorded demo interval and state that boundary.

**Implementation notes:** Add a script that creates its own temporary repository, establishes at least two commits, snapshots staged and unstaged work, breaks the repository, invokes rollback, and checks the restored state. Never accept the current checkout as the destructive target. Use synthetic content and explicit Git identity local to the fixture. Clean up only resources the script created. Add a named Taskfile entry for the script and a CI invocation so a clean clone checks the same path as the README. Keep README steps specific to this demo, not a duplicate command inventory. Summarize implemented behavior in both architecture references. Document the YAML default list, CLI replacement rule, and no-source behavior. State CQ2's repository and filesystem limits, the lack of a full filesystem backup, excluded ignored paths, and local private-git-object retention of captured secrets. Explain CQ3's results, append-failure recovery, and lack of crash-atomic or tamper-evidence guarantees. Use synthetic selected and excluded ignored paths in the demo, and verify the recovery boundary. Do not install global hooks merely to run the demo.

**Definition of done:**

- [ ] A proposed `cli/scripts/demo-git-undo.sh` or equivalent script runs non-interactively and exits nonzero on an unproven restore.
- [ ] The root `README.md` gives prerequisites, build steps, the demo command, expected result, CQ1/CQ2 recovery limits, and the CQ1a config/flag rules. It states the local secret-retention warning and gives CQ3's safe recovery guidance.
- [ ] A clean clone can follow the README without copied `.env` files, a PostHog token, or untracked local setup.
- [ ] The prepared terminal scenario completes within the requested 60-second target on the documented test machine. Record the observed duration without claiming a cross-machine speed guarantee.
- [ ] The demo changes only its own temporary repository and leaves the caller's checkout unchanged.
- [ ] `docs/architecture.md` and `cli/docs/architecture.md` match the completed code. Backend lint, tests, build, and the demo CI check pass.
- [ ] The git gate records Tasks A through G as complete, including required CI, copy review, README, and the scripted demo. The completed Task H branch and PR close this gate in the stack. No merge to `main` is required before Task I.
- [ ] The stack uses one PR per task and merges to `main` in order only after separate authorization. Any unapproved commit, push, or PR step remains visible and is not implied by local checks.
- [ ] No video recording or upload occurs as part of this task.

**Likely files / artifacts affected:** Proposed root `README.md`; proposed `cli/scripts/demo-git-undo.sh`; `cli/Taskfile.yml`; `.github/workflows/backend-checks.yaml`; `docs/architecture.md`; `cli/docs/architecture.md`.

### Task I: Choose the local Postgres method and build its test fixture

**Objective:** Choose one local database snapshot method and make a disposable Docker fixture available to its explicit test command.

**Relevant requirements and context:** The issue permits `pg_dump` or a template database copy. It requires local Docker tests and puts Postgres after completed git work. `docker-compose.yml` currently defines only backend and frontend services. This task depends on Task H and cannot start while its git gate is open. The completed Task H branch and PR in the stack satisfy the gate without a merge to `main`.

- Traces to: Description / `Postgres (only if git is done)`, local Docker fixture and method choice; scope decision 1; approved Decisions Log / TC1 and deferred DQ-9-1.

**Questions to answer before starting:** DQ-9-1. Does a logical dump and restore meet the one-database test's schema and row requirements? Where will the local snapshot record and dump live? How will the test prevent operations against a non-fixture database? Define ownership, active-connection, and restore-loss limits. Comparing `pg_dump` first remains a proposal, not a method decision. If it does not fit, assess the template method and explain why. [DEFERRED: ask before Task 9 execution.]

**Implementation notes:** Use one disposable instance and synthetic database content. Prefer a dedicated test Compose file over adding Postgres to every developer's normal application startup. Choose client and server compatibility during execution. Keep that choice in the fixture configuration, not a general guide. Add a named backend test task and required CI setup for the database suite. A separate integration test selection is acceptable if CI always invokes it. Do not use `t.Skip` or a hidden fallback when Docker is absent. Give startup and cleanup bounded lifetimes. Do not broaden the normal HTTP configuration with mandatory database values it does not use.

**Definition of done:**

- [ ] One approved method, snapshot-store location, database identity contract, and destructive restore boundary are recorded.
- [ ] The fixture starts a local Postgres instance, waits for observable readiness, and removes only its own resources.
- [ ] Missing Docker, incompatible clients, startup failure, and timeout fail the explicit database check visibly.
- [ ] The fixture and CI use synthetic credentials only. No dump, credential file, or real database content enters version control.
- [ ] The backend manifest and CI name the database check. Existing git tests and demo still run independently.

**Likely files / artifacts affected:** Proposed `cli/compose.postgres-test.yml` or equivalent fixture; proposed fixture code under `cli/internal/postgres/`; `cli/Taskfile.yml`; `.github/workflows/backend-checks.yaml`; `cli/docs/architecture.md` for the planned method paragraph. `docker-compose.yml` is context unless a dedicated fixture proves insufficient.

### Task J: Implement local Postgres snapshot and rollback

**Objective:** Persist and restore one local database with the method chosen in Task I.

**Relevant requirements and context:** The issue asks for `Snapshot(db)` and `Rollback(id)` for the selected method. It does not ask for cloud branches, SQL interception, a database policy engine, or a production restore service. This task depends on Task H and Task I.

- Traces to: Description / `Postgres (only if git is done)`, snapshot and rollback implementation; Description / `Out of scope for now`, provider targets, policy, and interception; approved Decisions Log / CQ3.

**Questions to answer before starting:** None beyond Task I's method and database identity contract. If the selected method cannot restore the test database without altering other databases, return to that decision before implementing a workaround.

**Implementation notes:** Keep explicit Postgres use cases in a proposed `cli/internal/postgres/` package. Reuse a low-level mechanism only where the code needs it; do not generalize the git application code into a target framework. Persist the database identity and snapshot reference without credentials. Validate the selected snapshot and destination before restore. Keep incomplete snapshots unavailable as success IDs. Use bounded commands and report both restore and cleanup failures. Apply CQ3 to these operations too: log completed operations and attempt to log failures, reject overlap with a lock across the state change and append, and retain the snapshot after an append failure. Every result states what took effect, snapshot and operation IDs or explicit unavailability, the failure cause or no failure, and the next safe action. Do not claim crash-atomic or tamper-evident behavior. Define a package-level or minimal test-command entry point for Task K; a new public database CLI is not required by the issue. Keep local dumps out of remote telemetry and out of the git snapshot store unless Task I explicitly chooses and justifies a shared location.

**Definition of done:**

- [ ] The selected database method produces durable snapshot data and a typed record that a later invocation can resolve.
- [ ] Rollback restores the intended database schema and rows to that saved state.
- [ ] Invalid ID, missing snapshot data, and a destination outside the approved local fixture boundary fail before destructive work.
- [ ] Failed capture and restore preserve recovery information and return CQ3's result fields. Tests prove retained snapshots and an explicit took-effect error after append failure, best-effort failure logging, and overlap rejection across state change and append.
- [ ] Credentials and database payloads do not appear in logs or error output intended for remote telemetry.
- [ ] Affected tests and backend lint pass. Both architecture references describe the new local target and its limits.

**Likely files / artifacts affected:** Proposed code and tests under `cli/internal/postgres/`; a minimal proposed test command only if the fixture needs one; `cli/internal/config/config.go` only if new environment input is necessary; `docs/architecture.md`; `cli/docs/architecture.md`.

### Task K: Prove Postgres recovery and finish the local demo documentation

**Objective:** Run the required database destruction-and-restore test in CI. Finish the README and architecture references without weakening the completed git slice.

**Relevant requirements and context:** The issue's database scenario creates a table with rows, snapshots the database, drops the table, restores, and checks the rows. The overall delivery requires CI and reproducible demo steps. This task depends on Task H and Tasks I and J.

- Traces to: Description / `Postgres (only if git is done)`, `DROP TABLE` and row recovery test; Description / `Done means`, CI, README reproducibility, and accurate feature claims; scope decision 2; approved Decisions Log / CQ3.

**Questions to answer before starting:** None. Task I's method defines the test boundary. Any new failure to preserve required schema or data is an implementation gap, not permission to narrow the asserted result.

**Implementation notes:** Run the public Postgres use cases against the real disposable fixture. Verify the restored schema and row values through an independent database read. Include restore-failure and wrong-target assertions where the implementation makes those decisions. Verify CQ3's success and failure result information, append-failure behavior, retained snapshots, and overlap rejection without weakening the git tests. Invoke the selected integration test from the required CI path rather than leaving it as an optional developer command. Extend README steps with the local database prerequisite, test or demo entry point, expected output, and data-loss limits. Keep the short git recording script intact; the issue does not require a second video. Recheck Task G's claim distinctions if any local Postgres statement would now be misleading. Do not change accurate planned provider or signed-log copy.

**Definition of done:**

- [ ] A real local Postgres test creates a table and known rows, takes a snapshot, executes `DROP TABLE`, restores by ID, and verifies the schema and exact rows.
- [ ] The test uses the implemented snapshot and rollback path, not only a direct dump/restore command that bypasses it. It checks CQ3's result information and operation-record failure behavior.
- [ ] The database CI check is required and fails visibly if setup, restore, assertions, or cleanup fail. It contains no hidden skips.
- [ ] The existing backend lint and race-enabled suite, git command tests, and git demo remain passing.
- [ ] The README database steps run from a clean clone with the declared local prerequisites and synthetic data.
- [ ] Both architecture references distinguish implemented local git and Postgres behavior from the excluded signed log, provider branches, interception, and hosted features.
- [ ] Application and landing claims remain accurate. Apply Task G's frontend checks again only if this task changes frontend source.
- [ ] Final evidence names the checks actually run, their results, and any remaining coverage or delivery gap. Local test success does not imply a merge, deployment, or video recording.

**Likely files / artifacts affected:** Proposed integration tests under `cli/internal/postgres/`; `cli/Taskfile.yml`; `.github/workflows/backend-checks.yaml`; root `README.md`; `docs/architecture.md`; `cli/docs/architecture.md`. Existing landing status copy and its tests only if the final claim review finds a specific mismatch.

## Notes

### Coverage and order

The plan has eleven tasks. Task A settles the safety contract. Tasks B through F implement and prove git behavior. Task G owns the separate frontend claim check. Task H delivers the short script and README and closes the git gate. Tasks I through K add local Postgres only after that gate. Tests accompany implementation tasks; Tasks F and K prove the command and database integration boundaries rather than repeating package coverage.

The issue lists no concrete child issues, so there is no child issue to map or consolidate. It lists no linked issue dependency. Task dependencies above come from the code flow and the user's git-first decision. Stage 2 will preserve the eleven task titles and their A-to-K order as Tasks 1 through 11, so the existing deterministic branch names stay stable. It will carry TC1's stacked-branch and ordered-merge rules into the execution summary. This Stage 1 plan does not assign or create branches or child issues.

The issue has no separate acceptance-criteria text. Its checklist supplies the completion tests. Git capture maps to Task B. Complete restore, the destructive reset, unknown ID, and repeat restore map to Tasks C and F. Local operation records map to Task D. The CLI maps to Task E. Current feature claims map to Task G and the final check in Task K. README, script, and architecture delivery map to Task H. Docker, the database method, database operations, and `DROP TABLE` recovery map to Tasks I through K.

### Explicit deferrals

The broader `Planned (design, not built)` list does not enlarge the approved first slice. Manual local snapshots and rollback are included. Automatic pre-action capture, harness launch, proxy interception, policy decisions, approvals, signed session logs, verification, provider branches, object-store versions, and the timeline remain deferred. CQ1a permits only a dedicated ignored-path YAML config file and its per-snapshot replacing CLI flag, not the planned policy system. The database demonstration uses a disposable local database, not the issue's later production-database scenario.

The `Direction (not built)` section remains product context. No identity, access, delegation, credential, revocation, commerce, or payment implementation enters these tasks. All exclusions in constraints 13 through 15 apply even if archive documents describe a broader MVP. The video remains the user's work. README creation is explicit scope because no root README exists.

### Code facts and limits of this plan

`cli/main.go` currently exposes the HTTP path only. `config.Load()` validates HTTP and telemetry configuration. The command work must not make local recovery depend on that configuration. `cli/Taskfile.yml` already supplies lint, tests, and build tasks. The analyzer command covers the root package and `internal/...`; a new command outside that set would need an explicit analyzer-scope update. Prefer the smaller existing entry point unless there is a concrete reason not to use it.

The snapshot's placeholder-frontend statement is stale in this checkout. The existing landing already distinguishes planned features. Its future `actalog undo` command is not evidence that such a binary exists. `docs/product-decisions.md` and archive files contain older naming and broader design statements. Preserve them under the explicit rename and archive exclusions rather than treating them as a request for a general documentation rewrite.

No implementation, test run, CI run, destructive experiment, external platform request, or publication occurred during this planning step. This re-plan applies TC1, CQ1, CQ1a, CQ2, CQ3, and confirmed TQ-1-1 from the approved Decisions Log. DQ-1-a, DQ-2-1, DQ-3-1, DQ-5-a, and DQ-9-1 remain deferred to their task critiques. A Stage 1 producer pass does not replace the later independent validation gates.

### Pending Phase 4 action

CQ2 requests follow-up GitHub issues for linked worktrees, submodules, in-progress merge/rebase/cherry-pick operations, bare repositories, repositories with no commits, and sparse checkout or split index. Keep these as a pending Phase 4 approval action, not an implementation task. No issue creation is authorized or claimed here.
