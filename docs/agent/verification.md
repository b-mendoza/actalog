# Verifying your work

These are general verification practices. For facts, the code is the source of truth. Passing tests do not prove that a change is correct. Complete these steps after a substantive change.

- Read the project manifest before choosing a check. Report a configured check that is missing or broken as an [environment gap](#environment-gaps). For a lint rule that gives a wrong result or stops with an error, report a [lint rule defect](#lint-rule-defects) instead. Do not guess a replacement.
- Report a check as passing after you run it against the current change and see it pass. Include failures and warnings in the result. Do not make the result appear cleaner than the command output.
- When a check reports no failures or no findings, confirm that it selected at least one item. Match each selected item to its own result in the output. Report the check as inconclusive if the selection is empty or any selected item has no matching result.
- Run each configured check that covers the changed code. Include checks that CI does not run.
- Confirm on disk each file, path, or symbol that you reference. Do not point documentation or code to an item that you did not verify.
- Let the owning tool change generated and tooling-managed files. Change the source or generator. Regenerate the managed file. Let the tool produce the diff.
- Update a factual reference when the code makes it wrong. Include the reference update in the same change. Keep implementation instructions out of the reference.

State what the checks cannot detect. Report each part of the change that you cannot exercise. Report each area that has no automated check. Treat each item as a known gap. A gap does not permit you to skip verification. A passing result does not show coverage that the check lacks. When the environment causes a gap, follow [Environment gaps](#environment-gaps).

## Runtime checks

- Passing automated checks do not complete verification. After they pass, run the application and use the changed behavior as its user does.
- Use a browser for a page or an interaction. Use a terminal for a command. Send a request for an HTTP endpoint. Use another tool when the behavior needs it.
- Use the production build when the development runtime does not have the changed behavior.
- List each user flow that uses the changed code. Exercise each flow in the runtime check.
- Exercise each happy path, each edge case, and each error case that the change affects.
- Run a destructive operation only on a disposable target that you created for the check.
- An edge case is an input or a state at a limit of what the code accepts. Use [Test organization](testing.md#test-organization) to classify each case.
- A change with no runtime behavior needs no runtime check. State that, and run the check that fits the change.

## Task evidence

- Give the evidence in each task result, not only in a pull request.
- Use synthetic input data when possible. Remove secrets, tokens, and personal data before you save or share evidence.
- Save evidence files in a location that git ignores. Give each path in the result.
- For a page or an interaction in a browser, give a screenshot of each state. Also give a video for a flow with more than one step.
- For a command, give the command and its output as text. A recording is optional.
- For an HTTP endpoint, give the request and the response as text.
- For a change with no runtime behavior, give the output of the check that fits the change.
- If you cannot run a surface, report an [environment gap](#environment-gaps). Give the best evidence that you can get below that level.
- Do not give evidence from a lower level in place of evidence from a higher surface that you can run. A passing test is not evidence of browser behavior.

## Pull request evidence

- Put the `Verification` section in each pull request description that you write. The pull request template holds its headings.
- Under `Checks`, list each check that you ran and its result for the head commit.
- Under `Happy paths`, `Edge cases`, and `Error cases`, list each scenario that you exercised in the runtime check. Include the evidence that [Task evidence](#task-evidence) requires.
- For a change with no runtime behavior, write `No runtime behavior` under the scenario headings. Show the fitting check under `Checks`.
- Under `Known gaps`, list each part of the change that you could not exercise. Link each environment gap issue.
- Attach media to the pull request. Do not commit evidence files.

## Environment gaps

- Treat a missing or broken tool, service, credential, browser, data set, or configured check that stops or limits verification as an environment gap.
- Do not report a limit that the project records as a decision. It is not an environment gap.
- Search the open and closed issues of this repository for the environment gap first. If an issue covers it, link that issue. Do not file a second issue.
- If no issue covers the environment gap, file an issue in this repository. You do not need a request from the user. An environment gap issue and a lint rule defect issue are the only kinds of issue that you can file without a request.
- Give the issue the [title form](../conventions.md#issue-titles) that the shared conventions define.
- In the issue, state the verification step, what is missing or broken, the action that you tried and its output, the effect on the task, and a proposed fix. Remove secrets.
- If you cannot search for or file the issue, state that in your result. Give the action that failed, its output, and the text of the issue. Do not invent a link.
- Continue with the checks that you can run. Give the issue link in your result and under `Known gaps` in the pull request.
- For a defect or a gap in a skill whose `source` in `skills-lock.json` is `b-mendoza/agent-skills`, use the `reporting-skill-issues` skill. Do not file that report in this repository. That skill keeps its own approval step.

## Lint rule defects

- Treat a lint rule that rejects correct code, accepts code that it must reject, stops with an error, or gives a message that does not state the problem and the fix as a lint rule defect.
- Do not report a limit that the documentation of the rule records. It is not a lint rule defect.
- Report a lint rule defect with the steps for an [environment gap](#environment-gaps).
- In the issue, give the rule name, the smallest code that shows the lint rule defect, the result that you expected, and the result that the rule gave.
