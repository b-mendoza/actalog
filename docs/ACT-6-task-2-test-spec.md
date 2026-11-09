# Test Specification - ACT-6 Task 2: Correct ACT-6 conflicts in product decisions

## Test Framework and Conventions

This task changes prose in `docs/product-decisions.md`. Its test target is consistent product guidance. Use manual semantic review of the source document and its diff. No runtime test framework applies. Add no test file, helper, fixture, mock, dependency, or test harness.

The validated brief and execution plan have matching ACT-6 Task 2 identities. Use the brief's captured decisions from both Decisions Log iterations. Iteration 2 takes precedence. The brief captures the approved scope, so the reviewer need not reread the whole raw task plan. No decisions file was supplied.

The repository has these relevant checks and test patterns:

- `.oxfmtrc.json` defines root formatting. `lefthook.yml` uses oxfmt for staged files. `frontend/package.json` declares `lint:oxfmt` with `oxfmt --check`. The installed `frontend/node_modules/.bin/oxfmt` supports explicit paths and check mode. Use that mode on the one product file.
- Frontend tests use colocated Vitest files and direct `expect` assertions. For example, `frontend/src/domains/landing/site-metadata.mod.test.ts` checks generated metadata. CLI tests use Go `testing` and Testify. For example, `cli/internal/bindings/bindings_test.go` checks middleware behavior. Neither pattern checks product policy meaning.
- Frontend and backend quality workflows select service paths. A product Markdown change alone does not trigger those service workflows. The secrets workflow applies repository-wide, but it cannot establish product agreement.
- `docs/conventions.md` requires checks against the source. `docs/agent/testing.md` requires checks that detect plausible regressions. `docs/agent/verification.md` requires reporting uncovered areas. Read the actual product file, not a generated copy or a survey fixture.

No external reference was fetched. The local task contracts and verification guidance suffice.

## Test Groups

All semantic groups below are manual document acceptance checks. Given/When/Then describes what the reader must understand from the text. It does not specify executable tests. P0 checks cover contradictions that can misdirect implementation. P1 checks preserve scope and text quality.

### G1: The experiment can start within its approved scope, P0

Given the interview gate is unmet, when a reader reads Purpose and problem, MVP scope, Build order, and Interview plan together, then the text permits the approved ACT-6 experiment. It makes no claim that interviews occurred. PF1 identifies individuals using CLI harnesses, ADEs, and AI assistants as the first experimental users.

ACT-6 covers capture, correlated local records, and test-producer feedback. ACT-8 owns classification, validation, qualification, judging, and evaluation. The wider identity, permissions, validation, and recovery goals remain future product goals. The broader roadmap and MVP exit rule do not require those goals or later adapters before ACT-6 can finish.

Check the edge case where a new scope paragraph permits the experiment but an unchanged unconditional interview or exit rule still forbids it. Fail this review if both rules remain in force. Authority: PF1, SCOPE-1, TC8/CQ8.

### G2: Setup and capture expectations differ by integration, P0

Given a reader plans the first release, when the reader checks setup and integration requirements, then the text requires one shared local path with thin adapters and one-time native setup. Users keep normal launch commands. Neither a wrapper nor an MCP proxy is required. CQ7 defers the optional proxy. The local Actalog MCP feedback server remains in scope.

Claude Code and cooperative Grok Bot are the planned first-release targets. Required Claude Code coverage remains a delivery requirement, not a completed survey finding. PF2 is the explicit exception to the general complete-integration rule.

For Grok Bot, a skill asks for reports before and after high-impact actions through local command MCP. MCP returns feedback in the same turn. If the Bot skips a call, Actalog cannot see that action through this path. The text must not imply complete independent capture, an individual-plan pre-action hook, automatic next-turn injection, or skill-enforced blocking. Read the capture claims together with the failure and blocking guidance. Authority: ARCH-1, SURF-1, CQ7, PF2.

### G3: Actalog faults leave actions open and expose gaps, P0

Given each of these cases separately, when a reader applies the failure guidance, then the rule requires fail-open behavior with a reported gap:

- An Actalog error.
- A timeout.
- A relay failure.
- A record-write failure.
- Judge unavailability.

Neither uncertainty nor a failed check automatically requires human approval. Review both the generic failure sentence and the expensive-domain purchase example. ACT-8 can choose blocking or human escalation only when necessary, as the least-desirable outcomes. ACT-6 supplies a block capability tied to one pending event. The text does not turn it into a session hold, a hold/resume design, or Grok skill enforcement.

This review checks the written rule. It does not simulate a fault or prove runtime gap reporting. Authority: BLOCK-1, SCOPE-1, PF2.

### G4: Correlation does not promise reusable identity, P0

Given the reader sees ACT-6 session keys, when the reader compares current scope with later identity goals, then the text describes deterministic correlation. It does not promise authentication or reusable identity. Native session IDs and agent IDs have distinct roles. Unknown bindings remain unbound.

Check that broad current identity claims no longer make identity delivery an ACT-6 condition. Preserve later persistent identity and permissions goals. Do not require removal of an identity-reuse mechanism that the product file never defines. Do not derive a production schema or authentication rule from probe tokens. Authority: TC7, SCOPE-1, TC8.

### G5: Runtime locality and evidence limits remain clear, P0

Given either first-release integration, when the reader asks where records and test-producer feedback stay, then the text points to the machine that runs the integration. For Grok Bot this is the Bot's cloud computer. SEC-1 excludes Actalog off-machine runtime traffic. A Task 1 probe exception does not authorize product runtime traffic.

Signed releases, published checksums, and install hash pinning remain approved requirements. The text does not claim this task delivers or publishes them. Task 1 completion does not prove full product coverage or OS support. Accepted evidence gaps and deferred checks remain with their assigned owners. GBOT-1 remains deferred to ACT-73 outside ACT-6, with no dependency. Authority: SEC-1, SURF-1, T1-GAPS and GBOT-1 as captured in the brief.

### G6: Publication timing and source boundaries agree, P0

Given the reader checks Open source boundary and its rationale, when the reader compares them with ACT-6 scope, then the text states build first and publication later. The planned open local parts include the thin local hook, relay, MCP server, redaction, identity, records, reports, and verifier. Preserve the signed log specification and broader identity and permissions goals.

Check the closed integrations statement and its rationale together. Neither may recapture the local parts approved for later publication. Preserve unrelated closed undo, extensions, interface contract, and product engine goals. Leave the license undecided. No publication operation belongs to this task. Escalate an unclear component boundary to Phase 6. Authority: both OSS-1 iterations, with iteration 2 taking precedence.

### G7: Each edit resolves an approved conflict, P1

Given the initial product diff and the final product diff, when the reviewer checks each new hunk, then each edit maps to an ACT-6 decision captured in the brief. Read the complete affected sections after the hunk review. Check Purpose and problem, Validation and ownership, Open source boundary, MVP scope, Build order, and Interview plan together.

Preserve recovery decisions, names and terms, interview methods, commercial hypotheses, Go/Continue/Kill criteria, later goals, and unrelated text. No new estimate, runtime contract, OS guarantee, enterprise requirement, source policy, or broad prose cleanup is authorized. No implementation file other than `docs/product-decisions.md` changes. Existing user changes and planning artifacts are outside this implementation diff. Authority: TC8/CQ8 and brief Definition of Done item 5.

### G8: The product document passes mechanical checks, P1

Run from the repository root after the product edit:

```sh
git diff --check -- docs/product-decisions.md
frontend/node_modules/.bin/oxfmt --check docs/product-decisions.md
```

Both commands must exit successfully. The first detects whitespace errors in the diff. The second checks formatting with the configured formatter. Neither detects policy conflicts. Inspect any failure and limit corrections to the product file. Report a missing or broken tool. Do not fetch a replacement or silently skip the check.

## Definition of Done Coverage

| Brief item                                                                                                                             | Planned acceptance check                                                                                                                                              | Reliable automation and limit                                                                                                                                  |
| -------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Permit the experiment despite the unmet interview gate, without claiming interviews occurred.                                       | G1 reviews the gate, first experimental users, and local qualifications. G7 preserves interview methods and commercial hypotheses.                                    | No reliable semantic automation. Manual acceptance is required. See the limits below.                                                                          |
| 2. Use native setup and the shared local path, without a required wrapper or proxy. Distinguish Claude Code from cooperative Grok Bot. | G2 checks normal launch commands, proxy/server distinction, PF2 omissions, and required versus observed coverage. G5 checks locality and unsupported delivery claims. | No reliable semantic automation. Runtime integration tests cannot verify this prose correction.                                                                |
| 3. Require fail-open behavior with gaps. Keep blocking and human escalation as least-desirable ACT-8 choices.                          | G3 reviews each fault case, uncertainty, the purchase example, and pending-event block scope. G2 checks Grok limits.                                                  | No reliable semantic automation. This task does not implement fault handling.                                                                                  |
| 4. Distinguish current correlation from identity reuse and later goals. Build first and publish later. Publish nothing.                | G4 reviews identity meaning. G6 checks timing, both source lists, rationale, and the undecided license. G5 checks release claims. G7 checks scope.                    | No reliable semantic automation. Read-only commands and a one-file edit need no publication operation. A document check cannot prove remote publication state. |
| 5. Trace each change to both decision iterations, with iteration 2 taking precedence. Preserve unrelated text and future goals.        | G7 maps each hunk to the brief's captured decisions and reviews the full sections. All P0 groups use that precedence.                                                 | G8 automates formatting and whitespace only. Diff and status output support a manual scope review. They do not establish intent or decision precedence.        |

The lack of semantic automation is an explicit coverage gap. It is not an instruction to invent a test harness. Complete manual acceptance before reporting this product correction as done.

## Notes for Task Executor

1. Read the validated brief, execution plan, current product file, and this specification. Use the captured decisions from both iterations. Do not reopen Task 1 readiness or reread the whole raw task plan.
2. Record the initial state with `git status --short` and `git diff -- docs/product-decisions.md`. Preserve existing work. During this specification run, the product diff was empty. Recheck it at implementation time.
3. Change only `docs/product-decisions.md`. Add no executable tests or configuration. Use local qualifications and the smallest sufficient scope description. No fixtures, mocks, services, credentials, browser, or external research are needed.
4. Complete G1 through G7 against the edited source and diff. Record the outcome of each group in the executor's permitted report. Identify any remaining conflict and its decision authority. Passing G8 alone is insufficient.
5. Run G8. Then inspect `git diff -- docs/product-decisions.md`, `git diff --name-only`, and `git status --short` against the initial state. Existing progress files and planning artifacts are not implementation changes to make or remove. Report unrelated changes without changing them.
6. Do not run the auto-fixing hooks for this check. Their staged-file and service jobs exceed the required one-file verification. Go, Vitest, browser, and service lint suites add no evidence for a prose-only correction. No commit is part of this execution plan.

This Phase 5 specialist writes only this test specification. Product acceptance checks above are future executor instructions. They have not run against an implementation in this stage.

## Blockers / Ambiguities

True blockers: None. The brief and execution plan exist and match ACT-6 Task 2. The formatter is installed. The brief confirms authorization and readiness. Missing runtime evidence does not block this bounded document correction.

Reliable-automation limits:

- Product meaning, exception precedence, completeness of qualifications, and preservation of future goals require manual review. No observed repository test checks these requirements. Token matching or prose snapshots would check wording without proving intent. Treat G1 through G7 as manual acceptance, not automated tests.
- Formatting, whitespace, and planning artifact validation do not establish product agreement. They cannot prove runtime capture, fail-open behavior, record locality, release delivery, OS support, or remote publication state. Those guarantees require their owning tasks and evidence.
- If manual review exposes a contradiction that the captured decisions do not resolve, record the exact passage and ask for a Phase 6 decision. Do not fill that gap with a new policy.

Phase 6 review questions remain open:

1. Does a compact ACT-6 scope description plus local qualifications remove every conflicting unconditional rule in Purpose, Validation and ownership, Open source boundary, MVP scope, Build order, and Interview plan? Is there a smaller sufficient edit?
2. Which existing identity claims need qualification? The product file has broad identity scope but no explicit reuse mechanism. Would any proposed correction invent identity behavior?
3. Does the closed integrations wording or its rationale still conflict with the thin local parts planned for publication? Does any remaining component boundary need a product decision under OSS-1?
4. Does any proposed wording claim unsupported delivery, complete capture, OS guarantees, enterprise scope, or automatic Grok enforcement? Does it expand Task 2 with new runtime contracts, estimates, or broad cleanup?

These are review questions from the validated inputs. They are not new decisions or unresolved upstream readiness conditions.
