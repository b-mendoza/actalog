# Execution Plan - b-mendoza-bedrock-5 Task 1: Define the git recovery contract and snapshot method

## Codebase Summary

The input is `docs/b-mendoza-bedrock-5-task-1-brief.md`. Its title and task number match this plan. DQ-1-a resolves the ignored-path configuration question. No prerequisite question remains open. Task 1 defines the recovery contract. It does not implement recovery.

The current backend is a Go HTTP service. These findings come from the code:

- `cli/main.go` starts the HTTP service through `run`. It calls `config.Load()` before it creates telemetry clients. It has no command dispatch or snapshot entry point.
- `cli/internal/config/config.go` defines the HTTP service's environment configuration. It has no repository configuration loader.
- `cli/internal/` contains `bindings`, `config`, `handler`, `httpx`, and `telemetry`. It has no snapshot package. A search of the service found no `Rollback`, `GIT_INDEX_FILE`, `include_ignored`, or Git subprocess implementation.
- `cli/docs/architecture.md` and `docs/architecture.md` describe the current code. Keep both read-only in Task 1. The planned contract belongs in the new design document `docs/git-recovery.md`, with the same title-and-design-banner pattern as `docs/extensions.md` and `docs/receipts-audit.md`.
- `archive/README.md` lists both existing design documents under `## Docs`. Add one link to `docs/git-recovery.md` there. Neither architecture reference nor `docs/product-decisions.md` lists these design documents.
- `cli/go.mod` declares module `bedrock`. It has no direct Git or YAML dependency. Indirect dependencies used by tooling do not establish an application design.
- Existing tests use Go `testing` and `testify/require`. Some use external test packages. `cli/main_test.go` tests the real server handler. The custom analyzers reject test skips and `time.Sleep` in tests.
- `cli/Taskfile.yml` defines the lint and test checks. `cli/.golangci.yml` is the enforced Go style standard. No new Go code or tests are needed for this documentation task.

Read `CLAUDE.md`, `cli/AGENTS.md`, `cli/docs/conventions.md`, and the root design, testing, workflow, and verification guides before execution. Follow their scope and error-reporting rules. Do not refactor current code to prepare for later tasks.

References fetched: none. The approved brief and local guides supply the planning rules. This plan does not claim an external source proves a Git recovery method.

## Recommended Skills

- `executing-plans` can guide execution of this one-task plan without expanding its scope.
- `unslop` can check the new contract prose. Keep the required technical names and use Simplified Technical English.

Do not apply a code implementation or refactoring workflow to this documentation-only task.

## Implementation Approach

### 1. Establish the scope of the contract

Read the brief and the current architecture references again. Use the brief's resolved decisions as the requirement source. Record the planned contract and the one-paragraph method decision in the single new file `docs/git-recovery.md`. Follow the design-document pattern in `docs/extensions.md` and `docs/receipts-audit.md`. Start with `# Git recovery`, then this exact banner:

> **Design.** This file records the planned git recovery contract and snapshot method.

Use Simplified Technical English for the contract. State that no snapshot or rollback command exists yet. Keep `cli/docs/architecture.md` and `docs/architecture.md` read-only in Task 1. Tasks 2–8 update those factual references as they add code. Do not list `snapshot` as an implemented package. Keep local recovery independent of HTTP startup, PostHog settings, and network services.

TC1 specifies the future Task 1 branch base as `main`. Later tasks stack on Task 1. This plan grants no permission to create a branch, commit, push, or open a PR.

### 2. Evaluate the two snapshot methods

Evaluate private Git objects retained by dedicated refs first. Compare that design with private file copies under the local store. Do not build both implementations or create a backend-selection abstraction.

For each candidate, explain how it represents each required state:

| State | Required distinction |
| --- | --- |
| HEAD | The saved commit must remain available, even after the branch moves. |
| Branch | Save attached or detached status. For attached HEAD, save the full branch ref, not only a display name. |
| Index | Save staged content and the supported index state independently of the work tree. |
| Tracked work tree | Save its actual content, modes, symlinks, and deletions. It may differ from both HEAD and the index. |
| Non-ignored untracked paths | Save content that is absent from the index. Define the later restore boundary. |
| Selected ignored paths | Save only the approved selection and retain its effective scope. |

For the private-object candidate, establish how refs retain every required object. A bare object ID in a JSON record is not a ref that protects an object from collection. Account for the index separately. A tree must not be called a complete index backup without checking the index information that it omits.

Check how the candidate preserves file bytes when Git attributes, clean/smudge filters, or line-ending conversion apply. Check executable modes and symlink targets. Do not assume a normal add-and-checkout sequence is a byte-preserving backup. Avoid following symlinks outside the repository.

Compare private copies against the same requirements. A work-tree directory copy alone does not preserve the index or keep the saved HEAD available. A copy of all `.git` data would include unrelated refs and operational state. Do not restore that directory wholesale.

Use installed Git documentation to check command behavior where needed. Any disposable experiment must use a generated ordinary repository with synthetic data. Run no capture, reset, clean, restore, checkout, or stash experiment against the developer's checkout. This worktree is not a supported runtime test target under CQ2. Do not add experiment scripts or fixtures to the repository.

Write one method paragraph after this comparison. Name the selected method and explain why the alternative adds cost or fails a requirement. No method may change `refs/stash` or the shared stash stack. If neither method meets CQ1, CQ1a, and CQ2, stop and report the exact gap. Do not weaken the accepted contract to make a candidate pass.

### 3. Define the snapshot record and local store

Describe a durable record under `.git/bedrock/` for the supported ordinary repository. Define at least these logical fields. Their serialized names belong to the contract work, not to an existing Go type.

- Snapshot ID.
- Canonical absolute repository path.
- Capture time with an explicit timezone.
- Saved HEAD commit ID.
- Saved branch identity, including the full ref or an explicit detached value.
- State ref for the selected snapshot representation.
- Separate index and other state references required by that method.
- The effective selected ignored-path scope and the captured path inventory needed for recovery.

Define the allowed ID format and the store-relative record location. Construct paths and dedicated refs from validated IDs. Do not accept arbitrary file paths or revision expressions as IDs. Check object type and availability, record identity, and the expected ref namespace before restore.

Explain fresh-process lookup for `Rollback(id)`. Bind the operation to a validated local repository before it reads an ID from that repository's `.git/bedrock/` store. Do not use a global ID search or trust the record's repository path as a destination. Check the stored path against the resolved target. A call outside a resolvable supported repository must return an explicit error.

Define how the store excludes symlink escapes and paths outside its root. Snapshot metadata cannot select an arbitrary destination or unrelated ref. This is local input validation, not signed-log integrity or protection against an attacker who can rewrite the repository.

### 4. Define the ignored-path and recovery boundaries

Record DQ-1-a and CQ1a exactly:

1. The default list is `snapshot.include_ignored` in repository-root `bedrock.yaml`.
2. A repeatable per-snapshot CLI selection replaces the YAML list for that run. It does not merge with it.
3. Without a CLI selection, use the YAML list.
4. With neither source, capture no ignored paths.
5. Read only this configuration key in this slice. Do not add policy behavior or another configuration file.

Define paths relative to the resolved repository root. State how a selected directory covers its descendants and how the effective path scope is retained. Reject unsafe paths before capture. Cover absolute paths, parent traversal, Git metadata, and symlink escapes. Define the response to invalid YAML, invalid list entries, and paths that cannot be captured. Do not silently omit requested content or turn an invalid list into an empty selection.

Separate the saved selection scope from its captured inventory. Recovery must account for paths created or deleted after capture. State which in-scope paths rollback removes, restores, or leaves absent. Do not derive the scope from later YAML, CLI values, or changed ignore rules.

Define collision handling before destructive work. If recovery cannot restore an included path without changing an excluded ignored path, reject the operation rather than delete excluded data. Check file/directory and symlink collisions as well as simple file overwrites.

State that this is not a full filesystem backup. It preserves supported file content, executable modes, and symlinks. It does not preserve ownership, timestamps, ACLs, or extended attributes. Captured secrets remain in local private Git objects for the snapshot lifetime if that is the selected method. Private refs do not provide encryption or protection from an explicit push that includes those refs.

### 5. Define support checks and restore effects

Define support for one ordinary non-bare repository with existing commits and no concurrent writer. Require a usable Git executable and the capabilities that the chosen method needs. Do not set a minimum version merely from the planner's installed Git version.

Define pre-change rejection for linked worktrees, submodules, in-progress Git operations, and unsupported index forms. Enumerate the operation markers and index cases that the method cannot preserve. Account for unmerged entries, sparse or split indexes, and special entry flags. Do not hide missing support behind the word "unsupported" without an implementable check.

Describe attached and detached HEAD restore separately. Restore the saved HEAD and branch identity. Update only the saved branch ref when the contract requires it. Leave every unrelated ref unchanged, including a different branch that was checked out after capture. Keep HEAD, index, and work-tree restoration separate so staged and unstaged versions do not collapse into one state.

List no-change errors for invalid IDs, missing or invalid records, wrong repository targets, invalid or missing state refs, unavailable objects, unsafe paths, unsupported state, and lock contention. Distinguish protected repository state from best-effort failure logging. A rejection may produce a failure record when the store and lock permit it, but it must not alter HEAD, branch refs, the index, or protected files.

### 6. Define CQ3 operation outcomes

Specify one local operation lock across the state change and operation-log append. Reject another snapshot or rollback command while the lock is held. State that this lock coordinates Bedrock commands only. The no-concurrent-writer rule also applies to other Git commands and editors.

Describe these outcomes without choosing a CLI output mode or JSON wire schema:

| Outcome | Information for the caller |
| --- | --- |
| Completed operation and log append | State what took effect. Return the operation ID, snapshot ID when available, no failure, and the next safe action. |
| Rejection before a state change | State that no protected state changed. Return a cause and a safe correction. Mark the snapshot ID unavailable if no snapshot exists. |
| Failure during a state change | Report known effects and any state that is uncertain. Keep available recovery data. Give a safe inspection or recovery action rather than an automatic retry. |
| State change completed, log append failed | Return an error that explicitly says the change took effect. Return available IDs and retain the snapshot. Do not report full success or suggest blindly repeating the operation. |

Log completed operations. Attempt to log failed attempts on a best-effort basis. Explain why a failed attempt may have no log, such as lock contention or an unavailable store. Do not invent a snapshot ID before capture creates a snapshot. Do not claim crash-atomic recovery, a signed log, or tamper evidence.

Leave capture publication order, detailed partial-restore mechanics, and command output mode to the later tasks that own them. These details may remain later work only if the Task 1 support and outcome contract is still precise. Escalate any method uncertainty that prevents the guarantees above.

### 7. Review the contract and run the required checks

Review `docs/git-recovery.md` against all nine brief definition-of-done items. Check its title and exact design banner. The method paragraph covers items 1 and 8. The record and state definitions cover items 2 and 3. Support checks cover item 4. Store lookup and frozen recovery scope cover item 5. Configuration precedence covers item 6. Backup and secret limits cover item 7. Operation outcomes cover item 9.

Add only this line in `archive/README.md` under `## Docs`, next to the existing design-document links: `- [../docs/git-recovery.md](../docs/git-recovery.md): planned git recovery contract and snapshot method`. Keep all other index content unchanged. Do not add a link to either architecture reference or `docs/product-decisions.md`.

Use concrete scenarios for the review. Include three different versions of one tracked file in HEAD, the index, and the work tree. Include a staged deletion followed by a recreated untracked file. Include selected and excluded ignored paths, later configuration changes, a branch switch, and a blocked restore caused by excluded data. Review lock contention and a log-append failure after a successful state change. These are contract checks, not claims that runtime tests passed.

Apply the task's test specification and refactoring recommendation once the other planning agents produce them. Do not invent their contents or replace their findings with this plan.

After the substantive design-document edit, run the backend lint task through `cli/Taskfile.yml`. From the repository root, the manifest-backed invocation is `go -C cli tool task lint`. Before any separately authorized commit, run `go -C cli tool task test`. The test task runs the suite with the race detector and coverage. Report actual failures and warnings. Do not run the manifest's auto-fix or dependency-update tasks for this documentation change.

No current automated check proves the planned recovery behavior. Record that verification gap. Read the final diff for accidental implementation claims, unrelated edits, and extra requirements. Do not create runtime tests that assert a nonexistent API or merely repeat the documentation text.

## File-Level Strategy

| File or area | Action and reason |
| --- | --- |
| `docs/git-recovery.md` | The single new file. Add the planned recovery contract and one-paragraph method decision. Start with the title and exact design banner. |
| `archive/README.md` | Add one line under `## Docs` next to the existing design-document links. Change no other content. |
| `cli/docs/architecture.md` and `docs/architecture.md` | Read only in Task 1. Tasks 2–8 update these factual references as they add code. |
| `docs/extensions.md`, `docs/receipts-audit.md`, and `docs/product-decisions.md` | Read only. Follow the existing design-document pattern and product text rules. |
| `cli/main.go` and `cli/internal/config/config.go` | Read only. They show why recovery must not depend on HTTP configuration or telemetry startup. |
| `cli/Taskfile.yml`, `cli/go.mod`, and `cli/.golangci.yml` | Read only. Use the existing checks and respect their rules. Add no dependency or tool. |
| `cli/internal/snapshot/` | Does not exist. Do not create it during Task 1. |
| Repository-root `bedrock.yaml` | Describe the agreed key only. Do not create the file or loader during Task 1. |
| Existing Go tests | Leave unchanged. They do not implement the future recovery acceptance tests. |
| Workflow artifacts | Keep them local and uncommitted. This planning run writes only this execution plan. |

Do not add a second contract document, a glossary, an ADR, or new conventions for identifiers that do not exist in code.

## Risks and Considerations

- A Git tree can preserve file content without preserving all index information. The method decision must address this distinction or reject unsupported cases before change.
- Git conversion settings can change bytes during capture or restore. Require a method-level explanation instead of assuming ordinary checkout is sufficient.
- A snapshot can lose required objects after branch movement and object collection. Every saved dependency needs retention through the selected method.
- A broad reset or clean can remove ignored data that the user excluded. Define scope and collisions before choosing restore operations.
- A metadata path or ref can select the wrong repository. Resolve the local store first, then validate its records and refs.
- Git objects can retain secrets. Keep the warning explicit. Retention controls and encryption remain outside Task 1.
- The local lock does not stop external writers. Do not claim otherwise.
- Architecture references describe current code, not planned requirements. Keep the planned contract in `docs/git-recovery.md` with its design banner. Leave both architecture references unchanged until Tasks 2–8 add code.
- Passing backend lint and tests cannot prove recovery correctness. Do not report the method as implemented or fully tested.

## User Impact Assessment

| Choice | Concrete user effect |
| --- | --- |
| Documentation-only Task 1 in `docs/git-recovery.md` | The current HTTP service does not change. Users can review the planned recovery contract. The design banner separates that plan from the unchanged factual architecture references. |
| One link in `archive/README.md` | Readers can find the recovery design beside the other design documents. The link does not claim recovery is implemented. |
| Separate HEAD, branch, index, and work-tree states | Recovery can preserve staged work and unstaged work as different versions. |
| Dedicated retained objects, if the method passes evaluation | Users need not depend on the shared stash stack. Saved state can remain available after normal branch movement. |
| Private-copy comparison | The executor must justify storage and restore cost rather than choose Git objects by habit. Final cost remains unknown until method evaluation. |
| Explicit ignored-path selection and CLI replacement | Users control which ignored data enters a snapshot. A CLI selection cannot silently inherit extra YAML paths. |
| Saved recovery scope | A later configuration edit cannot silently change what an old snapshot restores or removes. |
| Excluded-path collision rejection | Recovery stops rather than delete ignored data that the user did not select. |
| Ordinary-repository limit | Unsupported repositories receive a clear rejection instead of a partial restore promise. Linked worktrees are not supported in this slice. |
| Validated local lookup | A snapshot ID cannot redirect recovery to another repository or unrelated ref. |
| One operation lock and explicit took-effect results | Agents can distinguish rejection from a completed change whose log append failed. They have less reason to repeat a destructive operation blindly. |
| Backup and secret warnings | Users know that recovery excludes some filesystem metadata and that captured secrets remain local but unencrypted. |

## Blockers / Ambiguities

None prevents Task 1 from starting. DQ-1-a is resolved. Method selection and its support checks are the work of Task 1, not missing user approval.

The executor must stop if neither candidate meets the accepted guarantees. A method-specific limitation is not permission to reduce CQ1, CQ1a, or CQ2. Capture publication order, detailed partial-restore mechanics, and command output mode remain with later tasks. Do not start those tasks here.
