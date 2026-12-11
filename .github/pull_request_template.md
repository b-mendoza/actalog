## Summary

## Key Changes

## Impact

<!-- If the change alters a measured value, give the chart that `docs/agent/verification.md#task-evidence` requires. -->

## Verification

<!--
Give the results and the evidence for the current head commit.
The state before the change is the merge base of the head commit and the base branch.
Attach the evidence when you create the pull request.
Follow the `Pull request evidence` section of `docs/conventions.md`.
Do not commit evidence files.
If the head commit or the merge base changes after you write the description, repeat the `Checks` steps and capture the evidence again for each scenario.
If you keep earlier evidence for a scenario instead, give the short commit where you captured it.
List that scenario under `Known gaps`.
-->

### Checks

<!--
List each check that you ran and its result.
For a bug fix, run the test that fails on the merge base and passes on the head commit.
Give the test and both results.
If the test is new on the head commit, add it to a scratch copy of the merge base for the failing run.
List each file that you added or changed in the scratch copy.
-->

### Happy paths

<!--
These instructions also apply to `Edge cases` and `Error cases`.
List each scenario that you exercised in the runtime check.
Give repeatable steps and the task evidence for each scenario.
The `Task evidence` section of `docs/agent/verification.md` defines the task evidence.
If the change alters behavior that exists on the merge base, show the evidence before and after the change.
If the scenario has no state on the merge base, show the evidence for the head commit only.
For product terminal output, give a video of each state.
If the change alters motion or timing that exists on the merge base, give a video of each state.
New or changed documented commands, procedures, and examples count as runtime behavior.
For a change with no runtime behavior, write `No runtime behavior` under each scenario heading.
Show the fitting check under `Checks`.
-->

### Edge cases

### Error cases

### Known gaps

<!-- List each part of the change that you could not exercise. -->
