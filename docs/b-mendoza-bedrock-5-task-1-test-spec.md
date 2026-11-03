# Test Specification - b-mendoza-bedrock-5 Task 1: Define the git recovery contract and snapshot method

## Test Framework and Conventions

Task 1 changes documentation only. Its implementation scope is `docs/git-recovery.md` and one link in `archive/README.md`. Add no product tests, test fixtures, configuration loader, or snapshot API in this task.

The existing backend uses Go `testing` and `testify/require`. `cli/main_test.go` exercises the real HTTP handler with `httptest`. It checks errors with `require.NoError` and `require.ErrorContains`. The inspected `cli/internal/` directories contain no snapshot package. These HTTP tests cannot prove recovery behavior.

Use `docs/agent/testing.md` to keep checks tied to current behavior. Use document review for the planned contract. Use short, temporary read-only checks for the document title, banner, and link target. Do not add a permanent test that copies contract prose into assertions.

When later tasks add recovery code, place tests with the owning Go package. Call the code under test explicitly in each case. Use concrete typed payloads and check each serialization error. Use one local setup helper only when shared setup needs it. Inject failure operations through parameters or fields, not package globals. Coordinate concurrent calls with channels, not sleeps. Use real generated repositories for Git state assertions. Do not mock Git to claim that capture or rollback works.

References fetched: none. The approved brief, execution plan, and local testing guide are sufficient. External testing methodology would not change this documentation-only scope.

## Test Groups

The checks in this section review the Task 1 deliverable. They do not execute a future recovery command. P0 checks guard the recovery contract. P1 checks guard document scope and access.

### G1. Readers can identify and find the planned contract, P1

- Given the completed document, check that its title is `# Git recovery`.
- Check that its first paragraph after the title is exactly `> **Design.** This file records the planned git recovery contract and snapshot method.`
- Check that the document describes recovery as planned, not implemented. Check that it does not present `cli/internal/snapshot/` as an existing package.
- Given `archive/README.md`, check that `## Docs` contains this line once: `- [../docs/git-recovery.md](../docs/git-recovery.md): planned git recovery contract and snapshot method`.
- Resolve the link relative to `archive/README.md`. It must reach the new document.
- Review the implementation diff. It must add only the design document and the one index line. Keep workflow artifacts separate. Leave both architecture references and all service code unchanged.

The title, banner, link count, and target existence permit read-only automated checks after the document exists. The meaning of the design and the scope of the diff require review.

### G2. The selected method preserves distinct states, P0

Review the method against these concrete cases:

| Case | Required contract explanation |
| --- | --- |
| One tracked file has bytes A in HEAD, B in the index, and C in the work tree. | Save all three versions separately. Explain how recovery restores staged B and unstaged C without replacing both with A. |
| A tracked file has a staged deletion and a recreated untracked file at the same path. | Preserve the deletion in the saved index and the recreated file in the saved work tree. |
| A file has an executable mode or is a symlink. | Preserve the supported mode and symlink target. Do not follow a symlink outside the recovery boundary. |
| Git attributes apply a clean/smudge filter or line-ending conversion. | Explain how the method preserves file bytes instead of assuming ordinary add and checkout preserve them. |
| The branch moves after capture and normal object collection occurs. | Explain how the method retains saved HEAD and every other object needed for recovery. JSON object IDs alone do not establish retention. |

Check that one paragraph selects one method. It must evaluate private Git objects retained by dedicated refs before private copies. It must explain why the other method does not better meet this slice. Reject any method that changes the shared stash stack.

Check that the record defines ID, canonical repository path, capture time with timezone, HEAD, branch identity, and state ref. Check the additional index and other state references needed by the chosen method. Require an explicit attached or detached branch state. An attached branch needs its full ref.

Review evidence for any claim about Git behavior. A command proposal alone is not evidence that the method satisfies the contract. If a method cannot explain a required state, record the gap and stop.

### G3. Ignored-path selection fixes the recovery boundary, P0

- Given no CLI selection and no YAML selection, the contract captures no ignored paths.
- Given only `snapshot.include_ignored` in repository-root `bedrock.yaml`, the contract uses that list.
- Given YAML paths A and B and a repeatable CLI selection C, the contract uses C only. It does not merge C with A and B.
- Given a selected directory, the contract explains which descendants it covers. It distinguishes the saved selection scope from the captured inventory.
- Given later YAML, CLI, or ignore-rule changes, recovery still uses the saved scope. Review both a path created after capture and a captured path deleted after capture.
- Given selected and excluded ignored paths, recovery leaves excluded paths unchanged. Review file/directory and symlink collisions. The contract must reject a restore that would require changing excluded data.
- Given invalid YAML, an invalid list entry, or content that cannot be captured, the contract defines an explicit error. It must not silently use an empty list or omit requested content.
- Given an absolute path, parent traversal, Git metadata path, or symlink escape, the contract defines rejection before capture changes protected state.

Check that the document adds only the `snapshot.include_ignored` configuration contract. It must not add a second config file or policy behavior.

### G4. Unsupported targets and invalid records fail without protected changes, P0

Review each case for an explicit pre-change check and an observable error:

- Git is unavailable or lacks a capability required by the selected method.
- The target is bare, has no existing commit, is a linked worktree, or contains unsupported submodule state.
- An in-progress Git operation or unsupported index form is present. The document must identify detectable markers and index cases. It must address unmerged entries, sparse and split indexes, and special entry flags.
- The snapshot ID is invalid or names no record. The record is malformed, has the wrong identity, or names a different repository.
- A required state ref has the wrong namespace or object type. A saved object or other required recovery data is unavailable.
- A stored path or symlink attempts to escape `.git/bedrock/` or select an unrelated ref.
- A new process calls `Rollback(id)` outside a resolvable supported repository.

Check that a fresh process resolves the target repository before it reads the local record. The record's path must not choose the restore destination. Check that errors leave HEAD, branch refs, the index, and protected files unchanged. Distinguish these guarantees from a best-effort failed-attempt log.

For a snapshot on branch A followed by a switch to branch B, the document must explain restoration of the saved HEAD and branch identity without rewriting B or another unrelated ref. Review detached HEAD separately.

### G5. Callers can distinguish effects from log failures, P0

Review the documented result for each outcome:

| Outcome | Required result and effect |
| --- | --- |
| State change and log append complete. | Report the effect, operation ID, available snapshot ID, no failure, and next safe action. |
| A guard rejects the operation before a state change. | Report no protected change, the cause, and a safe correction. Mark the snapshot ID unavailable if capture has not produced one. |
| The state change fails part-way. | Report known effects and uncertainty. Retain available recovery data. Give a safe inspection or recovery action, not a blind retry. |
| The state change completes but log append fails. | Return an error that says the change took effect. Retain the snapshot and report available IDs. Do not claim full success. |
| A second command overlaps the first. | Reject the second command while the first holds the lock across its state change and log append. |

Check that completed operations have logs. Check that failed-attempt logging is best effort, including when the store or lock is unavailable. Check that the document does not claim the lock stops other Git commands or editors. It must state the no-concurrent-writer limit.

Do not require a new `--json` mode or a wire schema. Task 1 defines result information, not its command-line encoding.

### G6. Readers see the recovery limits, P0

Check that the document says this is not a full filesystem backup. Check that it excludes ownership, timestamps, ACLs, and extended attributes. Check its warning that captured secrets remain in local private Git objects for the snapshot lifetime. Private refs do not provide encryption or prevent an explicit push of those refs.

Check that the document makes no claim of crash-atomic recovery, signed logs, tamper evidence, or broader repository support. It must identify later work without weakening the agreed guarantees.

## Definition of Done Coverage

Every row maps to the numbered criteria in the brief. Document review is the acceptance evidence for meaning. The listed automation gaps are explicit; backend lint cannot close them.

| Brief item | Task 1 check | Evidence limit |
| --- | --- | --- |
| 1. Choose and justify one method. | G2 method paragraph and candidate comparison review. | No reliable prose assertion proves method correctness. See gap A1. |
| 2. Define required record fields and extra state refs. | G2 record review; G4 lookup and reference review. | No production record type or parser exists. See A2. |
| 3. Distinguish all saved state categories. | G2 distinct-version cases; G3 untracked and ignored scope. | No capture or restore behavior can run yet. See A2. |
| 4. Define support, rejections, preservation, and ref protection. | G2 byte/mode cases; G4 rejected targets and branch cases; G6 limits. | Runtime rejection and preservation remain untested. See A2. |
| 5. Define local lookup, no-change errors, and saved scope. | G3 frozen-scope cases; G4 fresh-process and invalid-record cases. | No local store or recovery API exists. See A2. |
| 6. Define `bedrock.yaml` and CLI replacement. | G3 precedence and invalid-input review. | No YAML loader or command parser exists. See A2. |
| 7. State backup and secret-retention limits. | G6 warning review. | Presence of words cannot prove clear meaning. See A1. |
| 8. Meet CQ1, CQ1a, and CQ2 without shared stash changes. | G2 method review plus G3 and G4 guarantees. Stop if the method has an unresolved gap. | Runtime preservation remains untested. See A2. |
| 9. Define CQ3 outcomes, overlap rejection, and uncertainty. | G5 outcome and lock review; G6 claim limits. | No operation log or lock implementation exists. See A2. |

G1 supplies the additional plan checks for the design banner and the index link. These structural checks are automatable. Do not treat them as substitutes for items 1 through 9.

## Notes for Task Executor

Complete Task 1 by reviewing the document against G1 through G6. Record which checks used automation, which used review, and which remain future runtime work. Do not report review scenarios as passed product tests.

After the substantive design edit, run the backend lint task from the repository root with `go -C cli tool task lint`. Before any separately authorized commit, run `go -C cli tool task test`. These invocations come from `cli/Taskfile.yml`. The test task uses the race detector and coverage. Report failures and warnings. Neither command proves the planned recovery contract.

This planning run adds only this specification. It does not run service checks or modify the design document, index, service, tests, git state, or GitHub. Keep this workflow artifact unstaged and uncommitted.

If a method claim needs an experiment during Task 1, use a generated temporary ordinary repository with synthetic data. Keep scripts and fixtures outside this checkout. An experiment can check a specific Git capability; it does not prove a nonexistent recovery implementation. Never run destructive checks against the developer's checkout or shared stash stack.

Later implementation tasks must test these behaviors when their code exists:

- Capture tasks must prove distinct HEAD, index, and work-tree preservation, staged deletion with recreation, supported modes and symlinks, exact bytes under conversion settings, and saved-state retention. Compare unrelated refs and the shared stash state before and after.
- Configuration and command tasks must prove YAML defaults, CLI replacement, invalid-input errors, and independence from HTTP startup or PostHog configuration. Keep the existing no-argument HTTP entry point unchanged.
- Store and rollback tasks must prove fresh-process lookup, ID and record validation, target binding, frozen recovery scope, exclusion safety, branch and detached HEAD restoration, and each no-change rejection. Use temporary repositories with selected and excluded ignored data.
- Operation-log and locking tasks must prove completed and failed-attempt records, overlap rejection, and the error after a successful change followed by append failure. Inject append failure narrowly. Hold and release concurrent operations with channels. Assert public results and repository effects.
- End-to-end command tasks must prove the documented result information at the chosen command boundary. Add wire-contract tests only after the owning task chooses that contract.

Do not add these runtime tests or their production interfaces in Task 1. Later tasks must refine these obligations against the final method and implemented contracts.

## Blockers / Ambiguities

No missing input blocks this specification. The brief and plan have matching identities for `b-mendoza-bedrock-5`, Task `1`. DQ-1-a resolves the configuration source.

- A1. Method adequacy, warning clarity, and a complete recovery contract cannot become reliable automated prose tests. Require explicit document review for G2 through G6. Reject unsupported claims instead of adding keyword checks.
- A2. Recovery code does not exist in the inspected backend area. Runtime capture, restore, validation, configuration, logging, and locking tests belong to later implementation tasks. This is an expected Task 1 verification gap, not proof that those behaviors work.
- A3. Method selection remains Task 1 work. If neither method meets CQ1, CQ1a, and CQ2, stop with the exact unresolved requirement. A passing lint result cannot override that blocker.

Capture publication order, detailed partial-restore mechanics, and command output mode remain later-task decisions. They do not block review of this design-only task unless the selected method depends on an unresolved choice to meet a promised guarantee.
