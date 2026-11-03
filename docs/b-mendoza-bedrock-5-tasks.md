# b-mendoza-bedrock-5 - Prioritized Task Plan

> Source: docs/b-mendoza-bedrock-5.md Generated on: 2026-11-03 00:39 UTC
> Re-plan source: approved Phase 3 Decisions Log in docs/b-mendoza-bedrock-5-tasks.md

## Issue Summary

ISSUE_SLUG: b-mendoza-bedrock-5
Current-child-issue mode: no

Build local git snapshot and rollback with an unsigned operation log and results that agents can act on. Capture tracked files, non-ignored untracked files, and the ignored paths selected by YAML defaults or a per-snapshot CLI replacement list. Prove recovery in a supported disposable repository, then deliver tests, architecture references, README steps, and a scripted terminal demo. Use one PR per task on stacked branches, and complete Task 8 before starting local Postgres work without waiting for a merge to `main`. The user records the video, and this plan authorizes no commit, push, PR, or other publication.

## GitHub Task Issues
<!-- phase4-handoff parent="b-mendoza/bedrock#5" model="native-sub-issue" capability="gh issue create and edit --parent; REST sub-issues verified" updated="2026-11-03T01:59:10Z" -->

| Task | Issue ref | Title | Write model | Status | Dependencies | Priority |
| ---- | --------- | ----- | ----------- | ------ | ------------ | -------- |
| 1 | b-mendoza/bedrock#11 | Define the git recovery contract and snapshot method | native-sub-issue | OPEN; local verification and finalization pending | None | Risk=5 Complexity=4 Value-unlock=5 Dependency=5; Total=19/20 |
| 2 | b-mendoza/bedrock#12 | Capture and persist git snapshots | native-sub-issue | OPEN | 1 | Risk=5 Complexity=5 Value-unlock=5 Dependency=5; Total=20/20 |
| 3 | b-mendoza/bedrock#13 | Restore the saved git state | native-sub-issue | OPEN | 1,2 | Risk=5 Complexity=5 Value-unlock=5 Dependency=5; Total=20/20 |
| 4 | b-mendoza/bedrock#14 | Record git snapshot and rollback operations locally | native-sub-issue | OPEN | 2,3 | Risk=4 Complexity=4 Value-unlock=4 Dependency=4; Total=16/20 |
| 5 | b-mendoza/bedrock#15 | Expose local snapshot and rollback commands | native-sub-issue | OPEN | 2,3,4 | Risk=3 Complexity=4 Value-unlock=5 Dependency=4; Total=16/20 |
| 6 | b-mendoza/bedrock#16 | Prove the git slice through regression tests and CI | native-sub-issue | OPEN | 2,3,4,5 | Risk=4 Complexity=4 Value-unlock=5 Dependency=4; Total=17/20 |
| 7 | b-mendoza/bedrock#17 | Keep landing claims within the implemented slice | native-sub-issue | OPEN | 5,6 | Risk=2 Complexity=2 Value-unlock=3 Dependency=3; Total=10/20 |
| 8 | b-mendoza/bedrock#18 | Deliver the scripted git demo and close the git gate | native-sub-issue | OPEN | 1,2,3,4,5,6,7 | Risk=3 Complexity=3 Value-unlock=5 Dependency=5; Total=16/20 |
| 9 | b-mendoza/bedrock#19 | Choose the local Postgres method and build its test fixture | native-sub-issue | OPEN | 8 | Risk=5 Complexity=4 Value-unlock=5 Dependency=5; Total=19/20 |
| 10 | b-mendoza/bedrock#20 | Implement local Postgres snapshot and rollback | native-sub-issue | OPEN | 8,9 | Risk=5 Complexity=5 Value-unlock=5 Dependency=5; Total=20/20 |
| 11 | b-mendoza/bedrock#21 | Prove Postgres recovery and finish the local demo documentation | native-sub-issue | OPEN | 8,9,10 | Risk=4 Complexity=4 Value-unlock=5 Dependency=3; Total=16/20 |

## Execution Order Summary

| Order | Task | Branch | Base branch | Title | Risk | Complexity | Value | Dep | Total | Rationale |
| ----- | ---- | ------ | ----------- | ----- | ---- | ---------- | ----- | --- | ----- | --------- |
| 1 | A -> 1 | `feature/b-mendoza-bedrock-5-task-1-define-the-git-recovery-contract-and-sna` | `main` | Define the git recovery contract and snapshot method | 5 | 4 | 5 | 5 | 19/20 | Resolve the recovery boundary before capture or destructive restore code. |
| 2 | B -> 2 | `feature/b-mendoza-bedrock-5-task-2-capture-and-persist-git-snapshots` | `feature/b-mendoza-bedrock-5-task-1-define-the-git-recovery-contract-and-sna` | Capture and persist git snapshots | 5 | 5 | 5 | 5 | 20/20 | Capture supplies the durable state that every restore needs. |
| 3 | C -> 3 | `feature/b-mendoza-bedrock-5-task-3-restore-the-saved-git-state` | `feature/b-mendoza-bedrock-5-task-2-capture-and-persist-git-snapshots` | Restore the saved git state | 5 | 5 | 5 | 5 | 20/20 | Prove the highest-risk state change before log and command integration. |
| 4 | D -> 4 | `feature/b-mendoza-bedrock-5-task-4-record-git-snapshot-and-rollback-operati` | `feature/b-mendoza-bedrock-5-task-3-restore-the-saved-git-state` | Record git snapshot and rollback operations locally | 4 | 4 | 4 | 4 | 16/20 | Add CQ3 results and failed-attempt records with a lock across the state change and append. |
| 5 | E -> 5 | `feature/b-mendoza-bedrock-5-task-5-expose-local-snapshot-and-rollback-comma` | `feature/b-mendoza-bedrock-5-task-4-record-git-snapshot-and-rollback-operati` | Expose local snapshot and rollback commands | 3 | 4 | 5 | 4 | 16/20 | Expose the complete operations, CQ1a path selection, and CQ3 results before command-level checks. |
| 6 | F -> 6 | `feature/b-mendoza-bedrock-5-task-6-prove-the-git-slice-through-regression-t` | `feature/b-mendoza-bedrock-5-task-5-expose-local-snapshot-and-rollback-comma` | Prove the git slice through regression tests and CI | 4 | 4 | 5 | 4 | 17/20 | Prove persisted recovery and log behavior through the command boundary. |
| 7 | G -> 7 | `feature/b-mendoza-bedrock-5-task-7-keep-landing-claims-within-the-implement` | `feature/b-mendoza-bedrock-5-task-6-prove-the-git-slice-through-regression-t` | Keep landing claims within the implemented slice | 2 | 2 | 3 | 3 | 10/20 | Review claims against tested behavior before the git delivery gate closes. |
| 8 | H -> 8 | `feature/b-mendoza-bedrock-5-task-8-deliver-the-scripted-git-demo-and-close` | `feature/b-mendoza-bedrock-5-task-7-keep-landing-claims-within-the-implement` | Deliver the scripted git demo and close the git gate | 3 | 3 | 5 | 5 | 16/20 | Close the complete git gate on the Task 8 branch before any database work starts. |
| 9 | I -> 9 | `feature/b-mendoza-bedrock-5-task-9-choose-the-local-postgres-method-and-bui` | `feature/b-mendoza-bedrock-5-task-8-deliver-the-scripted-git-demo-and-close` | Choose the local Postgres method and build its test fixture | 5 | 4 | 5 | 5 | 19/20 | Resolve database restore risk after the Task 8 branch closes the git gate. |
| 10 | J -> 10 | `feature/b-mendoza-bedrock-5-task-10-implement-local-postgres-snapshot-and-ro` | `feature/b-mendoza-bedrock-5-task-9-choose-the-local-postgres-method-and-bui` | Implement local Postgres snapshot and rollback | 5 | 5 | 5 | 5 | 20/20 | Implement only the database method and target boundary already selected. |
| 11 | K -> 11 | `feature/b-mendoza-bedrock-5-task-11-prove-postgres-recovery-and-finish-the-l` | `feature/b-mendoza-bedrock-5-task-10-implement-local-postgres-snapshot-and-ro` | Prove Postgres recovery and finish the local demo documentation | 4 | 4 | 5 | 3 | 16/20 | Prove database recovery and finish the local delivery evidence. |

Current-Child-Issue Mode is not active. This parent issue has eleven task branches. Branch names use the default `feature/` prefix because the input specifies no team prefix. Every branch name matches the previous run. These are planned names, not created branches.

TC1 requires one PR per task on stacked branches. Task 1 starts from `main`. Each later task starts from the completed branch of the previous task in execution order. While that branch is unmerged, use it as the PR base. The next task does not wait for the previous PR to merge to `main`. Merge the stack to `main` in order. These rules do not authorize a commit, push, PR, or merge.

The completed Task 8 branch, `feature/b-mendoza-bedrock-5-task-8-deliver-the-scripted-git-demo-and-close`, and its PR close the git gate before Task 9. Task 9 uses that branch as its base after the required git checks and delivery evidence pass. A merge to `main` is not required before Postgres work.

Scores use the 1-to-5 scale for Risk, Complexity, Value unlock, and Dependency. The total is out of 20. Hard dependencies determine the order before scores. Higher database scores do not permit database work before the git gate.

### Recommended execution phases

**Phase 1, sequential git work:** Complete Tasks 1 through 6 in order. DQ-1-a is resolved. Answer DQ-2-1 before Task 2, DQ-3-1 before Task 3, and DQ-5-a before Task 5. CQ1, CQ1a, CQ2, CQ3, and TQ-1-1 are already approved.

**Phase 2, sequential git delivery:** Complete Tasks 7 and 8 in order. Close the required CI, claim-review, README, and scripted-demo gate on the Task 8 branch and PR. Do not make shipment claims based only on unmerged branches.

**Phase 3, sequential database work:** Complete Tasks 9 through 11 in order after Task 8 closes the git gate. Answer DQ-9-1 before Task 9. Continue the branch stack without waiting for a merge to `main`.

No tasks form a parallel group. Each task needs an output or completion gate from the preceding task. TC1 also requires that branch as its base. Several tasks change the same architecture references, backend manifest, or CI workflow. Do not run those edits at the same time.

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

The issue lists hidden refs, `git stash create`, and a worktree copy as git options. The approved TQ-1-1 decision requires Task 1 to evaluate private git objects retained by hidden refs first, then compare a private-copy method. No candidate may change the shared stash stack. Stop and report the gap if neither method meets CQ1, CQ1a, and CQ2. The issue lists `pg_dump` and a template database copy for Postgres. Task 9 chooses one, not both. Inference: committed-history recovery alone would be simpler, but it would not meet the index and untracked-file requirements. Provider branches and a general target-plugin system are outside this slice.

### Evidence Basis

The issue supplies executable acceptance examples, but `## Acceptance Criteria` and `## Comments` contain no separate requirements. It says the undo engine is design only. A read of `cli/main.go`, `cli/internal/`, and `cli/Taskfile.yml` confirms that the local code has an HTTP health service and telemetry, but no snapshot or rollback implementation. The issue does not supply interview evidence that this approach solves a customer incident. Customer interviews remain excluded by the user's scope decision.

The snapshot's frontend status is older than this checkout. `frontend/src/routes/index.tsx` and the landing modules contain the public landing implementation. Its current flow and security copy mark the undo features as planned. `README.md` does not exist at the repository root. It is a proposed new file, not a file to update in place.

## Assumptions and Constraints

1. The authoritative requirements source is `docs/b-mendoza-bedrock-5.md`. The user's pre-planning scope decisions and the approved Phase 3 Decisions Log in `docs/b-mendoza-bedrock-5-tasks.md` apply to this re-plan. Local code determines implementation facts when the snapshot is older.
2. Complete the git work in Tasks 1 through 8 first. Tasks 9 through 11 are planned work, not an automatic time-based omission. Every Postgres task depends on Task 8 and its complete git gate. Ask the user before deferring Postgres.
3. Current-Child-Issue Mode is not active. The issue calls itself the main tracking issue. Its metadata does not identify it as child work. The snapshot lists no child issues or linked issues.
4. Scope is local git and one local Postgres test database. Keep the first slice small. State its supported repository forms and filesystem behavior before implementation. Windows and hosted use remain excluded.
5. Git snapshot metadata stays under `.git/bedrock/`, as the concrete git checklist requires. The open question about a user-level store does not override that requirement. Task 1 must define how this path relates to the supported repository form.
6. Proposed new package paths and new script names below are planning choices. They do not exist yet. Keep snapshot and rollback use cases explicit. Do not introduce a general engine, plugin registry, or shared application wrapper for future targets.
7. Apply CQ1 and CQ1a. Capture tracked files, non-ignored untracked files, and a defined set of ignored paths. A small dedicated YAML config file supplies the default ignored-path list. A repeatable per-snapshot CLI flag replaces that list for the run; it does not merge with it. Without the flag, use the config list. With neither source, capture no ignored paths. Rollback leaves other ignored paths unchanged. This is not a full filesystem backup. Captured paths can contain secrets kept in local private git objects for the snapshot lifetime. DQ-1-a is resolved. Use repository-root `bedrock.yaml` and its `snapshot.include_ignored` path list. This slice reads only that key. The later policy file extends the same file without a migration.
8. Apply CQ3. Log completed operations and, on a best-effort basis, failed attempts. If a state change succeeds but its append fails, return an error that says the change took effect and retain the snapshot. Reject overlapping commands with a lock held across the state change and append. Every success or failure states what took effect, snapshot and operation IDs, the failure cause, and the next safe command or recovery action. The log is unsigned and locally editable. Make no tamper-evidence or crash-atomic claim. Task 5 defers the output mode and schema to DQ-5-a; it does not defer these result requirements.
9. Local snapshot commands must not require the HTTP server, a PostHog token, or a network service. Preserve the existing no-argument HTTP entry point. Read any new environment values only through `cli/internal/config/config.go` and `config.Load()`.
10. Apply CQ2. Support one ordinary non-bare repository with existing commits and no concurrent writer. Reject linked worktrees, submodules, in-progress Git operations, and unsupported index forms before any change. Preserve HEAD, branch, index, work tree, included untracked and ignored state, executable modes, and symlinks. Make no promise for ownership, timestamps, ACLs, or extended attributes. Never rewrite unrelated refs. Run destructive verification only in generated temporary repositories and a generated local database. Do not run the demo in the developer's checkout or put real code, secrets, database credentials, or dumps in committed fixtures.
11. Backend lint and test commands come from `cli/Taskfile.yml`. Frontend commands come from `frontend/package.json`. A missing tool or fixture must cause a visible failure in the check that requires it, not a hidden test skip. This planning run does not execute tests or CI.
12. Deliver application code, tests, `docs/architecture.md`, `cli/docs/architecture.md`, root README demo steps, and a scripted terminal demo. The user records the video. Keep current architecture references accurate in each code change rather than waiting for the last documentation task.
13. Exclude customer interviews, license choice, repository/module/binary renaming from `bedrock` to Actalog, YC application text, and alignment of `archive/docs/ARCHITECTURE.md`. Preserve Actalog as the public name without changing the existing code names.
14. Exclude every item under the issue's `Out of scope for now`: MCP proxy, harness hooks, `bedrock run`, policy file, approval queue, signed log, verify command, Neon, Supabase, S3, R2, timeline UI, payment interception, hosted service, Windows, and enterprise SSO. CQ1a adds one exception: the dedicated ignored-path YAML config file and its per-snapshot CLI override. This exception does not add the planned policy system.
15. The broader product direction remains context only for this slice. Do not implement agent identity, delegation, grants, credential brokering, payment controls, or revocation. Do not add encryption or retention features merely because the landing describes them as plans.
16. Apply revised TC1. Use one PR per task on stacked branches. Base each task branch after Task 1 on the previous task's branch. While that branch is unmerged, use it as the PR base. The next task need not wait for the previous PR to merge to `main`. Merge the stack to `main` in order. The completed Task 8 branch and PR close the git gate before Task 9; a merge to `main` is not required. The issue's deadlines do not weaken checks. This plan does not authorize commits, pushes, PR creation, deployment, or tracker writes.

## Cross-Cutting Open Questions

None. CQ1, CQ1a, CQ2, and CQ3 are approved constraints. DQ-1-a is resolved. The four remaining deferred questions stay in their assigned task fields.

## Tasks

The numbered task sections below are the executable task list for this plan.

## Task 1: Define the git recovery contract and snapshot method
GitHub Task Issue: b-mendoza/bedrock#11

**Local status:** Implementation reported complete. Requirements verification, quality gates, and finalization remain pending. GitHub completion actions are deferred.

**Implementation summary:** Added the planned recovery contract and method decision in `docs/git-recovery.md`. The method uses private Git objects retained by a dedicated snapshot ref. It keeps HEAD, index, and raw work-tree state separate. The contract defines saved recovery scope, ignored-path selection, repository restrictions, local lookup, validation, operation locking, and result fields. The review fix accepts only the `TREE`, `UNTR`, `FSMN`, `EOIE`, and `IEOT` cache or offset extensions. It does not retain or restore them. It rejects `REUC`, `sdir`, `link`, and unknown extensions. Added the design link under `## Docs` in `archive/README.md`. No code or architecture reference changed.

**Files changed:** `docs/git-recovery.md`; `archive/README.md`.

**Reported checks:** Backend `task lint` passed with 0 issues. Backend `task test`, `oxfmt --check` on both changed files, and `git diff --check` passed. The design document records method evidence from disposable Git 2.54.0 experiments and installed Git manuals. No new tests were added because this task changes documentation only. Runtime acceptance tests belong to Tasks 2 through 6. These checks do not replace the pending requirements verification and quality gates.

**Priority:** Risk=5 Complexity=4 Value-unlock=5 Dependency=5 | Total=19/20

**Branch name:** `feature/b-mendoza-bedrock-5-task-1-define-the-git-recovery-contract-and-sna`

**Base branch:** `main`

**Was:** Task A | **Rationale:** Resolve the recovery boundary before capture or destructive restore code.

**Objective:** Choose the smallest git method that preserves the required state. Record its behavior and limits before implementation.

**Relevant requirements and context:** The git checklist requires a method paragraph and a record with ID, repository path, time, HEAD, branch, and state ref. HEAD, the index, and the work tree can differ. A single commit of the work tree does not by itself describe every required state. The existing Go service has no snapshot contract.

- Traces to: Description / `Git snapshot and rollback`, method, package, record, capture, restore, and local JSON checklist items; Description / `Open questions`, git method, ignored files, and record location; scope decisions 1 and 2; approved Decisions Log / TQ-1-1, CQ1, CQ1a, CQ2, CQ3, and resolved DQ-1-a.

**Questions to answer before starting:** None. The developer answered DQ-1-a on 2026-11-03, before Phase 5. Use repository-root `bedrock.yaml` and read only `snapshot.include_ignored`, a list of paths. The later policy file extends this same file. This slice adds no other policy behavior. A repeatable per-snapshot CLI flag replaces the list for one run under CQ1a. [DECISION DQ-1-a — resolved: use repository-root `bedrock.yaml` with `snapshot.include_ignored`; the later policy file extends the same file.] TQ-1-1 is confirmed. Evaluate private git objects retained by hidden refs first, compare a private-copy method, and record a one-paragraph choice that meets CQ1, CQ1a, and CQ2. No candidate may change the shared stash stack. If none meets the contract, stop Task 1 and report the gap.

**Implementation notes:** Follow TQ-1-1's evaluation order without changing the shared stash stack. Define separate saved index and work-tree states. Capture tracked files, non-ignored untracked files, and only the selected ignored paths. Keep excluded ignored paths unchanged on rollback. Define the default path list in repository-root `bedrock.yaml` under `snapshot.include_ignored` and the repeatable CLI replacement behavior under CQ1a. This slice reads only that key and adds no other policy behavior. The later policy file extends the same file. Retain the effective path set with each snapshot so later config changes cannot change its recovery scope. State that this is not a full filesystem backup and that captured secrets remain in local private git objects for the snapshot lifetime. Apply CQ2's ordinary-repository boundary, pre-change rejections, preserved modes and symlinks, and unrelated-ref protection. Define the repository lookup used by `Rollback(id)` so a new process can find the intended local store. Define how IDs and stored paths cannot select files or refs outside that store. Define CQ3's result fields for agents, including unavailable snapshot IDs before capture has produced one. Do not invent an ID for a snapshot that does not exist. Specify required Git availability and no-change validation errors. Write the planned contract and one-paragraph method choice in new `docs/git-recovery.md`. Start it with a `> **Design.**` banner, as in `docs/extensions.md` and `docs/receipts-audit.md`. Add one link under `## Docs` in `archive/README.md`. Leave `cli/docs/architecture.md` and `docs/architecture.md` unchanged in Task 1. CLAUDE.md defines factual references as descriptions of current code, not requirements. Tasks 2 through 8 update those references as code lands. If neither candidate meets CQ1, CQ1a, and CQ2, stop and report the gap.

**Definition of done:**

- [ ] `docs/git-recovery.md` starts with a `> **Design.**` banner. A reviewable paragraph chooses one method and explains why the other candidates do not better meet this slice. `archive/README.md` links to it under `## Docs`. Both architecture references remain unchanged in this task.
- [ ] The record fields include all six fields from the issue and any extra state references needed to retain the index and untracked data.
- [ ] The contract distinguishes HEAD, the saved branch ref, index state, tracked work-tree state, untracked files, and ignored files.
- [ ] The contract defines CQ2's supported repository, pre-change rejections, preserved executable modes and symlinks, excluded filesystem metadata, and protection of unrelated refs.
- [ ] The contract defines local record lookup, required no-change errors, and the per-snapshot path set that controls later recovery.
- [ ] DQ-1-a has an explicit answer. The YAML default list and repeatable CLI replacement behavior meet CQ1a without adding policy behavior.
- [ ] The documented boundary states that this is not a full filesystem backup and that captured secrets remain in local private git objects for the snapshot lifetime.
- [ ] The chosen method meets CQ1, CQ1a, and CQ2. No candidate changes the shared stash stack. If none fits, Task 1 stops with a reported gap.
- [ ] CQ3's result fields and overlap rejection are part of the contract. Any remaining uncertainty stays explicit.

**Likely files / artifacts affected:** New `docs/git-recovery.md` for the planned contract and one-paragraph method choice; one link under `## Docs` in `archive/README.md`. Start the new document with a `> **Design.**` banner. Leave `cli/docs/architecture.md` and `docs/architecture.md` unchanged until Tasks 2 through 8 add code. Read `cli/main.go`, `cli/internal/config/config.go`, and `cli/Taskfile.yml` as context only. Proposed types in `cli/internal/snapshot/` belong to the following implementation task.

**Dependencies / prerequisites:**

- **Hard:** None. This task is independent of other tasks.
- **Soft:** None.
- **Parallel with:** None.
- DQ-1-a is resolved. Use repository-root `bedrock.yaml` with the `snapshot.include_ignored` path list. Do not ask it again. Stop if no candidate meets CQ1, CQ1a, and CQ2 without changing the shared stash stack.

**Dependency rationale:** This task has no task prerequisite. CQ1, CQ1a, CQ2, CQ3, and TQ-1-1 are approved. The developer resolved DQ-1-a before Phase 5, so the method contract has a defined config boundary.

## Task 2: Capture and persist git snapshots
GitHub Task Issue: b-mendoza/bedrock#12

**Priority:** Risk=5 Complexity=5 Value-unlock=5 Dependency=5 | Total=20/20

**Branch name:** `feature/b-mendoza-bedrock-5-task-2-capture-and-persist-git-snapshots`

**Base branch:** `feature/b-mendoza-bedrock-5-task-1-define-the-git-recovery-contract-and-sna`

**Was:** Task B | **Rationale:** Capture supplies the durable state that every restore needs.

**Objective:** Implement `Snapshot(repoPath)` for the approved repository boundary. Return an ID only when the snapshot data and record are usable by a later process.

**Relevant requirements and context:** The snapshot must preserve the saved HEAD, branch, index, work tree, non-ignored untracked files, and selected ignored paths under CQ1 and CQ2. CQ1a defines YAML defaults and a replacing CLI list. Records live under `.git/bedrock/`. This task depends on Task 1. The issue needs local persistence, not an in-memory demo.

- Traces to: Description / `Git snapshot and rollback`, snapshot package, snapshot record, `Snapshot(repoPath)`, local JSON records, and temporary-repository capture test; approved Decisions Log / CQ1, CQ1a, CQ2, and deferred DQ-2-1.

**Questions to answer before starting:** DQ-2-1. Which failure-safe publication order fits Task 1's chosen objects and JSON records? If an intermediate write fails, specify which incomplete private artifacts can remain and how callers avoid treating them as a valid snapshot. Publishing private state before the validated record remains a proposal, not a decision. [DEFERRED: ask before Task 2 execution.]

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

**Dependencies / prerequisites:**

- **Hard:** Task 1.
- **Soft:** None.
- **Parallel with:** None.
- Answer DQ-2-1 before Task 2 execution.

**Dependency rationale:** Task 1 supplies the approved state contract and method. Answer DQ-2-1 before capture implementation. Capture accepts the effective ignored-path set; it does not wait for Task 5's command parser.

## Task 3: Restore the saved git state
GitHub Task Issue: b-mendoza/bedrock#13

**Priority:** Risk=5 Complexity=5 Value-unlock=5 Dependency=5 | Total=20/20

**Branch name:** `feature/b-mendoza-bedrock-5-task-3-restore-the-saved-git-state`

**Base branch:** `feature/b-mendoza-bedrock-5-task-2-capture-and-persist-git-snapshots`

**Was:** Task C | **Rationale:** Prove the highest-risk state change before log and command integration.

**Objective:** Implement `Rollback(id)` against durable local snapshots. Restore every state component in Task 1's contract without changing unrelated repositories or refs.

**Relevant requirements and context:** Under CQ1 and CQ2, rollback must restore HEAD, the saved branch, index, work tree, non-ignored untracked files, and the ignored paths selected at capture. Preserve executable modes and symlinks, leave other ignored paths unchanged, and never rewrite unrelated refs. Unknown IDs must change nothing. Repeating rollback must produce the same restored repository state. This task depends on Tasks 1 and 2.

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

**Dependencies / prerequisites:**

- **Hard:** Task 1.
- **Hard:** Task 2.
- **Soft:** None.
- **Parallel with:** None.
- Answer DQ-3-1 before Task 3 execution.

**Dependency rationale:** Task 1 defines what destructive restore may change. Task 2 supplies the durable record and saved state that restore reads. Answer DQ-3-1 before restore implementation.

## Task 4: Record git snapshot and rollback operations locally
GitHub Task Issue: b-mendoza/bedrock#14

**Priority:** Risk=4 Complexity=4 Value-unlock=4 Dependency=4 | Total=16/20

**Branch name:** `feature/b-mendoza-bedrock-5-task-4-record-git-snapshot-and-rollback-operati`

**Base branch:** `feature/b-mendoza-bedrock-5-task-3-restore-the-saved-git-state`

**Was:** Task D | **Rationale:** Add CQ3 results and failed-attempt records with a lock across the state change and append.

**Objective:** Append one local record for each completed snapshot or rollback operation and attempt to record failed attempts. Reject overlap and report failures without hiding what took effect.

**Relevant requirements and context:** The issue permits an unsigned append-only log. It does not request signatures, hash chains, verification, sessions, or remote telemetry. This task depends on Tasks 2 and 3 and implements the approved CQ3 semantics.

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

**Dependencies / prerequisites:**

- **Hard:** Task 2.
- **Hard:** Task 3.
- **Soft:** None.
- **Parallel with:** None.

**Dependency rationale:** Tasks 2 and 3 supply the operations whose results the log must record. CQ3 defines failure and overlap behavior; it is not an open approval point. Task 1 supplies the contract that capture and restore already follow.

## Task 5: Expose local snapshot and rollback commands
GitHub Task Issue: b-mendoza/bedrock#15

**Priority:** Risk=3 Complexity=4 Value-unlock=5 Dependency=4 | Total=16/20

**Branch name:** `feature/b-mendoza-bedrock-5-task-5-expose-local-snapshot-and-rollback-comma`

**Base branch:** `feature/b-mendoza-bedrock-5-task-4-record-git-snapshot-and-rollback-operati`

**Was:** Task E | **Rationale:** Expose the complete operations, CQ1a path selection, and CQ3 results before command-level checks.

**Objective:** Add a small command entry point that developers and agents can use to create a snapshot and restore it by ID. Keep the existing HTTP service behavior intact.

**Relevant requirements and context:** The issue allows subcommands or a test harness if a CLI change is too large. `cli/main.go` currently runs the HTTP server without command dispatch. Its `run` function calls `config.Load()` and creates PostHog clients. `cli/Taskfile.yml` builds the binary as `bedrock`. This task depends on Tasks 2 through 4.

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

**Dependencies / prerequisites:**

- **Hard:** Task 2.
- **Hard:** Task 3.
- **Hard:** Task 4.
- **Soft:** None.
- **Parallel with:** None.
- Answer DQ-5-a before Task 5 execution.

**Dependency rationale:** Tasks 2 through 4 supply capture, restore, and operation records. Task 1 supplies the config boundary through these dependencies. Answer DQ-5-a before implementing command output. The command parser passes the effective path list to capture without reversing the dependency.

## Task 6: Prove the git slice through regression tests and CI
GitHub Task Issue: b-mendoza/bedrock#16

**Priority:** Risk=4 Complexity=4 Value-unlock=5 Dependency=4 | Total=17/20

**Branch name:** `feature/b-mendoza-bedrock-5-task-6-prove-the-git-slice-through-regression-t`

**Base branch:** `feature/b-mendoza-bedrock-5-task-5-expose-local-snapshot-and-rollback-comma`

**Was:** Task F | **Rationale:** Prove persisted recovery and log behavior through the command boundary.

**Objective:** Make the full git recovery contract run through the real command boundary and required backend CI checks.

**Relevant requirements and context:** The issue requires tests in CI. Package tests alone do not prove command dispatch, persisted ID lookup, or log integration. `.github/workflows/backend-checks.yaml` runs the backend Taskfile lint and race-enabled test commands. This task depends on Tasks 2 through 5.

- Traces to: Description / `Git snapshot and rollback`, all four required test scenarios; Description / `Done means`, tests pass in CI; approved Decisions Log / CQ1, CQ1a, CQ2, and CQ3.

**Questions to answer before starting:** None. Task 1 defines the state contract. Use command and package tests already added before creating more fixtures.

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

**Dependencies / prerequisites:**

- **Hard:** Task 2.
- **Hard:** Task 3.
- **Hard:** Task 4.
- **Hard:** Task 5.
- **Soft:** None.
- **Parallel with:** None.

**Dependency rationale:** Tasks 2 through 5 supply the package and command behavior under test. This task proves their integration rather than duplicating their unit tests.

## Task 7: Keep landing claims within the implemented slice
GitHub Task Issue: b-mendoza/bedrock#17

**Priority:** Risk=2 Complexity=2 Value-unlock=3 Dependency=3 | Total=10/20

**Branch name:** `feature/b-mendoza-bedrock-5-task-7-keep-landing-claims-within-the-implement`

**Base branch:** `feature/b-mendoza-bedrock-5-task-6-prove-the-git-slice-through-regression-t`

**Was:** Task G | **Rationale:** Review claims against tested behavior before the git delivery gate closes.

**Objective:** Check the landing's snapshot and rollback claims against the completed git behavior. Change only statements that would be false or misleading at the delivery point.

**Relevant requirements and context:** The issue requires application and landing text to match the code. Current landing modules label the flow and security guarantees as planned. The current illustrative command is `actalog undo <snapshot-id>`, not the existing binary name. It may stay only if the copy clearly distinguishes the proposed future flow from the working local `bedrock` command. This task depends on Tasks 5 and 6.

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

**Dependencies / prerequisites:**

- **Hard:** Task 5.
- **Hard:** Task 6.
- **Soft:** None.
- **Parallel with:** None.

**Dependency rationale:** Task 5 supplies the actual command and output. Task 6 supplies the tested behavior against which this task checks public claims. Unmerged stack work does not establish public shipment.

## Task 8: Deliver the scripted git demo and close the git gate
GitHub Task Issue: b-mendoza/bedrock#18

**Priority:** Risk=3 Complexity=3 Value-unlock=5 Dependency=5 | Total=16/20

**Branch name:** `feature/b-mendoza-bedrock-5-task-8-deliver-the-scripted-git-demo-and-close`

**Base branch:** `feature/b-mendoza-bedrock-5-task-7-keep-landing-claims-within-the-implement`

**Was:** Task H | **Rationale:** Close the complete git gate on the Task 8 branch before any database work starts.

**Objective:** Give the user a repeatable, short terminal demo with root README steps. Close the git delivery gate before any Postgres work starts.

**Relevant requirements and context:** The issue asks for a demo under 60 seconds and a clean-clone run. The user replaced the recording task with a script and will record the video personally. There is no root README today. This task depends on Tasks 1 through 7. Under TC1, the completed Task 8 branch and PR in the stack are the git gate before Task 9. The gate does not require a merge to `main`.

- Traces to: Description / `Git snapshot and rollback`, terminal demo and architecture checklist items; Description / `Done means`, clean-clone README demo and CI; scope decisions 1 and 2; approved Decisions Log / TC1, CQ1, CQ1a, CQ2, and CQ3.

**Questions to answer before starting:** None. Use Task 5's actual command and output format. Keep dependency installation and binary build outside the recorded demo interval and state that boundary.

**Implementation notes:** Add a script that creates its own temporary repository, establishes at least two commits, snapshots staged and unstaged work, breaks the repository, invokes rollback, and checks the restored state. Never accept the current checkout as the destructive target. Use synthetic content and explicit Git identity local to the fixture. Clean up only resources the script created. Add a named Taskfile entry for the script and a CI invocation so a clean clone checks the same path as the README. Keep README steps specific to this demo, not a duplicate command inventory. Summarize implemented behavior in both architecture references. Document the YAML default list, CLI replacement rule, and no-source behavior. State CQ2's repository and filesystem limits, the lack of a full filesystem backup, excluded ignored paths, and local private-git-object retention of captured secrets. Explain CQ3's results, append-failure recovery, and lack of crash-atomic or tamper-evidence guarantees. Use synthetic selected and excluded ignored paths in the demo, and verify the recovery boundary. Do not install global hooks merely to run the demo.

**Definition of done:**

- [ ] A proposed `cli/scripts/demo-git-undo.sh` or equivalent script runs non-interactively and exits nonzero on an unproven restore.
- [ ] The root `README.md` gives prerequisites, build steps, the demo command, expected result, CQ1/CQ2 recovery limits, and the CQ1a config/flag rules. It states the local secret-retention warning and gives CQ3's safe recovery guidance.
- [ ] A clean clone can follow the README without copied `.env` files, a PostHog token, or untracked local setup.
- [ ] The prepared terminal scenario completes within the requested 60-second target on the documented test machine. Record the observed duration without claiming a cross-machine speed guarantee.
- [ ] The demo changes only its own temporary repository and leaves the caller's checkout unchanged.
- [ ] `docs/architecture.md` and `cli/docs/architecture.md` match the completed code. Backend lint, tests, build, and the demo CI check pass.
- [ ] The git gate records Tasks 1 through 7 as complete, including required CI, copy review, README, and the scripted demo. The completed Task 8 branch and PR close this gate in the stack. No merge to `main` is required before Task 9.
- [ ] The stack uses one PR per task and merges to `main` in order only after separate authorization. Any unapproved commit, push, or PR step remains visible and is not implied by local checks.
- [ ] No video recording or upload occurs as part of this task.

**Likely files / artifacts affected:** Proposed root `README.md`; proposed `cli/scripts/demo-git-undo.sh`; `cli/Taskfile.yml`; `.github/workflows/backend-checks.yaml`; `docs/architecture.md`; `cli/docs/architecture.md`.

**Dependencies / prerequisites:**

- **Hard:** Task 1.
- **Hard:** Task 2.
- **Hard:** Task 3.
- **Hard:** Task 4.
- **Hard:** Task 5.
- **Hard:** Task 6.
- **Hard:** Task 7.
- **Soft:** None.
- **Parallel with:** None.
- Complete required CI, the claim review, README steps, and the scripted demo. The completed Task 8 branch and PR close the git gate without a merge to main.

**Dependency rationale:** Tasks 1 through 7 must close before the git gate can close. The script needs the tested command, and delivery needs the claim review. TC1 places the completed git gate on this branch and PR; it does not require a merge to main.

## Task 9: Choose the local Postgres method and build its test fixture
GitHub Task Issue: b-mendoza/bedrock#19

**Priority:** Risk=5 Complexity=4 Value-unlock=5 Dependency=5 | Total=19/20

**Branch name:** `feature/b-mendoza-bedrock-5-task-9-choose-the-local-postgres-method-and-bui`

**Base branch:** `feature/b-mendoza-bedrock-5-task-8-deliver-the-scripted-git-demo-and-close`

**Was:** Task I | **Rationale:** Resolve database restore risk after the Task 8 branch closes the git gate.

**Objective:** Choose one local database snapshot method and make a disposable Docker fixture available to its explicit test command.

**Relevant requirements and context:** The issue permits `pg_dump` or a template database copy. It requires local Docker tests and puts Postgres after completed git work. `docker-compose.yml` currently defines only backend and frontend services. This task depends on Task 8 and cannot start while its git gate is open. The completed Task 8 branch and PR in the stack satisfy the gate without a merge to `main`.

- Traces to: Description / `Postgres (only if git is done)`, local Docker fixture and method choice; scope decision 1; approved Decisions Log / TC1 and deferred DQ-9-1.

**Fixture input (user decision, 2026-11-03):** The user offered a local PostgreSQL 14.24 custom-format dump of an `investigate` database (13 tables, 4 enums, trigger functions, about 30 triggers, foreign keys with `ON DELETE CASCADE`; no data rows except 20 `schema_migrations` versions). Do not commit that schema or dump. Commit a synthetic schema with the same shape (enums, triggers, cascading foreign keys) under neutral names, and a seed script that generates synthetic rows across related tables. The user's dump may serve only for optional local runs outside CI. Use a Postgres 14 or newer server and client.

**Questions to answer before starting:** DQ-9-1. Does a logical dump and restore meet the one-database test's schema and row requirements? Where will the local snapshot record and dump live? How will the test prevent operations against a non-fixture database? Define ownership, active-connection, and restore-loss limits. Comparing `pg_dump` first remains a proposal, not a method decision. If it does not fit, assess the template method and explain why. [DEFERRED: ask before Task 9 execution.]

**Implementation notes:** Use one disposable instance and synthetic database content. Prefer a dedicated test Compose file over adding Postgres to every developer's normal application startup. Choose client and server compatibility during execution. Keep that choice in the fixture configuration, not a general guide. Add a named backend test task and required CI setup for the database suite. A separate integration test selection is acceptable if CI always invokes it. Do not use `t.Skip` or a hidden fallback when Docker is absent. Give startup and cleanup bounded lifetimes. Do not broaden the normal HTTP configuration with mandatory database values it does not use.

**Definition of done:**

- [ ] One approved method, snapshot-store location, database identity contract, and destructive restore boundary are recorded.
- [ ] The fixture starts a local Postgres instance, waits for observable readiness, and removes only its own resources.
- [ ] Missing Docker, incompatible clients, startup failure, and timeout fail the explicit database check visibly.
- [ ] The fixture and CI use synthetic credentials only. No dump, credential file, or real database content enters version control.
- [ ] The backend manifest and CI name the database check. Existing git tests and demo still run independently.

**Likely files / artifacts affected:** Proposed `cli/compose.postgres-test.yml` or equivalent fixture; proposed fixture code under `cli/internal/postgres/`; `cli/Taskfile.yml`; `.github/workflows/backend-checks.yaml`; `cli/docs/architecture.md` for the planned method paragraph. `docker-compose.yml` is context unless a dedicated fixture proves insufficient.

**Dependencies / prerequisites:**

- **Hard:** Task 8.
- **Soft:** None.
- **Parallel with:** None.
- The Task 8 branch and PR must close the complete git gate. Answer DQ-9-1 before Task 9 execution. Ask the user before deferring Postgres.

**Dependency rationale:** TC1 requires the completed Task 8 branch and PR before any Postgres work. Its required checks and delivery evidence must pass. The Task 8 PR need not merge to main first. Answer DQ-9-1 before selecting the method and fixture.

## Task 10: Implement local Postgres snapshot and rollback
GitHub Task Issue: b-mendoza/bedrock#20

**Priority:** Risk=5 Complexity=5 Value-unlock=5 Dependency=5 | Total=20/20

**Branch name:** `feature/b-mendoza-bedrock-5-task-10-implement-local-postgres-snapshot-and-ro`

**Base branch:** `feature/b-mendoza-bedrock-5-task-9-choose-the-local-postgres-method-and-bui`

**Was:** Task J | **Rationale:** Implement only the database method and target boundary already selected.

**Objective:** Persist and restore one local database with the method chosen in Task 9.

**Relevant requirements and context:** The issue asks for `Snapshot(db)` and `Rollback(id)` for the selected method. It does not ask for cloud branches, SQL interception, a database policy engine, or a production restore service. This task depends on Task 8 and Task 9.

- Traces to: Description / `Postgres (only if git is done)`, snapshot and rollback implementation; Description / `Out of scope for now`, provider targets, policy, and interception; approved Decisions Log / CQ3.

**Questions to answer before starting:** None beyond Task 9's method and database identity contract. If the selected method cannot restore the test database without altering other databases, return to that decision before implementing a workaround.

**Implementation notes:** Keep explicit Postgres use cases in a proposed `cli/internal/postgres/` package. Reuse a low-level mechanism only where the code needs it; do not generalize the git application code into a target framework. Persist the database identity and snapshot reference without credentials. Validate the selected snapshot and destination before restore. Keep incomplete snapshots unavailable as success IDs. Use bounded commands and report both restore and cleanup failures. Apply CQ3 to these operations too: log completed operations and attempt to log failures, reject overlap with a lock across the state change and append, and retain the snapshot after an append failure. Every result states what took effect, snapshot and operation IDs or explicit unavailability, the failure cause or no failure, and the next safe action. Do not claim crash-atomic or tamper-evident behavior. Define a package-level or minimal test-command entry point for Task 11; a new public database CLI is not required by the issue. Keep local dumps out of remote telemetry and out of the git snapshot store unless Task 9 explicitly chooses and justifies a shared location.

**Definition of done:**

- [ ] The selected database method produces durable snapshot data and a typed record that a later invocation can resolve.
- [ ] Rollback restores the intended database schema and rows to that saved state.
- [ ] Invalid ID, missing snapshot data, and a destination outside the approved local fixture boundary fail before destructive work.
- [ ] Failed capture and restore preserve recovery information and return CQ3's result fields. Tests prove retained snapshots and an explicit took-effect error after append failure, best-effort failure logging, and overlap rejection across state change and append.
- [ ] Credentials and database payloads do not appear in logs or error output intended for remote telemetry.
- [ ] Affected tests and backend lint pass. Both architecture references describe the new local target and its limits.

**Likely files / artifacts affected:** Proposed code and tests under `cli/internal/postgres/`; a minimal proposed test command only if the fixture needs one; `cli/internal/config/config.go` only if new environment input is necessary; `docs/architecture.md`; `cli/docs/architecture.md`.

**Dependencies / prerequisites:**

- **Hard:** Task 8.
- **Hard:** Task 9.
- **Soft:** None.
- **Parallel with:** None.
- The completed git gate in Task 8 must remain satisfied.

**Dependency rationale:** Task 8 is the mandatory git gate. Task 9 supplies the selected method, disposable fixture, store location, and allowed database identity. CQ3 already applies through the completed git contract and log work.

## Task 11: Prove Postgres recovery and finish the local demo documentation
GitHub Task Issue: b-mendoza/bedrock#21

**Priority:** Risk=4 Complexity=4 Value-unlock=5 Dependency=3 | Total=16/20

**Branch name:** `feature/b-mendoza-bedrock-5-task-11-prove-postgres-recovery-and-finish-the-l`

**Base branch:** `feature/b-mendoza-bedrock-5-task-10-implement-local-postgres-snapshot-and-ro`

**Was:** Task K | **Rationale:** Prove database recovery and finish the local delivery evidence.

**Objective:** Run the required database destruction-and-restore test in CI. Finish the README and architecture references without weakening the completed git slice.

**Relevant requirements and context:** The issue's database scenario creates a table with rows, snapshots the database, drops the table, restores, and checks the rows. The overall delivery requires CI and reproducible demo steps. This task depends on Task 8 and Tasks 9 and 10.

- Traces to: Description / `Postgres (only if git is done)`, `DROP TABLE` and row recovery test; Description / `Done means`, CI, README reproducibility, and accurate feature claims; scope decision 2; approved Decisions Log / CQ3.

**Questions to answer before starting:** None. Task 9's method defines the test boundary. Any new failure to preserve required schema or data is an implementation gap, not permission to narrow the asserted result.

**Implementation notes:** Run the public Postgres use cases against the real disposable fixture. Verify the restored schema and row values through an independent database read. Include restore-failure and wrong-target assertions where the implementation makes those decisions. Verify CQ3's success and failure result information, append-failure behavior, retained snapshots, and overlap rejection without weakening the git tests. Invoke the selected integration test from the required CI path rather than leaving it as an optional developer command. Extend README steps with the local database prerequisite, test or demo entry point, expected output, and data-loss limits. Keep the short git recording script intact; the issue does not require a second video. Recheck Task 7's claim distinctions if any local Postgres statement would now be misleading. Do not change accurate planned provider or signed-log copy.

**Definition of done:**

- [ ] A real local Postgres test creates a table and known rows, takes a snapshot, executes `DROP TABLE`, restores by ID, and verifies the schema and exact rows.
- [ ] The test uses the implemented snapshot and rollback path, not only a direct dump/restore command that bypasses it. It checks CQ3's result information and operation-record failure behavior.
- [ ] The database CI check is required and fails visibly if setup, restore, assertions, or cleanup fail. It contains no hidden skips.
- [ ] The existing backend lint and race-enabled suite, git command tests, and git demo remain passing.
- [ ] The README database steps run from a clean clone with the declared local prerequisites and synthetic data.
- [ ] Both architecture references distinguish implemented local git and Postgres behavior from the excluded signed log, provider branches, interception, and hosted features.
- [ ] Application and landing claims remain accurate. Apply Task 7's frontend checks again only if this task changes frontend source.
- [ ] Final evidence names the checks actually run, their results, and any remaining coverage or delivery gap. Local test success does not imply a merge, deployment, or video recording.

**Likely files / artifacts affected:** Proposed integration tests under `cli/internal/postgres/`; `cli/Taskfile.yml`; `.github/workflows/backend-checks.yaml`; root `README.md`; `docs/architecture.md`; `cli/docs/architecture.md`. Existing landing status copy and its tests only if the final claim review finds a specific mismatch.

**Dependencies / prerequisites:**

- **Hard:** Task 8.
- **Hard:** Task 9.
- **Hard:** Task 10.
- **Soft:** None.
- **Parallel with:** None.
- The completed git gate in Task 8 must remain satisfied.

**Dependency rationale:** Task 8 preserves the completed git gate. Tasks 9 and 10 supply the fixture and implemented database path that the recovery test must use.

## Notes

### Coverage and order

The plan has eleven tasks. Task 1 settles the safety contract. Tasks 2 through 6 implement and prove git behavior. Task 7 owns the separate frontend claim check. Task 8 delivers the short script and README and closes the git gate. Tasks 9 through 11 add local Postgres only after that gate. Tests accompany implementation tasks; Tasks 6 and 11 prove the command and database integration boundaries rather than repeating package coverage.

The issue lists no concrete child issues, so there is no child issue to map or consolidate. It lists no linked issue dependency. Task dependencies above come from the code flow and the user's git-first decision. Stage 2 preserves the eleven task titles and their A-to-K order as Tasks 1 through 11. It keeps every existing deterministic branch name. The execution summary states each base branch and TC1's stacked-branch and ordered-merge rules. This plan assigns branch names but creates no branches or child issues.

The issue has no separate acceptance-criteria text. Its checklist supplies the completion tests. Git capture maps to Task 2. Complete restore, the destructive reset, unknown ID, and repeat restore map to Tasks 3 and 6. Local operation records map to Task 4. The CLI maps to Task 5. Current feature claims map to Task 7 and the final check in Task 11. README, script, and architecture delivery map to Task 8. Docker, the database method, database operations, and `DROP TABLE` recovery map to Tasks 9 through 11.

### Explicit deferrals

The broader `Planned (design, not built)` list does not enlarge the approved first slice. Manual local snapshots and rollback are included. Automatic pre-action capture, harness launch, proxy interception, policy decisions, approvals, signed session logs, verification, provider branches, object-store versions, and the timeline remain deferred. CQ1a permits only a dedicated ignored-path YAML config file and its per-snapshot replacing CLI flag, not the planned policy system. The database demonstration uses a disposable local database, not the issue's later production-database scenario.

The `Direction (not built)` section remains product context. No identity, access, delegation, credential, revocation, commerce, or payment implementation enters these tasks. All exclusions in constraints 13 through 15 apply even if archive documents describe a broader MVP. The video remains the user's work. README creation is explicit scope because no root README exists.

### Code facts and limits of this plan

`cli/main.go` currently exposes the HTTP path only. `config.Load()` validates HTTP and telemetry configuration. The command work must not make local recovery depend on that configuration. `cli/Taskfile.yml` already supplies lint, tests, and build tasks. The analyzer command covers the root package and `internal/...`; a new command outside that set would need an explicit analyzer-scope update. Prefer the smaller existing entry point unless there is a concrete reason not to use it.

The snapshot's placeholder-frontend statement is stale in this checkout. The existing landing already distinguishes planned features. Its future `actalog undo` command is not evidence that such a binary exists. `docs/product-decisions.md` and archive files contain older naming and broader design statements. Preserve them under the explicit rename and archive exclusions rather than treating them as a request for a general documentation rewrite.

No implementation, test run, CI run, destructive experiment, external platform request, or publication occurred during this planning step. This re-plan applies TC1, CQ1, CQ1a, CQ2, CQ3, and confirmed TQ-1-1 from the approved Decisions Log. The developer resolved DQ-1-a before Phase 5. DQ-2-1, DQ-3-1, DQ-5-a, and DQ-9-1 remain deferred to their task critiques. A Stage 1 producer pass does not replace the later independent validation gates.

### CQ2 follow-up issues

The user approved the CQ2 follow-up issues after Phase 4. They are standalone issues, not tasks in this plan: b-mendoza/bedrock#22 (linked worktrees), #23 (submodules), #24 (in-progress operations), #25 (bare repositories), #26 (repositories with no commits), and #27 (sparse checkout and split index).

### Priority and dependency decisions

The critical path has eleven tasks. The Stage 1 dependencies already form a complete sequence. TC1 makes the previous completed task branch the base for each later task. It removes a merge-to-main wait, not a task-completion gate. The existing order and hard edges remain valid. No soft edge or extra hard edge is needed.

CQ1 and CQ2 define the capture and restore boundary. CQ1a adds config defaults and a replacing CLI list. Task 1 defines that boundary, Task 2 captures the supplied effective set, and Task 5 parses the config and flags. This avoids a cycle between capture and command work. CQ3 fixes result, failure-record, and lock requirements before implementation. Task 4 completes the explicit log integration. Task 10 applies the same approved behavior to Postgres. TQ-1-1 fixes the evaluation order in Task 1 without choosing the final method.

Task 4 Complexity rises from 3 to 4. CQ3 adds best-effort failed-attempt records, took-effect errors after append failure, and a lock across the state change and append. Its total rises from 15 to 16. Task 5 Complexity rises from 3 to 4. CQ1a adds YAML validation and replacing CLI path selection, and CQ3 adds required success and failure output. Its total rises from 15 to 16. Other scores remain unchanged. Capture, restore, and Postgres implementation already had maximum risk and complexity scores. The added tests and copy boundaries do not change their dependency order or the other scores.

CQ1, CQ1a, CQ2, CQ3, TC1, and TQ-1-1 are approved. DQ-1-a is resolved. DQ-2-1, DQ-3-1, DQ-5-a, and DQ-9-1 remain deferred to their named task critiques. This producer pass does not replace the independent stage and task validators.

## Dependency Graph

### Critical path

Task 1 -> Task 2 -> Task 3 -> Task 4 -> Task 5 -> Task 6 -> Task 7 -> Task 8 -> Task 9 -> Task 10 -> Task 11

Critical path length: 11 tasks. Task 8 is the complete git delivery gate for every Postgres task. Task 9 starts from the completed Task 8 branch without a merge-to-main wait.

### Parallel groups

None. Parallel group count: 0. Task 1 has no task prerequisite, but it blocks the remaining sequence.

### Dependency matrix

| Task | Branch | Base branch | Hard depends on | Soft depends on | Parallel with |
| ---- | ------ | ----------- | --------------- | --------------- | ------------- |
| 1 | `feature/b-mendoza-bedrock-5-task-1-define-the-git-recovery-contract-and-sna` | `main` | - | - | - |
| 2 | `feature/b-mendoza-bedrock-5-task-2-capture-and-persist-git-snapshots` | `feature/b-mendoza-bedrock-5-task-1-define-the-git-recovery-contract-and-sna` | 1 | - | - |
| 3 | `feature/b-mendoza-bedrock-5-task-3-restore-the-saved-git-state` | `feature/b-mendoza-bedrock-5-task-2-capture-and-persist-git-snapshots` | 1, 2 | - | - |
| 4 | `feature/b-mendoza-bedrock-5-task-4-record-git-snapshot-and-rollback-operati` | `feature/b-mendoza-bedrock-5-task-3-restore-the-saved-git-state` | 2, 3 | - | - |
| 5 | `feature/b-mendoza-bedrock-5-task-5-expose-local-snapshot-and-rollback-comma` | `feature/b-mendoza-bedrock-5-task-4-record-git-snapshot-and-rollback-operati` | 2, 3, 4 | - | - |
| 6 | `feature/b-mendoza-bedrock-5-task-6-prove-the-git-slice-through-regression-t` | `feature/b-mendoza-bedrock-5-task-5-expose-local-snapshot-and-rollback-comma` | 2, 3, 4, 5 | - | - |
| 7 | `feature/b-mendoza-bedrock-5-task-7-keep-landing-claims-within-the-implement` | `feature/b-mendoza-bedrock-5-task-6-prove-the-git-slice-through-regression-t` | 5, 6 | - | - |
| 8 | `feature/b-mendoza-bedrock-5-task-8-deliver-the-scripted-git-demo-and-close` | `feature/b-mendoza-bedrock-5-task-7-keep-landing-claims-within-the-implement` | 1, 2, 3, 4, 5, 6, 7 | - | - |
| 9 | `feature/b-mendoza-bedrock-5-task-9-choose-the-local-postgres-method-and-bui` | `feature/b-mendoza-bedrock-5-task-8-deliver-the-scripted-git-demo-and-close` | 8 | - | - |
| 10 | `feature/b-mendoza-bedrock-5-task-10-implement-local-postgres-snapshot-and-ro` | `feature/b-mendoza-bedrock-5-task-9-choose-the-local-postgres-method-and-bui` | 8, 9 | - | - |
| 11 | `feature/b-mendoza-bedrock-5-task-11-prove-postgres-recovery-and-finish-the-l` | `feature/b-mendoza-bedrock-5-task-10-implement-local-postgres-snapshot-and-ro` | 8, 9, 10 | - | - |

---

## Validation Report

> Validated on: 2026-11-03 01:37 UTC
> ISSUE_SLUG: b-mendoza-bedrock-5

This report replaces the validation from before upfront clarification. It validates the Stage 2 re-plan against the snapshot and the approved scope and decisions. The validation does not authorize implementation or publication.

### Summary

| Result | Count |
| ------ | ----- |
| PASS | 20 |
| WARN | 0 |
| FAIL | 0 |

### Check Results

| # | Check | Result | Notes |
| --- | --- | --- | --- |
| 1 | Requirement coverage | PASS | Tasks 1 through 8 cover the approved git slice. Tasks 9 through 11 cover local Postgres after the Task 8 gate. TC1 replaces the single-commit delivery plan with stacked task PRs. The approved exclusions are not gaps. |
| 2 | Acceptance criteria mapping | PASS | The snapshot has no separate acceptance criteria. Its git checklist maps to the definitions of done in Tasks 1 through 8. Docker, method choice, database operations, and row recovery map to Tasks 9 through 11. Tasks 7, 8, and 11 cover accurate claims, README steps, and delivery checks. |
| 3 | Child issue coverage | PASS | The snapshot lists no child issues. CQ2 follow-up issues remain pending Phase 4 approval; they are not retrieved child issues or created issues. |
| 4 | Actionable comments | PASS | The snapshot lists no comments. No actionable comment needs a task mapping. |
| 5 | Carried-forward task fields | PASS | All eleven tasks have an objective, requirements and context, questions, implementation notes, definition of done, affected files, and a Traces to reference. |
| 6 | Dependency annotations | PASS | All eleven tasks have explicit hard, soft, and parallel annotations. Each dependency rationale follows Dependencies / prerequisites. DQ-1-a is resolved by Task 1 clarification. The four other deferred questions remain task prerequisites. |
| 7 | Priority annotations | PASS | All eleven tasks state Risk, Complexity, Value unlock, Dependency, and a correct total. The summary and task scores agree. The plan explains the revised scores for Tasks 4 and 5. |
| 8 | Branch presence | PASS | All eleven tasks name a branch. Each name agrees with its execution-summary row and dependency-matrix row. Each task also names its TC1 base branch. |
| 9 | Sequential numbering | PASS | Task numbers run from 1 through 11 without gaps or duplicates. The execution summary and dependency matrix use the same numbers. |
| 10 | Execution Order Summary | PASS | The complete summary follows Issue Summary and precedes Problem Framing. It lists all task branches, base branches, titles, scores, and ordering reasons. Its TC1 rules allow the next task before the previous PR merges. |
| 11 | Dependency Graph | PASS | The graph includes the eleven-task critical path, zero parallel groups, and a complete dependency matrix. It identifies Task 8 as the git gate before Postgres. |
| 12 | Circular dependencies | PASS | Every hard edge points to an earlier task. The graph has no cycle. Task 2 accepts an effective ignored-path set, so it does not depend on the parser added in Task 5. |
| 13 | Hard dependency targets | PASS | Every hard dependency names an existing task. The dependency matrix matches each task annotation. Every TC1 base branch is main or the preceding task branch. |
| 14 | Hard dependency order | PASS | Every hard prerequisite precedes its dependent task. Tasks 9 through 11 depend on the completed Task 8 gate. This gate needs the required checks and delivery evidence, not a merge to main. |
| 15 | Objective uniqueness | PASS | All eleven objectives differ. Tasks 6 and 11 prove integration behavior; they do not replace the tests that accompany implementation. The claim review and scripted demo have separate outcomes. |
| 16 | Question separation | PASS | Cross-Cutting Open Questions contains no open questions. CQ1, CQ1a, CQ2, and CQ3 are approved constraints. DQ-1-a has a recorded answer in Task 1. DQ-2-1, DQ-3-1, DQ-5-a, and DQ-9-1 remain in their assigned task fields. The preserved Decisions Log retains their decision history. |
| 17 | Definition-of-done specificity | PASS | Definitions of done name saved-state comparisons, failure results, config precedence, lock behavior, tests, CI results, or delivery evidence. None relies only on a vague completion claim. |
| 18 | Task count | PASS | Eleven tasks separate the git contract, capture, restore, log, command, integration checks, claim review, and scripted demo from three Postgres steps. This fits the approved scope and TC1 delivery plan. |
| 19 | Implementation-note completeness | PASS | Every task has concrete implementation notes. None has empty notes or a TBD placeholder. Unresolved choices remain explicit task prerequisites rather than assumed answers. |
| 20 | Deterministic branch contract | PASS | All eleven names exactly match feature/, the lowercase issue slug, the final task number, and the required 40-character title-slug algorithm. git check-ref-format --branch accepts every name. Current-Child-Issue Mode is not active. Unchanged tasks retain their prior branch names. |

### Fixes Applied

The Stage 2 plan text, task order, and branch names remain unchanged. The existing Phase 3 Decisions Log moves after this report to preserve the required plan heading order. Its text remains unchanged. This report replaces the earlier validation report.

### Unresolved Issues

None of the twenty checks failed. The developer resolved DQ-1-a before Phase 5. DQ-2-1, DQ-3-1, DQ-5-a, and DQ-9-1 still need answers before their assigned tasks start. This validation does not approve a proposed answer. CQ2 follow-up issue creation still needs Phase 4 approval.

### Warnings

None.

## Decisions Log

Decisions below record the developer's answers from 2026-11-03. Iteration 1 used upfront mode. The Phase 2 re-plan has applied TC1, CQ1, CQ1a, CQ2, CQ3, and TQ-1-1. Upfront iteration 2 completed with no new decisions. Its critique and manifest contained no items to ask. The re-plan is no longer pending. This record does not authorize implementation or platform writes.

| Iteration | Scope | Item ID | Category | Outcome | Summary | Re-plan | Artifact |
| --------- | ----- | ------- | -------- | ------- | ------- | ------- | -------- |
| 1 | Plan-wide | TC1 | critique | revised | Use one PR per task on stacked branches. Base each task after Task 1 on the previous task branch. Merge the stack to `main` in order. The completed Task 8 branch and PR are the git gate before Task 9, not a merge to `main`. The developer prefers per-task review with stacked branches. This decision grants no permission to commit, push, or create a PR. | Yes | - |
| 1 | Plan-wide | CQ1 | cross-cutting | revised | Capture tracked files, non-ignored untracked files, and a defined set of ignored paths. Leave other ignored paths uncaptured and unchanged on rollback. State that this is not a full filesystem backup. Captured paths can contain secrets that stay in local private git objects for the snapshot's lifetime. | Yes | - |
| 1 | Plan-wide | CQ1a | cross-cutting | revised | Add a small dedicated YAML config file for the default ignored-path list. A repeatable per-snapshot CLI flag replaces, not merges with, the config list for that run. Without the flag, use the config list. With neither source, capture no ignored paths. The developer accepts this config file despite the issue's policy-file exclusion. | Yes | - |
| 1 | Plan-wide | CQ2 | cross-cutting | confirmed | Support one ordinary non-bare repository with existing commits and no concurrent writer. Reject linked worktrees, submodules, in-progress Git operations, and unsupported index forms before any change. Preserve HEAD, branch, index, work tree, included untracked and ignored state, executable modes, and symlinks. Do not promise ownership, timestamps, ACLs, or extended attributes. Never rewrite unrelated refs. Record the requested support issues as pending Phase 4 approval, not as created issues. | No | - |
| 1 | Plan-wide | CQ3 | cross-cutting | revised | Log completed operations and failed attempts best effort. After a successful state change and failed append, return an error that says the change took effect and retain the snapshot. Reject overlap with a lock across state change and append. Every result must state what took effect, snapshot and operation IDs, the failure cause, and the next safe command or recovery action. Make no crash-atomic or tamper-evidence claim. Agents are first-class callers. | Yes | - |
| 1 | Task 1 | TQ-1-1 | task-question | confirmed | Evaluate private git objects retained by hidden refs first. Compare with a private-copy method and record a one-paragraph choice. Require CQ1, CQ1a, and CQ2. No candidate may change the shared stash stack. If no candidate meets the contract, stop Task 1 and report the gap. | No | - |
| 1 | Task 1 | TASK-1-DECISIONS | critique | resolved | See the per-task decisions file for DQ-1-a and the Task 1 design-document location. | No | docs/b-mendoza-bedrock-5-task-1-decisions.md |

### New deferred questions

These questions are new. No matching question text exists in the original task sections. Record them here for the Phase 2 re-plan rather than replace an unrelated question.

- DQ-1-a. What are the name and location of the YAML config file for the ignored-path list? What is its relationship to the planned `bedrock.yaml` policy file? [DECISION DQ-1-a — resolved: use repository-root `bedrock.yaml` with the `snapshot.include_ignored` path list; the later policy file extends the same file.] [RESOLVED AS IRRELEVANT — the developer answered before Phase 5; do not ask again]
- DQ-5-a. Does output that an agent can act on need a machine-readable mode, such as `--json`? If so, what is its schema? [DEFERRED — will ask before Task 5 execution]

DQ-2-1, DQ-3-1, and DQ-9-1 remain in their matching task question fields with deferred tags. Their recommended answers remain proposals, not decisions.

### Pending follow-up action

CQ2 includes a request to file GitHub issues for these unsupported repository forms:

- Linked worktrees.
- Submodules.
- In-progress merge, rebase, or cherry-pick operations.
- Bare repositories.
- Repositories with no commits.
- Sparse checkout or split index.

The user approved these issues after Phase 4. They exist as standalone issues b-mendoza/bedrock#22 to #27.

