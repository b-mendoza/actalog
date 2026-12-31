# Verifying your work

Read the [repository pull request template](../../.github/pull_request_template.md) before collecting PR evidence. Remove its comments from the published description. Run the affected service’s lint check after substantive changes. Run its test suite before a commit. Escalate doubts about correctness. Do not claim success while doubt remains.

- Read the project manifest before choosing a check. If a missing or broken configured check is an [environment gap](#verification-issues), report the gap. For a lint rule that gives a wrong result or stops with an error, report a [lint rule defect](#verification-issues) instead. Do not guess a replacement.
- Report a check as passing only after you run it against the current change and see it pass. Include failures and warnings. Do not make the result look cleaner than the command output.
- When a check reports no failures or no findings, confirm that it selected at least one item. Match each selected item to its own result in the output. Report the check as inconclusive if the selection is empty or any selected item has no matching result.
- Run each configured check that covers the changed code. Include checks that CI does not run.
- Confirm on disk each file, path or symbol that you reference.
- Let the owning tool change generated and tooling-managed files. Change the source or generator. Regenerate the managed file.
- Update a factual reference when the code makes it wrong. Include the reference update in the same change. Keep implementation instructions out of the reference.

State what the checks cannot detect. Report each part of the change that you cannot exercise. Report each area that has no automated check. Treat each item as a known gap. A gap does not permit you to skip verification. A passing result does not show coverage that the check lacks. When the environment causes a gap, follow [Verification issues](#verification-issues).

## Task evidence

- After automated checks pass, do the runtime check. Run the application and use the changed behavior as its user does. Use the production build when the development runtime does not have the changed behavior.
- List and exercise each user flow that uses the changed code. Exercise each affected happy path, edge case, and error case. Classify each case by [Test scope](testing.md#test-scope).
- Run a destructive operation only on a disposable target that you created for the check.

Give the evidence in each task result. Include the evidence in the pull request description when you create the pull request. Attach each evidence file that the task produced. Do not ask the user whether to attach evidence. Do not offer to attach it later. A description without its evidence is incomplete.

Attach evidence when you create the pull request. If the first tool cannot attach it, use the GitHub CLI attachment option in the same task. Match each relative path in the description to its attachment. Keep videos in separate paragraphs so the player can load them. See the [worked examples](pull-request-evidence.md) for attachments, VHS recordings and charts.

The Before state is the merge base with the target branch. The After state is the head commit. Label each with its short commit. Show both for an existing behavior and only After for a new one. Give repeatable steps. Use video for timing or motion. If either commit changes, rerun checks and recapture evidence. If you retain older evidence, give its commit and list the scenario under Known gaps. For a change without runtime behavior, write “No runtime behavior” under each scenario and put the check output under Checks.

For a bug fix, give the failing result on the merge base and the passing result on the head. Add a new regression test to a scratch copy of the base for that comparison. List every file added or changed in that copy.

- For a page or interaction, use a browser. Show each state with a screenshot, a video, or both. Select the medium that shows the change. A screenshot cannot show motion or timing.
- For terminal output that a product user sees, give a video of each state for each affected scenario. This includes CLI output, scripts that users run, and probe or benchmark reports. Record the real built binary in a terminal. Show all states, layout shifts, and timing. Use a screenshot only as extra evidence. Put any raw text output in a closed `<details>` block below the videos. Text alone is not evidence. Keep check output, such as test and lint results, as text under `Checks`.
- If a change alters a measured value, give a Before and After chart image in the pull request description. This includes time, memory, size, cost, counts, and resource use. Measure both states with the same command on the same machine. Run at least five measurements per state. Show the spread. Label the axes and give the units. Label each state with its short commit. Use a scratch script to render a PNG with matplotlib through `uv run --with matplotlib`. Do not commit the script. Put a table of raw measurements in a closed `<details>` block below the chart. A table or prose alone is not evidence.
- For an HTTP endpoint, send a request. Give the request and response as text.
- Treat a new or changed documented command, procedure, or example as runtime behavior. Run it as its reader would and give the evidence. If the change has no runtime behavior, state that instead of running the application. Run the check that fits the change and give its output.

Use VHS for terminal recordings. Show screenshots in a Before and After table with captions when both states exist. Give HTTP requests and responses in separate code blocks.

Use synthetic input data when possible. Remove secrets, tokens, and personal data before you save or share evidence. Save evidence files in a location that git ignores. Give each path in the result.

If you cannot run a surface because of an [environment gap](#verification-issues), report the gap. In that case, give the best evidence you can get below that level. Do not substitute lower-level evidence for a surface you can run. A passing test is not evidence of browser behavior.

## Verification issues

- **Environment gap:** A missing or broken tool, service, credential, browser, data set, or configured check stops or limits verification. Defects that [Blockers](workflow.md#blockers) covers are not environment gaps. Do not report a limit that the project records as a decision.
- **Lint rule defect:** Use this kind instead if a lint rule rejects correct code, accepts code it must reject, stops with an error, or gives a message that does not state the problem and the fix. Do not report a documented limit of the rule. In the issue, give the rule name, the smallest code that shows the defect, and the expected and actual results.

File only these two kinds of issue without a request. For a defect or a gap in a skill whose source in the skill lock is `b-mendoza/agent-skills`, use the `reporting-skill-issues` skill instead. Do not file that report in this repository. That skill keeps its own approval step.

- Search the open and closed issues of this repository first. If an issue covers the problem, link it. Otherwise, file an issue in this repository with the shared [title form](#issue-titles).
- In the issue, state the verification step, what is missing or broken, the action that you tried and its output, the effect on the task, and a proposed fix. Remove secrets.
- If you cannot search for or file the issue, state that in your result. Give the action that failed, its output, and the text of the issue. Do not invent a link.
- Continue with the checks that you can run. Give the issue link in your result and under `Known gaps` in the pull request.

## Issue titles

Give the title of each environment gap issue and each lint rule defect issue the form `<kind> (<effect>): <item> <problem>`. Use the rule name as the item for a lint rule defect. The fixed start lets maintainers find these issues with one search and order them by effect.

For `Environment gap`, use `blocks` when the verification step cannot run. Use `limits` when the step runs but checks less than it must.

For `Lint rule defect`, use `false negative` when the rule accepts code that it must reject. Use `error` when the rule stops with an error. Use `false positive` when the rule rejects correct code. Use `message` when the message does not state the problem and the fix.

Use the first effect that applies in the order shown. Give the other effects in the issue body.

```text
Environment gap (blocks): browser cannot start
Lint rule defect (false negative): no-module-scope-time accepts Date.now() in a module initializer
```
