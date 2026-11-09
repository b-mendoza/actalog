# Refactoring Recommendation - ACT-6 Task 2: Correct ACT-6 conflicts in product decisions

## Verdict

No refactoring needed.

The validated brief, execution plan, and test specification match ACT-6 Task 2. The planned implementation changes only `docs/product-decisions.md`. Its existing sections can hold the authorized corrections. No code, test, or document restructuring is needed to make those corrections.

This recommendation uses the decisions captured in the brief. Iteration 2 takes precedence. No external references were fetched. Local scope and the inspected product file are sufficient for this verdict.

## Before Implementation

None. No cleanup is required before the product correction. The brief confirms authorization and dependency completion. Do not reopen Task 1 readiness as a refactoring prerequisite.

## During Implementation

None. The local sentence and bullet corrections are the task itself. They do not require a separate refactoring step.

Keep the existing product sections. A compact ACT-6 description under MVP scope can state the shared path and cooperative Grok exception once. Use it only if it reduces repetition. Correct conflicting unconditional sentences in their existing sections as well. A scope paragraph cannot resolve a mandatory hold or interview gate that still applies elsewhere.

Review Purpose and problem, Validation and ownership, Open source boundary, MVP scope, Build order, and Interview plan together. Include the purchase example and the closed integrations rationale. Map each changed passage to the brief's accepted decisions. Preserve unrelated text and future goals. These actions implement the existing plan; they add no cleanup scope.

## Out of Scope

- Moving product rules to new files, splitting the product document, or reorganizing its headings.
- Broad prose cleanup, term changes, unrelated formatting, or revised roadmap estimates.
- Changes to design or architecture documents. Task 11 owns their later alignment with delivered behavior.
- New runtime schemas, identity mechanisms, helpers, test harnesses, service changes, or survey work.
- New source policy, a license choice, publication work, enterprise requirements, or ACT-73 work.

Keep Recovery decisions, Names and terms, interview methods, commercial hypotheses, Go/Continue/Kill criteria, and later identity and permissions goals. Their presence does not justify restructuring. Change a passage only when the captured ACT-6 decisions establish a conflict.

## Impact on Existing Tests

No existing runtime test needs a change. This task edits product prose. Go, Vitest, browser, and service lint suites cannot establish agreement with the accepted product decisions. Add no executable tests or prose snapshots.

Use test-specification groups G1 through G7 for manual acceptance of the edited source and diff. They cover scope, integration limits, fail-open behavior, correlation, locality, publication boundaries, and preservation of unrelated decisions. Review complete affected sections to detect conflicts across passages.

Use G8 for the two mechanical checks on the eventual product edit:

```sh
git diff --check -- docs/product-decisions.md
frontend/node_modules/.bin/oxfmt --check docs/product-decisions.md
```

Mechanical checks do not prove product agreement or runtime delivery. This recommendation does not report implementation acceptance checks as completed.

## Blockers / Ambiguities

Blockers: None. The following Phase 6 review questions remain from the validated inputs. They are not new policy or upstream readiness conditions.

1. Does the smallest local correction remove every unconditional ACT-6 conflict? Check the mandatory purchase hold, interview gate, and MVP exit rule as well as any new scope description. Use BLOCK-1, PF1, and TC8/CQ8.
2. Which existing identity claims need qualification under SCOPE-1 and TC7? Purpose makes identity current scope, and Build order includes later identity work. The product file defines no explicit identity-reuse mechanism. A new reuse design or fixture-derived authentication contract would rest on an unsupported premise.
3. Do both the closed integrations statement and its rationale exclude the local parts approved for later publication under OSS-1? If the captured decisions do not place a component, retain the question for Phase 6. Do not choose a new source boundary.
4. Does any proposed passage turn planned coverage or release requirements into delivery claims? PF2 does not provide independent complete Grok capture or skill-enforced blocking. Task 1 completion does not prove full coverage or OS support. Keep those limits explicit under SURF-1, PF2, SEC-1, and the brief's T1-GAPS notes.
5. Can each changed passage map to an authorized ACT-6 conflict? New runtime contracts, source policy, roadmap estimates, and broad documentation cleanup exceed this task. Record any such proposal for Phase 6 instead of adding it to implementation.
