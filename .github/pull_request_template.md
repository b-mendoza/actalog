## Summary

## Key Changes

## Impact

## Verification

<!--
Give the results and the evidence for the current head commit.
The state before the change is the merge base of the head commit and the base branch.
Format and attach the evidence as the `Pull request evidence` section of `docs/conventions.md` shows.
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
If the change alters motion or timing that exists on the merge base, give a video of each state.
For a change with no runtime behavior, write `No runtime behavior` under each scenario heading.
Show the fitting check under `Checks`.

For screenshots of a scenario that shows the state before the change, use a table with Before and After columns.
The table lets readers compare both states in one place.
Put each label in its column heading.
Put each image in its cell.
Add a caption below each image.
The caption tells readers what the image shows.

| Before (`1a2b3c4`)                                                       | After (`5d6e7f8`)                                                              |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------ |
| ![Before screenshot](./before.png)<br>The area below the title is blank. | ![After screenshot](./after.png)<br>The page shows “No items” below the title. |
-->

### Edge cases

<!-- Follow the instructions under `Happy paths`. -->

### Error cases

<!-- Follow the instructions under `Happy paths`. -->

### Known gaps

<!-- List each part of the change that you could not exercise. -->
