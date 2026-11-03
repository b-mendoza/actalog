# Execution Brief - b-mendoza-bedrock-5 Task 1: Define the git recovery contract and snapshot method

## Objective

Choose the smallest git snapshot method that preserves the agreed state. Record its behavior and limits before implementation.

## Relevant Requirements and Context

- The source is Task 1 in `docs/b-mendoza-bedrock-5-tasks.md`. Its Decisions Log overrides earlier task wording. The user's later DQ-1-a answer resolves the remaining Task 1 question.
- The parent issue is `b-mendoza/bedrock#5`. Task 1 has GitHub task issue `b-mendoza/bedrock#11`. The `GitHub Task Issues` table records a native sub-issue relationship. This meets the orchestrated Phase 4 requirement without a degraded fallback.
- Task 1 has no hard or soft task dependencies and no parallel task. All Task 1 prerequisite questions are resolved. Choosing the method is the work of this task, not a missing approval.
- Priority is Risk=5, Complexity=4, Value-unlock=5, Dependency=5, Total=19/20.
- The planned branch is `feature/b-mendoza-bedrock-5-task-1-define-the-git-recovery-contract-and-sna`, with base `main`. These names do not authorize git changes.
- The task plan reports that the Go service has no snapshot contract. Check code before stating current implementation facts.
- The git checklist requires a method paragraph and a durable record with ID, repository path, time, HEAD, branch, and state ref. HEAD, the index, and the work tree can contain different versions.
- CQ1 requires tracked files, non-ignored untracked files, and selected ignored paths. Rollback must leave other ignored paths unchanged. This is not a full filesystem backup. Captured paths can contain secrets that remain in local private git objects for the snapshot lifetime.
- CQ2 limits support to one ordinary non-bare repository with existing commits and no concurrent writer. Reject linked worktrees, submodules, in-progress Git operations, and unsupported index forms before any change. Preserve HEAD, branch, index, work tree, included untracked and ignored state, executable modes, and symlinks. Do not promise ownership, timestamps, ACLs, or extended attributes. Never rewrite unrelated refs.
- Git snapshot metadata belongs under `.git/bedrock/`. Define this path for the supported repository form.
- Requirement links are the issue's `Git snapshot and rollback` method, package, record, capture, restore, and local JSON checklist items; its `Open questions` about the method, ignored files, and record location; scope decisions 1 and 2; and approved TQ-1-1, CQ1, CQ1a, CQ2, CQ3, and DQ-1-a.

## Implementation Notes

- Evaluate private git objects retained by hidden refs first. Then compare a private-copy method. Neither candidate may change the shared stash stack. Record one paragraph that chooses a method and explains why the alternatives do not better meet this slice. Stop and report the gap if neither candidate meets CQ1, CQ1a, and CQ2.
- Define separate saved index and work-tree states. Distinguish HEAD, saved branch identity and ref, index state, tracked work-tree state, non-ignored untracked files, and selected ignored paths. Define any additional state refs that the six required record fields need.
- Define the repo-root `bedrock.yaml` contract. In this slice, read only `snapshot.include_ignored`, a list of paths. A repeatable per-snapshot CLI flag replaces that list for one run. It does not merge with the list. Without the flag, use the YAML list. With neither source, capture no ignored paths.
- Retain the effective ignored-path set with each snapshot. Later YAML or CLI changes must not change that snapshot's recovery scope. Define the recovery boundary without choosing new policy behavior.
- Define how `Rollback(id)` finds the intended local store in a new process. Define checks that prevent IDs and stored paths from selecting files or refs outside that store. Do not silently broaden repository support to solve lookup.
- Specify required Git availability and validation errors that leave the repository unchanged. Cover unsupported repository forms and states, invalid identifiers, invalid records or refs, target mismatches, and unavailable saved state. Keep any unresolved method detail explicit.
- Include CQ3 in the contract. Log completed operations and attempt to log failed attempts on a best-effort basis. Reject overlapping commands with a lock held across the state change and log append. If the state change succeeds but the append fails, return an error that says the change took effect and retain the snapshot.
- Define success and failure result fields for agent callers. Each result states what took effect, the snapshot and operation IDs, the failure cause or no failure, and the next safe command or recovery action. Mark the snapshot ID as unavailable before capture produces one. Do not invent an ID for a snapshot that does not exist.
- Record the contract and the one-paragraph method decision in a new design document, `docs/git-recovery.md`. Start it with `> **Design.** This file records the planned git recovery contract and snapshot method.` Follow the design-document pattern in `docs/extensions.md` and `docs/receipts-audit.md`. Task 1 adds no code. Update `docs/architecture.md` and `cli/docs/architecture.md` later, as Tasks 2–8 add code, so those factual references match the implementation.

## Definition of Done

1. A reviewable paragraph chooses one method and explains why the other candidates do not better meet this slice.
2. The record has ID, repository path, time, HEAD, branch, and state ref. It also has any extra state references needed for the index and untracked data.
3. The contract distinguishes HEAD, saved branch ref, index state, tracked work-tree state, untracked files, and ignored files.
4. The contract defines CQ2's supported repository, pre-change rejections, executable mode and symlink preservation, excluded filesystem metadata, and protection of unrelated refs.
5. The contract defines local record lookup, required no-change errors, and the saved path set that controls later recovery.
6. The contract records DQ-1-a's answer as repo-root `bedrock.yaml` with `snapshot.include_ignored`. It defines YAML defaults and the repeatable CLI replacement rule without adding policy behavior.
7. The documented boundary states that this is not a full filesystem backup. It states that captured secrets remain in local private git objects for the snapshot lifetime.
8. The chosen method meets CQ1, CQ1a, and CQ2 without changing the shared stash stack. If neither candidate meets them, stop with a reported gap instead of claiming completion.
9. The contract defines CQ3 result fields and overlap rejection. It leaves any remaining uncertainty explicit.

## Likely Files / Artifacts Affected

- New design document `docs/git-recovery.md` is the planned contract and method-paragraph location. Do not edit `docs/architecture.md` or `cli/docs/architecture.md` in Task 1. Tasks 2–8 update those references as they add code.
- `cli/internal/snapshot/` is a proposed package for the following implementation task. Do not create its types or implementation during Task 1.
- Read `cli/main.go`, `cli/internal/config/config.go`, and `cli/Taskfile.yml` for context only.
- Read `cli/AGENTS.md` and `cli/docs/conventions.md` for backend context before writing the design document. Use applicable root guides for design, testing, workflow, and verification. The service manifest defines check commands.

## Resolved Questions and Decisions

- DQ-1-a is resolved by the user's direct answer, supplied through the orchestrator for Phase 5 on 2026-11-03. Use repo-root `bedrock.yaml`. Its `snapshot.include_ignored` key holds the default list of ignored paths to capture. Read only that key in this slice. The later policy system will extend the same file, so do not add a second config file. The older deferred markers in the task plan no longer block Task 1.
- TQ-1-1 is confirmed. Evaluate private git objects retained by hidden refs before the private-copy alternative. Write the method choice during this task. No candidate may change the shared stash stack. Stop if none meets the contract.
- CQ1 is approved. Capture tracked files, non-ignored untracked files, and the selected ignored paths. Leave excluded ignored paths unchanged. State the backup limit and secret-retention warning.
- CQ1a is approved. The repeatable per-snapshot CLI list replaces the YAML list for that run. Without the flag, use the YAML list. With neither source, capture no ignored paths. This permits the config key, not the planned policy system.
- CQ2 is approved. Apply the ordinary-repository limit, pre-change rejections, state preservation, filesystem limits, and unrelated-ref protection described above. Broader repository support remains outside this task.
- CQ3 is approved. Include completed-operation logs, best-effort failed-attempt logs, took-effect errors after append failure, retained snapshots, overlap rejection, and results that agents can act on. Do not claim crash-atomic recovery or tamper evidence.
- TC1 requires one PR per task on stacked branches. Task 1 starts from `main`. This records the workflow only and grants no permission to commit, push, create a PR, or merge.
- No Task 1 prerequisite question remains unresolved. Later-task decisions about capture publication order, partial restore details, and command output mode remain outside this task. Do not assume a `--json` mode or choose its schema here.
- References fetched: none. The supplied requirements and bundled readiness rules are sufficient. No external methodology page is needed.

## Constraints

- Implement only Task 1's agreed contract work. Avoid unrelated files unless the contract requires them. Surface ambiguity instead of guessing. Never advance to another task.
- Treat the downstream test specification and refactoring recommendation as authorities once they exist. Apply them within this task's boundary.
- Do not implement capture, rollback, operation logging, command parsing, YAML loading, or the config file during this task. Those are later tasks. Do not add a general engine, plugin registry, or shared application wrapper.
- Keep local snapshot operations independent of the HTTP server, PostHog configuration, and network services. Preserve the existing no-argument HTTP entry point. Do not rename the repository, module, or `bedrock` binary.
- Exclude Postgres work, provider integrations, automatic interception, harness hooks, MCP proxy work, `bedrock run`, approval controls, signed logs, verification commands, retention features, encryption features, hosted behavior, Windows, and identity or permissions implementation.
- The `bedrock.yaml` decision adds only the ignored-path key and its CLI replacement contract. It does not add policy behavior.
- Run any destructive verification only in generated temporary repositories with synthetic data. Never use the developer's checkout or shared stash stack as a test target.
- Run the affected service's lint check after a substantive change. Use `cli/Taskfile.yml` to select commands. Run its test suite before any separately authorized commit. Do not treat passing checks as proof that the recovery contract is correct.
- This planning stage writes only this brief. Leave it unstaged and uncommitted. Do not modify product code, tests, other task artifacts, git state, or GitHub.
