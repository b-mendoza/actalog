# Verifying your work

Complete these steps after a substantive change.

- Read the project manifest before choosing a check. If a missing or broken configured check is an environment gap, report the gap. For a lint rule that gives a wrong result or stops with an error, report a lint rule defect instead. Do not guess a replacement.
- Report a check as passing after you run it against the current change and see it pass. Include failures and warnings in the result. Do not make the result appear cleaner than the command output.
- When a check reports no failures or no findings, confirm that it selected at least one item. Match each selected item to its own result in the output. Report the check as inconclusive if the selection is empty or any selected item has no matching result.
- Run each configured check that covers the changed code. Include checks that CI does not run.
- Verify cited files and symbols on disk. Regenerate managed outputs with their owning tool.

Report unexercised changes, uncovered areas and check limitations as known gaps. Continue the remaining checks. For environment gaps, follow Verification issues.

## Task evidence

- After automated checks pass, do the runtime check. Run the application and use the changed behavior as its user does. Use the production build when the development runtime does not have the changed behavior.
- List and exercise each user flow that uses the changed code. Exercise each affected happy path, edge case, and error case. Classify each case by [Test scope](testing.md#test-scope).
- Run a destructive operation only on a disposable target that you created for the check.

Give the evidence in each task result. Include the evidence in the pull request description when you create the pull request. Attach each evidence file that the task produced. Do not ask the user whether to attach evidence. Do not offer to attach it later. A description without its evidence is incomplete.

Use these rules to select the evidence:

- For a page or interaction, use a browser. Show each state with a screenshot, a video, or both. Select the medium that shows the change. A screenshot cannot show motion or timing.
- For terminal output that a product user sees, give a video of each state for each affected scenario. This includes CLI output, scripts that users run, and probe or benchmark reports. Record the real built binary in a terminal. If the scenario has a state on the merge base, record the merge base (Before) and the head commit (After) with the same steps. Otherwise, record the head commit only. Show all states, layout shifts, and timing. Use a screenshot only as extra evidence. Put any raw text output in a closed `<details>` block below the videos. Text alone is not evidence. Keep check output, such as test and lint results, as text under `Checks`.
- If a change alters a measured value, give a Before and After chart image in the pull request description. This includes time, memory, size, cost, counts, and resource use. Measure both states with the same command on the same machine. Run at least five measurements per state. Show the spread. Label the axes and give the units. Label each state with its short commit. Put a table of raw measurements in a closed `<details>` block below the chart. A table or prose alone is not evidence.
- For an HTTP endpoint, send a request. Give the request and response as text.
- Treat a new or changed documented command, procedure, or example as runtime behavior. Run it as its reader would and give the evidence. If the change has no runtime behavior, state that instead of running the application. Run the check that fits the change and give its output.

Use synthetic input data when possible. Remove secrets, tokens, and personal data before you save or share evidence. Save evidence files in a location that git ignores. Give each path in the result.

If you cannot run a surface because of an environment gap, report the gap. In that case, give the best evidence you can get below that level. Do not substitute lower-level evidence for a surface you can run. A passing test is not evidence of browser behavior.

## Verification issues

- **Environment gap:** A missing or broken tool, service, credential, browser, data set, or configured check stops or limits verification. Defects that [Blockers](workflow.md#blockers) covers are not environment gaps. Do not report a limit that the project records as a decision.
- **Lint rule defect:** Use this kind instead if a lint rule rejects correct code, accepts code it must reject, stops with an error, or gives a message that does not state the problem and the fix. Do not report a documented limit of the rule. In the issue, give the rule name, the smallest code that shows the defect, and the expected and actual results.

Only these two kinds qualify for automatic filing. Apply the repository’s skill-reporting exception first.

- Search open and closed issues first. Link an existing match or file an issue with the shared title form.
- In the issue, state the verification step, what is missing or broken, the action that you tried and its output, the effect on the task, and a proposed fix. Remove secrets.
- If you cannot search for or file the issue, state that in your result. Give the action that failed, its output, and the text of the issue. Do not invent a link.
- Continue with the checks that you can run. Give the issue link in your result and under `Known gaps` in the pull request.
