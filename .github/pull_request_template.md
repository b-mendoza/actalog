## Summary

## Key Changes

## Impact

<!-- If the change alters a measured value, give the chart that `docs/agent/verification.md#task-evidence` requires. -->

## Verification

<!--
Give the results and the evidence for the current head commit.
The state before the change is the merge base of the head commit and the base branch.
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
Follow `docs/agent/verification.md#task-evidence` for the medium and documented examples.
Show Before and After for changed behavior present on the merge base. Otherwise show only the head commit.
Use video for motion or timing.
For changes without runtime behavior, write `No runtime behavior` under each scenario heading and put the check under `Checks`.
-->

### Edge cases

### Error cases

### Known gaps

<!-- List each part of the change that you could not exercise. -->
