# Verifying your work

Passing tests do not prove that a change is correct. Complete these steps after a substantive change.

- Read the project manifest before choosing a check. Report a configured check that is missing or broken as an [environment gap](#verification-issues). For a lint rule that gives a wrong result or stops with an error, report a [lint rule defect](#verification-issues) instead. Do not guess a replacement.
- Report a check as passing after you run it against the current change and see it pass. Include failures and warnings in the result. Do not make the result appear cleaner than the command output.
- When a check reports no failures or no findings, confirm that it selected at least one item. Match each selected item to its own result in the output. Report the check as inconclusive if the selection is empty or any selected item has no matching result.
- Run each configured check that covers the changed code. Include checks that CI does not run.
- Confirm on disk each file, path, or symbol that you reference. Do not point documentation or code to an item that you did not verify.
- Let the owning tool change generated and tooling-managed files. Change the source or generator. Regenerate the managed file. Let the tool produce the diff.
- Update a factual reference when the code makes it wrong. Include the reference update in the same change. Keep implementation instructions out of the reference.

State what the checks cannot detect. Report each part of the change that you cannot exercise. Report each area that has no automated check. Treat each item as a known gap. A gap does not permit you to skip verification. A passing result does not show coverage that the check lacks. When the environment causes a gap, follow [Verification issues](#verification-issues).

## Task evidence

- After automated checks pass, do the runtime check. Run the application and use the changed behavior as its user does. Use the production build when the development runtime does not have the changed behavior.
- List and exercise each user flow that uses the changed code. Exercise each affected happy path, edge case, and error case. Classify each case by [Test scope](testing.md#test-scope).
- Run a destructive operation only on a disposable target that you created for the check.

Give the evidence in each task result, not only in a pull request:

- For a page or interaction, use a browser. Show each state with a screenshot, a video, or both. Select the medium that shows the change. A screenshot cannot show motion or timing.
- For a command, run it in a terminal. Give the command and its output as text. A recording is optional.
- For an HTTP endpoint, send a request. Give the request and response as text.
- Use another tool when the behavior needs it.
- If the change has no runtime behavior, state that instead of running the application. Run the check that fits the change and give its output.

Use synthetic input data when possible. Remove secrets, tokens, and personal data before you save or share evidence. Save evidence files in a location that git ignores. Give each path in the result.

If you cannot run a surface, report an [environment gap](#verification-issues). Give the best evidence you can get below that level. Do not substitute lower-level evidence for a surface you can run. A passing test is not evidence of browser behavior.

## Pull request evidence

In each pull request description that you write, use the template's `Verification` section. Give the results and the evidence for the current head commit. The state before the change is the merge base of the head commit and the base branch. Format and attach the evidence as the [pull request evidence convention](../conventions.md#pull-request-evidence) shows. Do not commit evidence files.

- Under `Checks`, list each check that you ran and its result. For a bug fix, run the test that fails on the merge base and passes on the head commit. Give the test and both results. If the test is new on the head commit, add it to a scratch copy of the merge base for the failing run. List each file that you added or changed in the scratch copy.
- Under `Happy paths`, `Edge cases`, and `Error cases`, list each scenario that you exercised in the runtime check. Give repeatable steps and the [task evidence](#task-evidence) for each scenario. If the change alters behavior that exists on the merge base, show the evidence before and after the change. If the scenario has no state on the merge base, show the evidence for the head commit only. If the change alters motion or timing that exists on the merge base, give a video of each state. For a change with no runtime behavior, write `No runtime behavior` under each scenario heading. Show the fitting check under `Checks`.
- Under `Known gaps`, list each part of the change that you could not exercise.
- If the head commit or the merge base changes after you write the description, give the check results for the current head commit. For a bug fix, run the test again on the current merge base and the current head commit. Give both results. Capture the evidence again for each scenario. If you keep earlier evidence for a scenario instead, give the short commit where you captured it. List that scenario under `Known gaps`.

## Verification issues

- **Environment gap:** A missing or broken tool, service, credential, browser, data set, or configured check stops or limits verification. Do not report a limit that the project records as a decision.
- **Lint rule defect:** Use this kind instead if a lint rule rejects correct code, accepts code it must reject, stops with an error, or gives a message that does not state the problem and the fix. Do not report a documented limit of the rule. In the issue, give the rule name, the smallest code that shows the defect, and the expected and actual results.

File only these two kinds of issue without a request. For a defect or a gap in a skill whose `source` in `skills-lock.json` is `b-mendoza/agent-skills`, use the `reporting-skill-issues` skill instead. Do not file that report in this repository. That skill keeps its own approval step.

- Search the open and closed issues of this repository first. If an issue covers the problem, link it. Otherwise, file an issue in this repository with the shared [title form](../conventions.md#issue-titles).
- In the issue, state the verification step, what is missing or broken, the action that you tried and its output, the effect on the task, and a proposed fix. Remove secrets.
- If you cannot search for or file the issue, state that in your result. Give the action that failed, its output, and the text of the issue. Do not invent a link.
- Continue with the checks that you can run. Give the issue link in your result and under `Known gaps` in the pull request.
