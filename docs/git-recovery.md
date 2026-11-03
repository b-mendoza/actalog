# Git recovery

> **Design.** This file records the planned git recovery contract and snapshot method.

Actalog has no snapshot or rollback command yet. This document defines the first local Git recovery slice. The CLI and configuration identifiers keep the name `bedrock`.

Local recovery will not need the HTTP server, PostHog settings, or a network service. The existing no-argument HTTP entry point will stay unchanged.

## Method decision

Use private Git objects retained by a dedicated ref under `refs/bedrock/snapshots/<id>`. Evaluate this method before private file copies. One snapshot commit has the saved HEAD commit as its parent. Its tree contains separate `index` and `worktree` trees and a `manifest` blob. The index tree retains staged content. The work-tree tree retains raw file bytes, executable modes, and symlink targets. Capture hashes raw bytes without Git filters. Restore reads blobs without checkout filters. The manifest retains the path inventory and recovery scope. A private-copy method can preserve these files too, but a work-tree copy alone loses staged content and cannot retain HEAD. A complete copy method also needs a separate index representation and retained Git history. Copying all of `.git` would risk restoring unrelated refs and operation state. Choose the object method because one retained object graph holds the required states without those copies. Neither method may use or change the shared stash stack.

The index tree is not a byte-for-byte backup of an arbitrary Git index. It preserves the logical entries of the supported index described below. Reject all other index forms before capture or rollback.

## Snapshot record and retained state

Store local JSON records at `.git/bedrock/snapshots/<id>.json`. Here `.git` means the real metadata directory directly under the supported repository root. It is not a linked-worktree pointer or an external metadata directory.

Each record has these logical fields. These names describe the planned record, not an existing Go type or command output schema.

| Field           | Meaning                                                                                                                          |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `version`       | The record format version. Reject an unknown version.                                                                            |
| `id`            | A generated snapshot ID with exactly 32 lowercase hexadecimal characters.                                                        |
| `repo_path`     | The canonical absolute repository root at capture.                                                                               |
| `time`          | The capture time in RFC 3339 format with an explicit UTC offset.                                                                 |
| `object_format` | The repository's Git object format. Validate each full object ID against that format.                                            |
| `head`          | The saved HEAD commit ID. The snapshot commit retains it as a parent.                                                            |
| `branch`        | An explicit attached or detached state. Attached state includes the full `refs/heads/...` ref. Detached state has no branch ref. |
| `state_ref`     | Exactly `refs/bedrock/snapshots/<id>`. This must be a direct ref, not a symbolic ref.                                            |
| `state_commit`  | The exact commit ID that `state_ref` must name.                                                                                  |
| `index_tree`    | The tree ID at `state_commit:index`.                                                                                             |
| `index_version` | The supported source index version.                                                                                              |
| `worktree_tree` | The tree ID at `state_commit:worktree`.                                                                                          |
| `manifest`      | The blob ID at `state_commit:manifest`.                                                                                          |

The manifest contains the following recovery data:

- The same snapshot ID and repository identity as the record.
- The effective ignored-path selection for this snapshot.
- The frozen ignore rules and settings that define the recovery scope.
- The paths in the saved HEAD and saved index.
- The captured file and directory inventory. Each file entry has its path, kind, mode, and blob ID.
- Any in-scope path that was absent at capture, including a tracked deletion.

All paths in the inventory are relative to the repository root. Preserve path bytes without lossy text conversion. The record encoding must represent a path that is not valid UTF-8. Validate decoded paths before use.

The snapshot ref retains the snapshot commit. The commit retains its parent and both trees. The trees retain their blobs. The manifest is also part of that tree. An object ID written only in JSON does not retain an object. Do not rely on JSON or a reflog to prevent collection.

## Separate saved states

Capture each state independently:

| State                       | Capture and restore contract                                                                                                                                        |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| HEAD                        | Save the commit ID, independently of staged or unstaged changes.                                                                                                    |
| Branch                      | Save attached or detached state. An attached branch needs its full ref.                                                                                             |
| Index                       | Save every supported stage-zero entry with its blob ID, path, and Git mode. An entry absent from the index stays absent on restore.                                 |
| Tracked work tree           | Inspect the union of paths in saved HEAD and the saved index. Save actual file content, kind, executable mode, or absence. Ignore rules do not exclude these paths. |
| Non-ignored untracked files | Save files outside that union when the capture-time ignore rules do not exclude them.                                                                               |
| Selected ignored paths      | Save ignored content inside the effective selection. Leave all other ignored content outside recovery.                                                              |

A file can have bytes A in HEAD, B in the index, and C in the work tree. The snapshot retains all three versions. Rollback restores the saved HEAD, staged B, and unstaged C. It does not replace both B and C with A.

A staged deletion can coexist with a recreated file at the same path. Keep the path absent from the saved index. Save the recreated file in the work-tree tree. Restore both facts, even if the recreated path now matches an ignore rule.

Use a private temporary index when Git needs an index to build the saved tree. Do not refresh or write the live index during capture. Rebuild the restored index from its supported entries with a fresh stat cache. Preserve its supported version. Do not reuse capture-time stat data that could hide a work-tree difference. Git rebuilds accepted cache and offset extensions as needed. Never restore them from the snapshot.

For work-tree content, `git hash-object --no-filters` preserves the bytes presented to it. `git cat-file blob` reads the saved bytes without clean, smudge, or line-ending conversion. Build trees from those blob IDs and modes. Do not substitute ordinary add and checkout operations. Those operations can transform content through attributes.

Read a symlink's target as bytes. Restore the symlink, not its target file. Never follow the symlink to capture or write target content. Preserve a regular file's executable bit separately from the index mode. The filesystem must support the captured file kinds and modes.

## Ignored-path configuration

The default selection is `snapshot.include_ignored` in repository-root `bedrock.yaml`. It is a list of literal repository-relative paths, not glob patterns.

1. A repeatable per-snapshot CLI flag replaces the YAML list for that run. It does not merge with the YAML list.
2. Without that flag, use the YAML list.
3. With neither source, capture no ignored paths. A missing key or an empty list also selects no ignored paths.
4. This slice reads only this key. Other keys do not add policy behavior. The later policy system will extend the same file.

For example, YAML selection A and B plus CLI selection C captures ignored content under C only. The CLI flag's name and output encoding belong to the command implementation task.

Validate YAML syntax even when the CLI supplies a replacement list. Reject an invalid `snapshot` mapping or `include_ignored` list instead of silently using an empty selection. Reject duplicate relevant mapping keys, null or non-string list entries, and an unreadable configuration file. Do not interpret other configuration keys in this slice.

Validate every selected path before capture:

- Require a nonempty relative path. Reject absolute paths, `..` components, NUL bytes, and a selection of the repository root.
- Reject `.git` and every path inside Git metadata. Check the resolved location, not only its spelling.
- Reject a path with a symlink in an intermediate component. Treat a final symlink as a leaf, not as a directory to traverse.
- Require the selected leaf to exist and be readable. Reject a missing leaf or content that the method cannot capture.

A selected directory includes its descendants. A selected regular file or symlink includes that leaf only. Normalize duplicate and overlapping selections without expanding their scope. Save the effective selection and whether each selected root was a directory or a leaf. Do not silently omit a requested path.

## Frozen recovery scope

Save the capture-time ignore rules, including per-directory `.gitignore` rules, `.git/info/exclude`, and the effective global excludes content. Save the settings needed to interpret those rules. Read their effective content at capture; do not depend on their later paths or contents. Preserve rule precedence and the directory to which each rule applies.

Define scope with this saved data, not with later ignore rules:

- Paths in saved HEAD or the saved index remain in scope.
- A selected directory includes the same subtree on later recovery. This includes descendants created after capture.
- A selected leaf includes the same path on later recovery. If it became a directory, replacing it must pass the excluded-content collision check.
- Other paths are in scope only when the frozen ignore rules do not exclude them.
- Git metadata stays outside this file-recovery scope.

Retain both the selection scope and the captured inventory. The selection says where recovery may act. The inventory says what was there. An inventory alone cannot classify a new ignored file. A current ignore file cannot define an older snapshot's scope.

Rollback restores each captured in-scope file and directory. It removes an in-scope file created after capture when the inventory says it was absent. It restores a captured file that was later deleted. It leaves an excluded ignored path unchanged. Later YAML edits, CLI selections, and ignore-rule edits do not change these rules. The working copy of an ignore file can itself be restored if it was captured.

Before writing, check the complete restore plan for collisions. Check each destination and its parent components without following symlinks. Account for file-to-directory changes, directory-to-file changes, symlinks, and filesystem name collisions. Reject the operation if restoring or removing an included path would change any excluded ignored path.

For example, an included file may have become a directory containing an excluded ignored file. Rollback must reject that collision. It must not delete the excluded file to make space. Removing a new in-scope directory must not remove an excluded descendant. Never use an unbounded clean, reset, or recursive deletion as the recovery boundary.

## Supported repository and pre-change checks

Support one ordinary non-bare repository with an existing HEAD commit and no concurrent writer. Apply these checks to capture and rollback before changing protected state.

| Check                              | Reject when                                                                                                                                                                                                         |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Git availability                   | Git is missing or cannot perform the required raw-blob, tree, commit, direct-ref, and private-index operations. Check capabilities rather than assuming a minimum version.                                          |
| Repository layout                  | The target is bare, has no HEAD commit, uses a `.git` file or symlink, has a separate common Git directory, or redirects its work tree outside this root. This excludes linked worktrees.                           |
| Submodules and nested repositories | The target is itself inside a superproject, has gitlink entries in HEAD or the index, or has a nested repository in the file scope. Do not traverse another repository.                                             |
| Git operations                     | `MERGE_HEAD`, `CHERRY_PICK_HEAD`, `REVERT_HEAD`, `REBASE_HEAD`, `rebase-apply`, `rebase-merge`, or `sequencer` exists in Git metadata. These cover merge, cherry-pick, revert, rebase, and patch-application state. |
| Existing Git locks                 | An index, HEAD, affected ref, or ref-store lock indicates another operation. Do not remove another process's lock.                                                                                                  |
| Index format                       | The index has an unknown version, invalid checksum, malformed entry, or unsupported extension.                                                                                                                      |
| Index entries                      | An entry has a nonzero merge stage, a gitlink or sparse-directory mode, assume-valid, skip-worktree, intent-to-add, or another unsupported flag.                                                                    |
| Sparse or split state              | Sparse checkout is enabled, a sparse-index marker exists, or the index has a `link` extension or shared-index dependency.                                                                                           |
| Index extensions                   | Accept only `TREE`, `UNTR`, `FSMN`, `EOIE`, and `IEOT`. Reject `REUC`, `sdir`, `link`, and any unknown extension.                                                                                                   |
| Files and paths                    | An in-scope path is unreadable, escapes the root, traverses a symlink, has an unsupported kind such as a socket or FIFO, or cannot be restored on this filesystem.                                                  |
| Required objects                   | A required commit, tree, or blob is missing, invalid, or needs a network fetch.                                                                                                                                     |

Accept ordinary full indexes in versions 2, 3, or 4 only after validating their entries and extensions. Accept stage-zero modes `100644`, `100755`, and `120000`. Check the index file before a Git operation can rewrite or normalize it. Do not treat a sparse or split index as ordinary because a command expanded it.

An index tree omits entry flags, merge stages, stat data, and extensions. The checks above reject meaningful state that this tree cannot retain. `TREE`, `UNTR`, and `FSMN` hold cache data. `EOIE` and `IEOT` hold structural offsets for index loading. Do not retain these five extensions in the snapshot or restore them from it. Git rebuilds them as needed. Rebuilding stat data and these extensions does not change the admitted staged content.

Use Git with the resolved repository and a private index where needed. Do not let caller-supplied Git path redirection change the target. Do not invoke configured hooks, filters, replacement refs, or external diff helpers for recovery. Reject legacy graft state rather than interpreting a different saved history.

The operation lock coordinates `bedrock` commands only. It does not stop Git commands, editors, or other filesystem writers. The caller must stop those writers for the whole operation. Detectable lock or state changes cause an error, but this slice does not guarantee recovery under concurrent writes.

## Local lookup and validation

A new process first resolves a supported repository from its target context. `Rollback(id)` then reads that repository's local store. Outside a resolvable supported repository, return an error. Do not search other repositories or a global ID index.

Accept only the 32-character snapshot ID. Construct the record path and dedicated ref from it. Do not accept a path, a revision expression, or a ref as an ID.

Validate the record before restore:

- Require the supported format and all required fields.
- Require the record ID and manifest ID to match the requested ID.
- Require `repo_path` and the manifest identity to match the resolved canonical root. A moved or copied repository does not silently become the target.
- Require the repository object format and full object IDs to match.
- Require the exact derived `state_ref`, its direct-ref kind, and its recorded commit ID.
- Require the snapshot commit's saved HEAD parent and named tree entries to match the record. Validate their object types and all required objects before writing.
- Validate the saved branch with Git's ref-name rules. An attached branch must be under `refs/heads/` and must not resolve through another symbolic ref.
- Validate inventory kinds, modes, paths, uniqueness, and tree membership. Reject inconsistent inventories or unsafe frozen scope data.

The record path cannot select the destination repository. A stored branch or object field cannot select an unrelated ref.

Reject symlinks in the store root, record directories, record files, lock path, and metadata paths used by the operation. Reject path traversal and resolved paths outside `.git/bedrock/` for store files. Validate file destinations separately against the repository root. Account for filesystem case aliases of metadata names. Use file operations that do not follow symlinks when opening and replacing paths.

These checks protect against invalid local inputs and accidental target changes. They are not signed-record verification or protection from an attacker who can rewrite the repository.

## Restore effects

Build and validate the restore plan before destructive work. Keep HEAD, branch, index, and work-tree restoration separate.

For an attached snapshot, restore the saved branch ref to the saved commit and attach HEAD to that ref. If that saved ref was deleted, recreate only that ref. If the user switched from branch A to branch B after capture, restore A and attach HEAD to A. Leave B and every other unrelated ref unchanged.

For a detached snapshot, restore detached HEAD to the saved commit. Do not move any branch ref. In either case, restore the separate saved index entries and raw work-tree content within the frozen scope. Do not merge current content into the snapshot.

Do not rewrite tags, remote-tracking refs, unrelated local branches, or `refs/stash`. Keep the snapshot ref and record available after rollback. A second rollback uses the same saved state and scope, so its protected result is the same. Each attempt has its own operation result and log attempt.

## Operation lock, log, and results

Use one repository-local operation lock at `.git/bedrock/operation.lock`. Hold it through state validation, the state change, and the operation-log append. Reject an overlapping snapshot or rollback instead of waiting or running both. Release the lock when the operation ends. Process termination must release the operating-system lock; a leftover file alone must not grant lock ownership.

Log completed operations in the local unsigned operation log. Attempt to log failed attempts on a best-effort basis. Lock contention or an unavailable store may prevent that attempt from producing a log. A failure record is not a protected repository change.

Every result supplies the following information, without prescribing a CLI mode or wire schema:

| Information      | Contract                                                                                                                              |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Operation ID     | The ID of this attempt, including a rejected attempt. It is not a snapshot ID.                                                        |
| Snapshot ID      | The existing or newly completed snapshot ID when available. Mark it unavailable before capture produces a snapshot. Never invent one. |
| Effect           | State what took effect. Distinguish no protected change, completed change, partial change, and unknown effects.                       |
| Failure          | State the cause, or state that there was no failure. Distinguish a state-change failure from a log-append failure.                    |
| Log outcome      | State whether the append completed, failed, or could not be attempted.                                                                |
| Next safe action | Give a concrete correction, inspection step, or recovery action. Do not suggest a blind retry after partial or uncertain effects.     |

| Outcome                                 | Required response                                                                                                                                                                                                                                            |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| State change and append complete        | Report the completed effect, available IDs, no failure, and the next safe action.                                                                                                                                                                            |
| Validation or lock rejection            | Report no protected change and the exact cause. Correct the input, restore missing data, resolve the excluded-path collision, or wait for the active operation before a new attempt.                                                                         |
| State change fails part-way             | Return an error with known effects and uncertainty. Keep available recovery data. Tell the caller to stop other writers and inspect the reported paths and refs before recovery.                                                                             |
| State change completes but append fails | Return an error that explicitly says the change took effect. Return available IDs and retain the snapshot. Tell the caller to inspect the completed state and repair log access before another operation. Do not repeat the change just to retry the append. |

Invalid IDs, unknown or malformed records, target mismatches, invalid refs, unavailable saved data, unsupported states, unsafe paths, excluded-content collisions, and lock contention are pre-change errors. They must not change HEAD, branch refs, the live index, or protected files. Best-effort failure logging may still write to the validated local store.

## Limits and remaining work

This is not a full filesystem backup. It preserves supported file content, executable modes, and symlinks within the saved scope. It does not preserve ownership, timestamps, ACLs, extended attributes, or hard-link relationships. It cannot recover a deleted or unavailable `.git/bedrock/` store or object database.

Captured paths can contain secrets. Those secrets remain in local private Git objects for the snapshot lifetime. The manifest can also contain private paths and ignore rules. Private refs do not encrypt data or prevent an explicit push that includes those refs. Snapshot cleanup, retention controls, and encryption are outside this slice.

The local log is unsigned. This design does not claim crash-atomic recovery, signed logs, or tamper evidence. A process or filesystem failure during restore can leave partial state. Later tasks define capture publication order, detailed partial-restore mechanics, and command output encoding. They must preserve the support checks, frozen scope, and effect reporting in this contract.

## Evidence for the method

Disposable tests with synthetic data checked the object method before the private-copy alternative. They ran with Git 2.54.0. This is evidence for the tested capabilities, not a minimum supported version.

- One file retained distinct HEAD, index, and work-tree bytes. A staged deletion and recreated file also remained distinct.
- Raw blob capture and direct blob reads preserved mixed-case bytes under a configured case-changing filter. They also preserved CRLF bytes under a line-ending attribute. The normal filtered hash differed.
- Tree modes and raw restore preserved an executable file and a symlink target. Capture through a copied index left the live index unchanged.
- The snapshot ref retained the saved HEAD, index tree, work-tree tree, and their required blobs after branch movement, reflog expiry, and object collection.
- Private copies preserved file bytes, executable mode, symlink target, and the copied index. They did not remove the need to retain Git objects separately.
- Separate checks showed that assume-valid and skip-worktree flags can change without changing the index tree. Intent-to-add has extended flags. A split index has a separate shared-index dependency. These findings require the explicit index restrictions above.
- The tests did not create or use `refs/stash`. The temporary repositories were removed afterward.

The installed Git manuals provide the matching behavior contracts:

- [git-hash-object](https://git-scm.com/docs/git-hash-object) documents raw capture with `--no-filters` and conversion with `--path`.
- [gitformat-index](https://git-scm.com/docs/gitformat-index) defines index entries, flags, modes, and extensions.
- [git-read-tree](https://git-scm.com/docs/git-read-tree) separates index loading from work-tree updates with `-u`.
- [git-prune](https://git-scm.com/docs/git-prune) describes reachability from refs.

These tests do not exercise an Actalog snapshot or rollback implementation. Runtime acceptance tests belong to the later implementation tasks.
