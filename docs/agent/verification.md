# Verifying your work

These are general verification practices. For facts, the code is the source of truth. Passing tests do not prove that a change is correct. Complete these steps after a substantive change.

- Read the project manifest before choosing a check. Report a configured check that is missing or broken. Do not guess a replacement.
- Report a check as passing after you run it against the current change and see it pass. Include failures and warnings in the result. Do not make the result appear cleaner than the command output.
- Run each configured check that covers the changed code. Include checks that CI does not run.
- Confirm on disk each file, path, or symbol that you reference. Do not point documentation or code to an item that you did not verify.
- Let the owning tool change generated and tooling-managed files. Change the source or generator. Regenerate the managed file. Let the tool produce the diff.
- Update a factual reference when the code makes it wrong. Include the reference update in the same change. Keep implementation instructions out of the reference.

State what the checks cannot detect. Report each part of the change that you cannot exercise. Report each area that has no automated check. Treat each item as a known gap. A gap does not permit you to skip verification. A passing result does not show coverage that the check lacks.

## Runtime checks

- Passing automated checks do not complete verification. After they pass, run the application and use the changed behavior as its user does.
- Use a browser for a page or an interaction. Use a terminal for a command. Send a request for an HTTP endpoint. Use another tool when the behavior needs it.
- Use the production build when the development runtime does not have the changed behavior.
- Exercise each happy path, each edge case, and each error case that the change affects.
- An edge case is an input or a state at a limit of what the code accepts. Use [Test organization](testing.md#test-organization) to classify each case.
- A change with no runtime behavior needs no runtime check. State that, and run the check that fits the change.

## Pull request evidence

- Put the `Verification` section in each pull request description that you write. The pull request template holds its headings.
- Under `Checks`, list each check that you ran and its result for the head commit.
- Under `Happy paths`, `Edge cases`, and `Error cases`, list each scenario that you exercised in the runtime check. Include its evidence.
- Fit the evidence to the surface. Browser behavior needs a screenshot or a video. Terminal behavior needs the command and its output as text. A recording is optional. An HTTP endpoint needs the request and the response as text.
- For a change with no runtime behavior, write `No runtime behavior` under the scenario headings. Show the fitting check under `Checks`.
- Remove secrets, tokens, and personal data from the evidence before you publish it.
- Attach media to the pull request. Do not commit evidence files.
