# Execution Brief - ACT-6 Task 2: Correct ACT-6 conflicts in product decisions

## Objective

Remove contradictory product guidance before the relay and adapter work starts. Correct only ACT-6 conflicts in `docs/product-decisions.md`.

## Relevant Requirements and Context

- Source task: `docs/ACT-6-tasks.md`, Task 2. Jira Subtask: ACT-63. Linear is the real platform. The approved workflow uses Jira playbook terms for the local child mapping. No platform operation is part of this task.
- Invocation mode: `orchestrated`. The task plan has `## Jira Subtasks`, the ACT-63 row, and the matching inline field. All required task fields exist. Priority is Risk=3, Complexity=2, Value-unlock=5, Dependency=5, Total=15/20.
- Hard dependency: Task 1. Soft dependencies: None. Parallel work in this execution group: None. Task 1 is complete under amended T1-GAPS scope. The integration table records ACT-62 as Done. Older Task 1 text and survey metadata still say tracker completion was pending. These historical statements do not undo the supplied dependency completion. No tracker read is needed.
- Evidence: `docs/ACT-6-task-1-survey.md` and its retained `docs/ACT-6-task-1-survey/` directory. The survey covers 13 named surfaces and 14 products. It records partial native evidence for Claude Code and partial cooperative evidence for Grok Bot. Other surfaces remain unobserved. Completion does not prove complete product coverage.
- T1-GAPS moved gaps 1, 2, 3, 4, 5, and 7 to Tasks 4, 8, 9, 10, and 11. It accepted existing evidence for gaps 6, 8, and 9. Four OS checks remain user-deferred. See `closing-scope-disposition.json` and `current-validation.json` in the survey directory. Missing behavior did not become proved behavior.
- Requirement trace: TC8/CQ8, PF1, SCOPE-1, SURF-1, BLOCK-1, OSS-1, and PF2. ARCH-1, FB-1, CQ1/CQ2/CQ6/CQ7, SEC-1, TC7, and TC9 supply relevant boundaries. `CLAUDE.md` makes product decisions authoritative for agents, so the conflict correction must precede production implementation.
- `docs/ACT-6-upfront-critique.md`, iteration 3, confirms the correction is authorized. It raises no unresolved Task 2 authorization question. Task 11 owns later design and architecture alignment with delivered behavior.

## Implementation Notes

Use the canonical product file. Qualify existing passages where they conflict with the accepted ACT-6 experiment. Keep each change traceable to a recorded decision. Use short, active sentences and preserve exact technical names.

| Existing passage                                                                                                 | Required correction and authority                                                                                                                                                                                                                                                                                    |
| ---------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Interview plan requires interviews before more build work. Its preferred segment is startups.                    | PF1 permits this experiment despite the unmet interview gate. First users are individuals using CLI harnesses, ADEs, and AI assistants. Preserve interview methods and commercial hypotheses. Do not claim interviews occurred.                                                                                      |
| Purpose says validation precedes actions and identity is in current scope.                                       | SCOPE-1 limits ACT-6 to capture, correlated local records, and feedback. ACT-8 owns classification, validation, qualification, judging, and evaluation. Preserve later identity and permissions goals.                                                                                                               |
| Validation failure, error, or uncertainty automatically holds an action for approval.                            | BLOCK-1 requires fail-open behavior with a reported gap for Actalog errors, timeouts, relay failure, record-write failure, and judge unavailability. ACT-8 chooses blocking or human escalation only when necessary, as least-desirable outcomes. ACT-6 supplies only a block capability bound to one pending event. |
| MVP requires a CLI shim and MCP proxy and lists a different initial harness set.                                 | ARCH-1 and SURF-1 require one shared local path with thin adapters and one-time native setup. Normal launch commands stay unchanged. Claude Code and cooperative Grok Bot are first-release targets. CQ7 defers the optional proxy. The local Actalog MCP feedback server remains in scope.                          |
| Open source boundary promises publication from the first commit and keeps integrations closed.                   | Both OSS-1 iterations require build first and publication later. Later publication includes the thin local hook, relay, MCP server, redaction, identity, records, reports, and verifier. Preserve unrelated closed product logic and extension goals. Do not publish source or decide a license.                     |
| Build order and MVP exit text can require identity, policy, recovery, or later adapters before ACT-6 can finish. | TC8 permits narrow qualifications where those passages contradict ACT-6. Keep broader future goals and existing recovery decisions. Do not replace the roadmap.                                                                                                                                                      |

State the first-release boundary as planned scope. Records and test-producer feedback stay on the machine that runs the integration. For Grok Bot this is the Bot's cloud computer. SEC-1 excludes Actalog off-machine runtime traffic. Signed releases, published checksums, and install hash pinning are approved requirements, not proof of delivery or authorization to publish during this task.

PF2 is the explicit exception to the complete-integration rule. A skill asks Grok Bot to report before and after high-impact actions through local command MCP. MCP returns feedback in the same turn. Skipped calls are invisible. Do not claim independent complete capture, an individual-plan pre-action hook, automatic next-turn injection, or skill-enforced blocking. The required Claude Code coverage remains a delivery requirement, not a survey result.

TC7 uses session keys for deterministic correlation, not authentication or reusable identity. Native session IDs and agent IDs have distinct roles. Unknown bindings remain unbound. Do not turn probe fixture tokens into the production contract. GBOT-1 is deferred to ACT-73 outside ACT-6, with no dependency.

Open questions for Phase 6 follow. These are recorded review questions under the caller's instruction, not unanswered upstream readiness questions or new decisions.

- Does a focused ACT-6 section plus local qualifications remove all conflicting unconditional statements? Check Purpose, Validation and ownership, Open source boundary, MVP scope, Build order, and Interview plan. Prefer the smallest sufficient edit. Do not rewrite unrelated strategy.
- The task names an identity-reuse conflict, but the product file states broad identity scope without an explicit reuse mechanism. Which existing claims need qualification? Do not invent identity behavior to satisfy that wording.
- How should the edit distinguish thin local integration layers planned for later publication from unrelated closed extensions and product logic? Use OSS-1. Escalate any remaining boundary ambiguity instead of making a new source policy.
- Are proposed edits adding unsupported delivery claims or unrelated scope? Survey completion does not prove full coverage. New runtime contracts, OS guarantees, enterprise features, roadmap estimates, or broad text cleanup lack Task 2 authorization.

## Definition of Done

1. The product file permits the approved ACT-6 experiment despite the unmet interview gate. It does not claim interviews occurred.
2. ACT-6 guidance uses native setup and the shared local path. It requires no wrapper or MCP proxy. It distinguishes Claude Code from the cooperative Grok Bot exception.
3. Failure guidance requires fail-open behavior with gaps. Blocking and human escalation remain least-desirable ACT-8 choices, not automatic Actalog failure behavior.
4. The file distinguishes correlation now from identity reuse and future identity goals. It states build first and open-source later. This task publishes nothing.
5. Review the diff against both Decisions Log iterations, with iteration 2 taking precedence. Every changed passage resolves an ACT-6 conflict. Preserve unrelated text and future goals that ACT-6 did not reject.

## Likely Files / Artifacts Affected

Eventual implementation changes only existing `docs/product-decisions.md`. No service source, package, infrastructure, test, or configuration change is in scope.

This preparation stage writes only `docs/ACT-6-task-2-brief.md`. The selected task's downstream execution plan, test specification, and refactoring plan belong to their assigned specialists. They are not produced here.

## Resolved Questions and Decisions

- Upstream starting questions: None. The task explicitly authorizes only ACT-6 conflict edits. Required dependencies and orchestrated child mapping are satisfied.
- The Decisions Log is later authority over earlier task wording. Read both iterations. Apply PF2's cooperative Grok exception over PF1's general complete-integration rule. Apply BLOCK-1 over earlier fail-closed guidance. OSS-1 iteration 2 confirms delayed publication.
- TC8 authorizes the narrow product correction. Its historical task numbers refer to the former plan. Current Task 2 owns this correction; current Task 11 owns delivered design and architecture alignment.
- The upfront critique notes that survey evidence is not necessary to authorize each fixed correction. Preserve the approved task order. Do not reopen the completed dependency or broaden Task 2 into new feasibility work.
- Task 1's probe exception permits no product traffic exception. Accepted evidence gaps and moved checks do not add work to Task 2. Phase 6 questions above remain conscious follow-up review items.
- No re-plan or decisions file was supplied. No external reference was fetched. Local decisions and retained evidence suffice for this brief.

## Constraints

- Implement only Task 2's agreed scope. Avoid unrelated files and preserve recovery decisions, later identity and permissions goals, commercial goals, interview methods, and unrelated text.
- Surface ambiguity instead of guessing. Record wrong premises, decision conflicts, and unjustified scope for Phase 6. Do not invent a product decision.
- Treat the selected task's downstream test specification and refactoring plan as authorities once produced. They must preserve this one-task boundary.
- Do not advance to another task or stage during this preparation. Do not edit progress, task-plan, survey, product, code, tests, configuration, git state, or platform state here.
- Keep this brief on disk, unstaged and uncommitted. Do not commit, push, switch branches, open pull requests, create issues, or publish anything.
