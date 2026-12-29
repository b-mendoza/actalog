# Workflow and task scoping

## Simplicity

- Use a solution with the least complexity that solves the problem. Before implementation, check whether fewer abstractions can solve it. Reject design made for possible future requirements that no current consumer has. Choose a design that a junior developer can understand in five minutes.

## Scope control

- Keep each diff limited to the task requirements. A reviewer must be able to map each hunk to the stated goal. Exclude unrelated refactors and reformatting. Do not add documentation, a helper script, an abstraction, or a test file when the task does not require it. Extend the canonical file when the task does not require a new file and the canonical file can hold the change. Report unrelated bugs and cleanup options to the user instead of adding them to the diff.
- Add a compatibility shim, deprecation path, or fallback when an actual contract requires it. Actual contracts include a published API, persisted data, and deployed clients. If no contract requires the old path, make the change and delete that path.

## Blockers

- Fix a defect that blocks verifying the task's required behavior. Put the fix first on the same branch, or on its own branch, and verify on top of it. Do not add a temporary harness, retry or fixture that hides the defect. If the fix needs a product or contract decision, or is larger than the task, stop and ask the user.

## Safe execution

- Use the same target for a check and the step that depends on it. Run a dependent step only after its check, branch switch, or directory change succeeds. Stop if the check or change fails.
- Before you delete a branch, worktree, or directory, check what the deletion will remove. Include files that Git ignores. Keep each file that has no other copy unless the user approves its deletion. Check that you can delete the target before you ask for confirmation. State only the effects that the deletion will have.

## Review

- Read the pull request description and the linked issue before the diff. Then review the change against the stated intent.
- Report each scenario or measured claim that does not have the evidence that [Task evidence](verification.md#task-evidence) requires. Mark each one as a required repair.
- Give a verdict. Separate required repairs from suggestions.
- Check the CI status of the head commit. A local check does not replace it.
- If you can run the code, repeat each scenario in the pull request on the head commit. Also repeat it on the merge base if the pull request shows the state before the change. Report each result that differs from the pull request. Check each short commit that the pull request uses as an evidence label or as the name of the head commit or the merge base. Report each one that identifies neither commit.

## Task management

- Propose a tracked work item for each multi-step or non-trivial task. Split large tasks into independently testable, reviewable and mergeable units. Give each a definition of done.

## Documentation maintenance

- Keep general practices independent of specific implementations. Keep one owner for each rule. Keep guidance that changes agent behavior. Turn observed failures into reusable practices or decided conventions. Remove isolated fixes that establish neither.
- Update conventions when decisions change. State the reason for a choice and show a concrete code or command example instead of linking to source segments. Distinguish illustrative names from current identifiers. Keep only the part lint cannot enforce.
- Keep versions and file or command inventories out of conventions. Keep command and environment inventories in manifests and schemas.
- Update stale factual references in the same change. Keep implementation instructions out of them. When you rename or move a heading, update every link to it, including links in review tool configuration.
- Record only confirmed requirements and reasons. If the reason for a decision is unknown, write `Reason: not recorded`.
