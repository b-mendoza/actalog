# ACT-6 - Prioritized Task Plan

> Source: docs/ACT-6.md. Re-plan date: 2026-11-08. Decision inputs: iteration 1 in the preserved Decisions Log of docs/ACT-6-tasks.md; /tmp/act6-phase3-iter2-decisions.md and iteration 2 in that log. Iteration 2 takes precedence.

## Ticket Summary

TICKET_KEY: ACT-6

Current-subtask mode: no

ACT-6 builds event capture, correlated local records, and feedback delivery through one shared integration layer. Survey all 13 named surfaces first, starting with Grok Bot, then correct the conflicting product decisions before implementation. The first release includes the relay, verified installation and removal, CLI audit, local-only startup, Claude Code, and cooperative Grok Bot integration through local MCP. It includes signed releases, published checksums, and install hash pinning, but no Actalog off-machine runtime traffic. Linear is the real platform; this plan uses the user-approved Jira playbook vocabulary and keeps all subtask mapping file-only.

## Execution Order Summary

| Order | Task    | Branch                                                           | Title                                                       | Risk | Complexity | Value | Dep | Total | Rationale                                                                                             |
| ----- | ------- | ---------------------------------------------------------------- | ----------------------------------------------------------- | ---- | ---------- | ----- | --- | ----- | ----------------------------------------------------------------------------------------------------- |
| 1     | A -> 1  | `feature/act-6-task-1-survey-all-integration-surfaces-starting`  | Survey all integration surfaces, starting with Grok Bot     | 5    | 4          | 5     | 5   | 19    | Survey Grok Bot first and all 13 rows before production work; surface feasibility blockers early.     |
| 2     | B -> 2  | `feature/act-6-task-2-correct-act-6-conflicts-in-product-decis`  | Correct ACT-6 conflicts in product decisions                | 3    | 2          | 5     | 5   | 15    | Correct conflicting canonical product guidance before service implementation.                         |
| 3     | C -> 3  | `feature/act-6-task-3-separate-local-startup-from-telemetry`     | Separate local startup from telemetry                       | 5    | 4          | 5     | 5   | 19    | Remove local startup and exporter coupling before building local runtime consumers.                   |
| 4     | D -> 4  | `feature/act-6-task-4-build-the-local-capture-relay-and-confor`  | Build the local capture relay and conformance contract      | 5    | 5          | 5     | 5   | 20    | Establish capture, deterministic records, and conformance without waiting for native adapters.        |
| 5     | E -> 5  | `feature/act-6-task-5-add-release-signing-and-install-integrit`  | Add release signing and install integrity checks            | 5    | 4          | 4     | 4   | 17    | Start offline signing and integrity work after Task 2, alongside runtime work; no adapter dependency. |
| 6     | F -> 6  | `feature/act-6-task-6-add-cli-audit-and-capture-lifecycle-comm`  | Add CLI audit and capture lifecycle commands                | 4    | 4          | 5     | 4   | 17    | Build CLI audit and lifecycle commands on the relay without waiting for installer or native checks.   |
| 7     | G -> 7  | `feature/act-6-task-7-add-safe-one-time-installation-and-remov`  | Add safe one-time installation and removal                  | 5    | 4          | 5     | 4   | 18    | Assemble verified callable setup/removal from integrity and audited lifecycle outputs.                |
| 8     | H -> 8  | `feature/act-6-task-8-add-bounded-local-feedback-delivery-and`   | Add bounded local feedback delivery and MCP pull            | 5    | 4          | 5     | 4   | 18    | Add feedback and MCP through the installed shared path; prove completion with fake clients.           |
| 9     | I -> 9  | `feature/act-6-task-9-integrate-grok-bot-through-the-shared-in`  | Integrate Grok Bot through the shared interface             | 5    | 5          | 5     | 3   | 18    | Prove the higher-risk cooperative Grok Bot path without claiming complete independent coverage.       |
| 10    | J -> 10 | `feature/act-6-task-10-integrate-claude-code-native-hooks`       | Integrate Claude Code native hooks                          | 4    | 4          | 5     | 3   | 16    | Prove complete native Claude Code behavior; adapter-local work can run beside Task 9.                 |
| 11    | K -> 11 | `feature/act-6-task-11-align-design-and-architecture-with-the-d` | Align design and architecture with the delivered model      | 3    | 3          | 5     | 5   | 16    | Verify the assembled release, signed artifacts, and actual runtime paths; establish contract v1.      |
| 12    | L -> 12 | `feature/act-6-task-12-integrate-the-opencode-plugin`            | Integrate the OpenCode plugin                               | 4    | 4          | 3     | 2   | 13    | Resolve OpenCode plugin lifecycle risk after the first release; group later native adapters.          |
| 13    | M -> 13 | `feature/act-6-task-13-integrate-codex-native-hooks-and-trust-s` | Integrate Codex native hooks and trust setup                | 4    | 4          | 3     | 2   | 13    | Verify Codex native trust and hook behavior after the first release.                                  |
| 14    | N -> 14 | `feature/act-6-task-14-integrate-cursor-native-hooks`            | Integrate Cursor native hooks                               | 4    | 3          | 3     | 2   | 12    | Resolve Cursor event overlap after the first release; keep native adapter work together.              |
| 15    | O -> 15 | `feature/act-6-task-15-add-the-optional-mcp-proxy-adapter`       | Add the optional MCP proxy adapter                          | 4    | 4          | 2     | 2   | 12    | Decide the later optional proxy need; it does not block unrelated adapters or the breakdown.          |
| 16    | P -> 16 | `feature/act-6-task-16-add-python-and-typescript-tool-wrappers`  | Add Python and TypeScript tool wrappers                     | 3    | 4          | 4     | 3   | 14    | Resolve CQ4 and provide both typed wrapper clients; reuse by frameworks remains optional.             |
| 17    | Q -> 17 | `feature/act-6-task-17-add-langgraph-and-langchain-middleware`   | Add LangGraph and LangChain middleware                      | 4    | 4          | 3     | 2   | 13    | Prove both framework entry paths; prefer Task 16 only if its reviewed contract fits.                  |
| 18    | R -> 18 | `feature/act-6-task-18-add-deepagents-middleware`                | Add DeepAgents middleware                                   | 3    | 3          | 2     | 1   | 9     | Prove generated and delegated paths; prefer Task 17 only if middleware contracts fit.                 |
| 19    | S -> 19 | `feature/act-6-task-19-deliver-remaining-surveyed-surfaces-afte` | Deliver remaining surveyed surfaces after the first release | 3    | 4          | 2     | 1   | 10    | Plan separate feasible remaining integrations; do not start a combined implementation.                |

Scores run from 1 to 5. Total is out of 20. Hard dependencies take precedence over scores. Numbers define a valid topological review order, not a requirement to serialize independent work. Only direct hard edges appear below; their transitive closure preserves the full Stage 1 prerequisites. Current-Subtask Mode is off. Each task uses its own branch.

### Recommended execution phases

1. Complete Task 1, with Grok Bot first and all 13 rows covered. Then complete Task 2's narrow product correction. Survey completion does not freeze the contract.
2. After Task 2, start Task 3 and Task 5 independently. The runtime path proceeds through Tasks 3, 4, and 6. Task 5's offline signing work can continue beside that path. Only optional CLI wiring uses Task 3; sequence shared CLI changes without blocking independent tooling.
3. Complete Task 7 after Tasks 5 and 6, then Task 8. Tasks 3 through 8 finish on their own tests, conformance, and fake clients. They do not wait for a real adapter.
4. Run Tasks 9 and 10 in parallel after Task 8. Sequence shared schema, registration, and fixture changes. Task 9 proves the explicit cooperative Grok contract; Task 10 proves complete agreed Claude Code coverage.
5. Complete Task 11 after both adapters. This is the first-release gate for Tasks 1 through 11. Verify the actual signed artifacts, all shipped local entry points, and the TC11 trace rows. Establish v1 only at release. Later adapters do not delay it.
6. Tasks 12 through 19 may start independently after Task 11, subject to their explicit question and feasibility gates. Prefer related native adapters together. Resolve CQ4 before Tasks 16, 17, and 18 create packages. Reuse from Task 16 to 17 or 17 to 18 stays soft until a matching contract is established. Task 15 is conditional. Task 19's breakdown does not wait for it; a later proxy-dependent implementation does.

## Problem Framing

### End User

Individuals who use CLI harnesses, ADEs, and AI assistants. Claude Code and Grok Bot are the first-release targets because the developer can test them personally. Grok Bot users need records of real-world actions, not only coding actions.

### Underlying Need

Users need a session record and agent-visible feedback in their normal workflow. Inference: correlated records help users inspect multi-step work and gaps without a new launch command. This release proves capture and feedback delivery, not improved agent judgment.

### Proposed Solution

Use thin adapters and a shared local relay. Provide next-hook feedback, bounded synchronous feedback on configured events, and local MCP pull. Use a local test producer, not an evaluator. Provide a separate capability to block one pending event; ACT-8 owns any decision to block or escalate. On Grok Bot, install a cooperative skill and an MCP command on the Bot's cloud computer. The skill asks the Bot to report before and after high-impact actions and consume feedback in the same turn.

### Solution-Problem Fit

One-time setup preserves normal launches. Claude Code must cover its agreed event set. PF2 explicitly exempts Grok Bot from the no-partial-integration rule. Its reports are self-reports: if the Bot skips an MCP call, Actalog sees nothing. Acceptance and documentation must state that limit. Do not claim every prompt, reply, or tool action is independently observed on Grok Bot. If the chosen command integration cannot work, request a scope decision rather than add a hosted service.

### Alternative Approaches Not Explored

The ticket rejects a required launch wrapper and a resource credential proxy as the primary path. CQ1 selects a private Unix relay over direct HTTPS calls. TC9 selects lazy start, a lock file, a private redacted spool, and idle stop instead of OS services. A future Grok Bot marketplace integration follows ACT-8. An optional MCP proxy remains later and conditional; it is not the first-release MCP feedback server.

### Evidence Basis

Use the snapshot description, acceptance criteria, comments, and subtasks ACT-53 through ACT-61 with both decision iterations. The iteration-1 temporary file is absent; its entries in the final Decisions Log are the authoritative preserved copy. PF1 permits work despite the unmet interview gate. It requires a safe destructive-action example with delivered test feedback and a correlated multi-step session with user exchanges.

The supplied PF2 evidence identifies Grok Bot as https://x.ai/bot, with documentation at https://docs.x.ai/grok-bot. It describes individual-plan limitations and a shared cloud computer for an account's Bots. This planning pass does not claim a new API verification. Task 1 must record current sources and probes. The supplied CQ1 measurements on macOS arm64 over 200 runs are relay p50 5.7 ms, p95 10.1 ms, direct HTTPS p50 203.6 ms, startup floor 5.8 ms, socket exchange 0.12 ms, and relay-down detection 0.04 ms. These justify investigation; they are not a new latency SLA.

## Assumptions and Constraints

1. ACT-6 is an epic. Current-Subtask Mode is off. Only the snapshot's `## Subtasks` supplies existing-subtask coverage. Ignore the stale GitHub mirror. No platform read or write is needed for this plan.
2. Approved decisions override conflicting snapshot requirements. ACT-6 has no classifier, evaluator, validation product, identity layer, hold/resume, rewrite, or approval UI. ACT-8 owns judging and semantic task assignment. Correlation and fixed deterministic lifecycle rules belong here.
3. Local runtime support is macOS and Linux. Windows and hosted multi-tenant Actalog remain excluded. A local Actalog process on Grok Bot's cloud computer is allowed; an Actalog-hosted service is not. Survey the actual OS there before claiming compatibility.
4. The first release requires Tasks 1 through 11. Tasks 12 through 19 remain after that release. All 13 survey rows precede production adapter work. The contract stays provisional until release, even after survey completion. Every pre-release contract change updates its version field and conformance tests in the same change. Task 11 establishes v1 at the first release.
5. First-release Actalog runtime paths send no off-machine traffic, including telemetry. The Bot's own service traffic is not an Actalog export. There is no remote judge, remote MCP endpoint, or OTLP exporter. Installation consumes locally supplied verified artifacts. Publishing release artifacts is separate from customer runtime traffic.
6. Run one relay per user as that user. Use a 0600 Unix socket in a 0700 directory. Check peer UID at both ends with LOCAL_PEERCRED or SO_PEERCRED. Expose only submit event and get feedback. Open no TCP or UDP listener. Do not reuse the health server `newServer` as the relay.
7. The first hook or MCP process that finds no relay starts it in the background without waiting. A lock file prevents duplicate starts. Redact before appending events to a short private startup spool. Delete the spool after the relay ingests it. The relay stops after an idle period. Add no OS service files or linger. `actalog off` writes its record, stops the relay, then sets persistent off state. Hooks do nothing after that, including after reboot, until `actalog on`. Serialize state transitions so a concurrent hook cannot restart capture during off.
8. Require a session-key argument on every Actalog MCP tool except `actalog_session_start`. That bootstrap returns the key. Missing, unknown, stale, or other-session keys fail with guidance that names the problem, points to bootstrap, and asks the caller to retry. This is correlation, not authentication. No current-directory or most-recent-session guesses are allowed.
9. Claude Code uses one native session ID across its main agent and subagents, with distinct agent IDs inside that session. Inject its session key on every hook event, including `SessionStart` with source `compact`. Grok Bot uses one permanent key per Bot, not per shared computer or account. If its native ID is unavailable, bootstrap with the Bot name and persist that binding. This name claim cannot be proved and is part of the cooperative limit.
10. `actalog_task_start` issues a random, unguessable task ID. The agent never chooses it. It takes trigger type, any visible native chat/run ID, and the verbatim instruction only with prompt-content opt-in. Every action call requires an open task ID. Reject missing, unknown, or closed IDs with fix guidance. ACT-6 applies fixed deterministic rules; ACT-8 owns semantic matching, reused/merged tasks, and later re-segmentation. Clear/resume/fork create linked records when a parent ID exists. Keep late events marked late. Deliver feedback only to live, confirmed bindings. Mark CLI records unbound without real linkage evidence. A retire CLI command revokes keys and records retirement. Keep records under user-controlled retention; retirement does not delete them. Delete only by explicit user choice.
11. Use an owned, versioned record schema with an OTel GenAI name mapping where names match. Metadata is the default. Prompt, command, and file content each need a separate opt-in. Redact before any queue, spool, record, or send. Errors fail open with visible gaps, including record-write failure. Do not claim durable evidence when storage itself fails.
12. Keep hook, relay, MCP, and redaction modules limited to normalization, transport, storage, and the required deterministic correlation rules. Add no judging logic or embedded secrets. Build first; open-source later. Check installed libraries before implementation. Add a library only after maintenance, tests, documentation, license, and runtime review, and only when integration is smaller than the code replaced. Keep backend environment parsing and validation in `config.Load()`. Proposed paths below are not claims that those files exist.

## Cross-Cutting Open Questions

1. **CQ4, deferred: Where will Python and TypeScript packages live, and which framework languages and runtimes will they support?** Resolve before Tasks 16, Task 17, and Task 18. The private frontend is not an SDK distribution location. Do not create package scaffolding before this decision.

## Tasks

The numbered task sections below are the executable task list for this plan.

## Task 1: Survey all integration surfaces, starting with Grok Bot

**Priority:** Risk=5 Complexity=4 Value-unlock=5 Dependency=5 | Total=19/20

**Branch name:** `feature/act-6-task-1-survey-all-integration-surfaces-starting`

**Was:** Stage 1 Task A. **Rationale:** Survey Grok Bot first and all 13 rows before production work; surface feasibility blockers early.

**Objective:** Establish supported integration paths and their limits before production implementation.

**Relevant requirements and context:** First execution task. Survey all 13 named surfaces. PF2 already selects cooperative Grok Bot coverage; the survey verifies that path rather than reopening its approved exception. The contract remains provisional until Task 11.

- Traces to: SURF-1, PF1, PF2, CQ3, CQ5/TC7, TC1, TC9, INST-1, FB-1, BLOCK-1; snapshot harness matrix and API leads.

**Questions to answer before starting:** Identify the exact product/vendor for each remaining ambiguous name. Record inaccessible or unknown APIs as gaps. Do not infer support from the snapshot matrix.

**Implementation notes:** Use current official sources and supported-version probes during execution. For each row, record capture events, feedback channels, block-one-event support, escalation signaling, install/removal, normal launch, correlation, attribution limits, privacy, and coverage. Distinguish unsupported from unverified. Check tool, shell, file, MCP, prompt/reply, and reasoning-session observations where applicable; do not promise private chain-of-thought capture. Probe independent evidence separately from model self-report. Test an Actalog-started routine webhook with the task ID issued before the Bot runs. Record whether this establishes a trigger independently without claiming it proves all subsequent actions. Enterprise Action Recording and OTel export remain later. Probe local command launch, private socket/spool/lock support, idle stop, and per-OS setup without OS services. Keep probes isolated and remove their test configuration.

**Definition of done:**

- [ ] Investigate Grok Bot first, then the other 12 rows in Notes. Record source URLs, versions, exact input/output fields, probe results, and gaps.
- [ ] Give separate conclusions for capture, next-hook/synchronous/MCP feedback, one-event block, setup/removal, unchanged launch, and complete coverage. Mark inapplicable paths with reasons.
- [ ] Verify the cooperative skill plus local MCP command on the Bot computer. Test both reported and deliberately skipped actions. State that skipped calls are invisible. Do not claim individual plans have a pre/post-action hook or automatic next-turn injection without evidence.
- [ ] Test independent trigger evidence from an Actalog-started routine webhook and record its boundary. Keep self-report, independent observations, and unavailable Enterprise evidence separate.
- [ ] Supply native ID, subagent ID, compact, clear/resume/fork, late-event, and CLI-binding evidence for TC7. Check cross-Bot separation on the shared computer. Unknown linkage remains unbound.
- [ ] Establish a feasible complete Claude Code path and the approved cooperative Grok Bot path, or report an explicit release blocker. Do not replace either target or add hosted Actalog traffic silently.
- [ ] Record any later ACT-61 need. Supply provisional contract inputs, not a freeze approval. Add no production adapter or permanent user configuration.

**Likely files / artifacts affected:** Proposed compatibility matrix and isolated probes at an implementation-approved documentation/test location. No survey completion is claimed by this plan.

**Dependencies / prerequisites:**

- **Hard:** None. This is the first independent task.
- **Soft:** None.
- **Parallel with:** None in this execution group.

**Dependency rationale:** This is the first task by SURF-1. It needs no other planned task. Survey probes gather evidence; they do not implement a production adapter or satisfy downstream completion checks.

## Task 2: Correct ACT-6 conflicts in product decisions

**Priority:** Risk=3 Complexity=2 Value-unlock=5 Dependency=5 | Total=15/20

**Branch name:** `feature/act-6-task-2-correct-act-6-conflicts-in-product-decis`

**Was:** Stage 1 Task B. **Rationale:** Correct conflicting canonical product guidance before service implementation.

**Objective:** Remove contradictory guidance before the relay and adapter work starts.

**Relevant requirements and context:** First release. Depends on Task 1. This is the small early docs task required by TC8. Task 11 still aligns design and architecture with delivered behavior.

- Traces to: TC8/CQ8, PF1, SCOPE-1, SURF-1, BLOCK-1, OSS-1, PF2; `CLAUDE.md` product-decision precedence.

**Questions to answer before starting:** None. The edit is authorized only for ACT-6 conflicts.

**Implementation notes:** Edit the canonical `docs/product-decisions.md`, not a duplicate policy file. Correct the interview-gate status for this experiment, CLI-shim/MCP-led scope, mandatory approval on validation failure, current identity-layer claims, and first-commit source-publication claims. State the first-release local capture/feedback boundary, unchanged launch, fail-open behavior, ACT-8 judge ownership, and the explicit Grok cooperative exception. Qualify broader MVP/build-order text only where it would contradict ACT-6. Keep recovery decisions, later identity/permissions goals, commercial goals, interview methods, and unrelated text intact.

**Definition of done:**

- [ ] The file permits the approved ACT-6 experiment despite the unmet interview gate. It does not claim that interviews occurred.
- [ ] ACT-6 guidance uses native setup plus the shared local path, not a required wrapper or MCP proxy. First-release scope distinguishes Claude Code from cooperative Grok Bot.
- [ ] Failure guidance says fail open with gaps. Blocking and human escalation are least-desirable ACT-8 choices, not automatic failure behavior.
- [ ] The file distinguishes correlation now from identity reuse and future identity goals. It says build first and open-source later without publishing anything.
- [ ] Review the diff against both decision iterations. Every changed passage resolves an ACT-6 conflict; unrelated and unrejected future goals remain intact.

**Likely files / artifacts affected:** Existing `docs/product-decisions.md` only. No service source, package, or infrastructure changes.

**Dependencies / prerequisites:**

- **Hard:** Task 1.
- **Soft:** None.
- **Parallel with:** None in this execution group.

**Dependency rationale:** Task 1 provides survey evidence for the narrow product correction. TC8 requires this correction before relay and adapter work. It does not authorize unrelated product edits.

## Task 3: Separate local startup from telemetry

**Priority:** Risk=5 Complexity=4 Value-unlock=5 Dependency=5 | Total=19/20

**Branch name:** `feature/act-6-task-3-separate-local-startup-from-telemetry`

**Was:** Stage 1 Task C. **Rationale:** Remove local startup and exporter coupling before building local runtime consumers.

**Objective:** Let local commands run without telemetry credentials or exporter construction.

**Relevant requirements and context:** First release. Depends on Task 1 and Task 2. This isolates the configuration and dispatch work formerly inside the installation task. Task 4 and later consumers use this local startup path.

- Traces to: SEC-1, CQ1, TC10, TC11; baseline configuration findings; Comment 5 data minimization.

**Questions to answer before starting:** None at product level. Confirm the baseline's `config.Load()` and `telemetry.New()` observations before changing code.

**Implementation notes:** Keep validation at `config.Load()`. Separate validated local-mode inputs from credentials required by the deployed health/telemetry mode. Add no later environment fallback or raw read. Exercise real CLI dispatch with fake hook/MCP clients and an exporter/network sentinel. Keep local startup, errors, and shutdown out of both PostHog and OTLP construction. Preserve separately deployed health behavior. Task 4, Task 7, Task 8, Task 9, and Task 10 must use this path; Task 11 owns the complete shipped-entry-point audit.

**Definition of done:**

- [ ] Local-mode dispatch works with `POSTHOG_PROJECT_TOKEN` absent and when set. Neither case constructs or invokes an outbound exporter.
- [ ] No-argument and legacy dispatch paths have an explicit mode boundary. Local callers cannot accidentally enter the network health mode.
- [ ] Configuration tests cover missing/invalid mode-specific values at `config.Load()`. Callers use validated values, not raw environment reads or later defaults.
- [ ] Fake hook/MCP client, startup, error, and shutdown tests prove no off-machine call in this task's paths. No real harness is required to finish Task 3.
- [ ] Backend lint/tests pass, including existing command results and scoped deployed-health regressions. Task 11 retains the full first-release runtime audit.

**Likely files / artifacts affected:** Existing `cli/main.go`, `cli/main_test.go`, `cli/internal/config/config.go`, config tests, and telemetry wiring/tests where needed. No frontend or deployed infrastructure rewrite.

**Dependencies / prerequisites:**

- **Hard:** Task 2.
- **Soft:** None.
- **Parallel with:** Task 5.

**Dependency rationale:** Task 2 removes conflicting guidance before service edits. Task 1 is a transitive prerequisite. Offline release integrity in Task 5 needs no telemetry change.

## Task 4: Build the local capture relay and conformance contract

**Priority:** Risk=5 Complexity=5 Value-unlock=5 Dependency=5 | Total=20/20

**Branch name:** `feature/act-6-task-4-build-the-local-capture-relay-and-confor`

**Was:** Stage 1 Task D. **Rationale:** Establish capture, deterministic records, and conformance without waiting for native adapters.

**Objective:** Provide the shared capture, correlation, and local-record path with standalone conformance tests.

**Relevant requirements and context:** First release. Depends on Task 1, Task 2, and Task 3. Replaces the stale classify/evaluate host from ACT-53. Task 4 can finish with conformance fixtures and fake clients; it does not wait for Task 8, Task 9, or Task 10.

- Traces to: subtask ACT-53; Core acceptance; SCOPE-1, ARCH-1, CQ1, CQ2, CQ6, TC1, TC7, TC9, TC11, OSS-1, AUDIT-1.

**Questions to answer before starting:** Review concrete resource and idle/spool limits against Task 1's evidence. Do not invent approved numeric limits. TQ-1-1 is irrelevant because there is no classifier.

**Implementation notes:** Define typed submit-event/get-feedback wire contracts and a provisional version field. Submit capture without waiting for feedback or judging. Bound local sends and all resources. Own lazy start, lock-file singleton, secure socket/spool paths, redaction, ingest, idle stop, and off-state checks. Task 6 owns user-facing lifecycle commands; Task 4 exposes the deterministic local operations they need. Provide record and correlation operations for bootstrap, random task IDs, explicit bindings, retirement, late events, and retention. Task 8 maps these operations to MCP tools. Do not add relay RPCs for task/session control; carry deterministic record events through submit-event. Supply a fake feedback response for base wire tests; Task 8 owns full feedback semantics. Redact before any storage. Keep record storage distinct from recovery-result files.

**Definition of done:**

- [ ] Document the provisional two-call protocol and record schema: session key/ID, agent ID, task ID, event/call/parent links, surface, event type, tool, time, data class, redaction record, and feedback ID or explicit absence. Every contract change updates version and conformance together. Do not call it v1 yet.
- [ ] Map matching OTel GenAI names with source/version notes and unmatched fields. Do not claim external schema stability or add OTLP export.
- [ ] Fake clients prove socket 0600, directory 0700, UID checks at both ends on macOS/Linux, unsafe-path rejection, and no network listener.
- [ ] Concurrent fake hook/MCP starts create one relay without waiting. Valid startup events enter only the redacted private spool, ingest once, and leave no spool after successful ingest. Test lock recovery, relay failure during ingest, idle stop, and persistent-off restart prevention. Report bounded-spool failures honestly.
- [ ] Sensitive fixtures prove metadata defaults and separate prompt/command/file opt-ins before queues, spool, records, or sends.
- [ ] Conformance covers temporary destructive shell and file targets, MCP-shaped tools, multi-step exchanges, concurrent sessions, distinct Bots, distinct subagents, deterministic task lifecycle, and fake feedback responses. No real surface or Task 8 implementation is needed.
- [ ] Explicit session/task binding tests cover random task issuance, rejection of invalid/closed IDs, parent-linked clear/resume/fork, late-event marking, live-binding-only feedback, unbound CLI fallback, key revocation, and record retention after retirement. Apply no semantic task inference.
- [ ] Relay outage, timeout, invalid wire data, queue/spool exhaustion, and write failure allow client execution to continue and report a gap without export. Backend lint and race-enabled tests pass. No evaluator, identity product, hold/resume, or rewrite exists.

**Likely files / artifacts affected:** Existing CLI/config entry points where needed; proposed relay, protocol, record, correlation, redaction, spool, lock, and conformance modules under `cli/`. Task 11 updates architecture references.

**Dependencies / prerequisites:**

- **Hard:** Task 3.
- **Soft:** None.
- **Parallel with:** Task 5.

**Dependency rationale:** Task 3 supplies the validated local dispatch path; Tasks 1 and 2 are transitive prerequisites. Fake clients and a fake feedback response make this task independent of feedback and native adapters.

## Task 5: Add release signing and install integrity checks

**Priority:** Risk=5 Complexity=4 Value-unlock=4 Dependency=4 | Total=17/20

**Branch name:** `feature/act-6-task-5-add-release-signing-and-install-integrit`

**Was:** Stage 1 Task E. **Rationale:** Start offline signing and integrity work after Task 2, alongside runtime work; no adapter dependency.

**Objective:** Supply signed-artifact production and verification without coupling them to native adapters.

**Relevant requirements and context:** First release. Depends on Task 1 and Task 2; use Task 3 for any CLI wiring. Split from old installation work under TC10. Task 7 consumes this verifier. Task 11 signs/verifies the actual complete release artifact set.

- Traces to: Comment 5 and subtask security comments; SEC-1, TC10, TC11; signed releases, published checksums, install hash pinning.

**Questions to answer before starting:** Select a maintained signing tool after checking installed dependencies, license, supported platforms, and offline verification. Review the trust-root handling; do not create custom cryptography.

**Implementation notes:** Produce detached verifiable signatures and checksum artifacts. Verify locally supplied artifacts before installation. Provide installed hash pinning and drift checks for Tasks 7 and 6 to call. Keep trust material and signing secrets out of source and logs. Doctor diagnoses drift; it is not a trust anchor. Provenance/SBOM, platform-managed installs, auto-updates, and rollback protection remain separately proposed work under SEC-1.

**Definition of done:**

- [ ] The release mechanism signs fixture binaries and produces publishable checksums. Offline verifier tests accept authentic fixtures and reject changed bytes, invalid signatures/checksums, and untrusted signers.
- [ ] Integrity tests establish and compare installed hash pins. Failure returns a clear local diagnostic without executing unverified code or configuring native failure blocking.
- [ ] Task 7 can call the verifier and pin operations without terminal-only assumptions. No harness or final adapter build is needed to complete Task 5.
- [ ] Record signing/verification instructions and trust limitations in the appropriate release artifact reference. Tests for the selected tooling and affected backend lint/tests pass.
- [ ] Task 11 has an explicit check to sign and verify the real release binaries and publish their checksums. Task 5 does not mark those future binaries as already signed.

**Likely files / artifacts affected:** Proposed release-signing/checksum artifacts and integrity module/tests; exact release paths require implementation discovery. Existing CLI code only for scoped integration.

**Dependencies / prerequisites:**

- **Hard:** Task 2.
- **Soft:** Task 3.
- **Parallel with:** Task 3, Task 4, Task 6.

**Dependency rationale:** Task 2 is the last required upstream policy output. Offline fixture signing, verification, and pinning do not need the relay, installer, or adapters. Use Task 3 only if optional CLI wiring consumes its local dispatch. Sequence overlapping CLI edits; do not block standalone tooling on that optional wiring.

## Task 6: Add CLI audit and capture lifecycle commands

**Priority:** Risk=4 Complexity=4 Value-unlock=5 Dependency=4 | Total=17/20

**Branch name:** `feature/act-6-task-6-add-cli-audit-and-capture-lifecycle-comm`

**Was:** Stage 1 Task F. **Rationale:** Build CLI audit and lifecycle commands on the relay without waiting for installer or native checks.

**Objective:** Record CLI actions and implement on, off, and retirement with deterministic local state.

**Relevant requirements and context:** First release. Depends on Task 3 and Task 4. Split CLI audit from installation under TC10. Task 7 uses Task 6's audit path for setup/removal; Task 6 tests those records through fake lifecycle operations and need not wait for Task 7.

- Traces to: AUDIT-1, TC7, TC9, TC10, TC11, SEC-1; Comment 5 tamper visibility.

**Questions to answer before starting:** Review the retention control and explicit-delete interface before adding it. Do not choose a retention period for the user or equate retirement with deletion.

**Implementation notes:** Route every CLI client action and failure through local audit, including init, doctor, off, on, removal, and retire. Bind to a hook event only with real supplied evidence; otherwise mark unbound and attribution best effort. Keep the CLI usable when persistent-off is set. Off must attempt its audit record first, stop the relay, then persist off before returning success. Coordinate with Task 4's lock/state so no concurrent client restarts it. On clears the persistent state; the next client starts lazily. Retire revokes the selected session/Bot and task bindings without deleting records. Surface failed writes rather than fabricate an audit result.

**Definition of done:**

- [ ] Fake lifecycle and CLI tests cover every command class, successful/failed actions, best-effort actor attribution, known event linkage, and unbound linkage. Existing CLI results remain valid.
- [ ] Tests prove off record-before-stop-before-persistent-off order, concurrent off/start handling, reboot-equivalent persistence, and on re-enablement. A hook does no capture work while off.
- [ ] A user-run retire command revokes keys and open tasks for the selected Bot/agent. Other Bots on the same computer remain active. Records remain available under user-controlled retention and explicit deletion behavior.
- [ ] Storage failures produce clear diagnostics and honest gaps. No off command claims an unwritten record exists. Backend lint and tests pass without a real harness.
- [ ] Task 9 and Task 10 own real agent-run CLI correlation checks. Task 11 owns the all-command audit review in the complete release. No native check blocks Task 6 completion.

**Likely files / artifacts affected:** Existing CLI dispatch/tests; proposed audit, lifecycle, retention, and retirement command code using Task 4's local record operations.

**Dependencies / prerequisites:**

- **Hard:** Task 4.
- **Soft:** None.
- **Parallel with:** Task 5.

**Dependency rationale:** Task 4 supplies deterministic records and relay lifecycle operations. Task 3 is transitive. Fake lifecycle operations prove audit and off/on behavior without Task 7 or a real integration. Task 5 can proceed independently; sequence shared CLI edits when needed.

## Task 7: Add safe one-time installation and removal

**Priority:** Risk=5 Complexity=4 Value-unlock=5 Dependency=4 | Total=18/20

**Branch name:** `feature/act-6-task-7-add-safe-one-time-installation-and-remov`

**Was:** Stage 1 Task G. **Rationale:** Assemble verified callable setup/removal from integrity and audited lifecycle outputs.

**Objective:** Install and remove verified local integrations without changing launch commands.

**Relevant requirements and context:** First release. Depends on Tasks 1 through 6. This task owns per-OS setup/removal and configuration ownership, not release tooling, telemetry separation, or the audit engine. Task 9 and Task 10 own actual surface registrations and native proofs.

- Traces to: Zero friction acceptance; installation portions of ACT-54 through ACT-57; Comments 1, 4, 5; INST-1, TQ-2-1, TC9, TC10, TC11, SEC-1.

**Questions to answer before starting:** **TQ-2-1, deferred and open:** What exact removal command and default configuration scope should users get? How should init distinguish user/project ownership and report conflicting managed entries? Resolve before Task 7. If ownership is unclear, report it and leave the file unchanged.

**Implementation notes:** Implement install, setup, and removal as callable operations used by `actalog init` and a future desktop app. Do not build that app or a speculative desktop framework. Per-OS implementations may differ. Avoid added friction, including macOS Background Items Added. Install no launchd/systemd service file and enable no linger. Use Task 5 for signature/checksum validation, pins, and binary drift; own config-entry manifests and drift detection. Use Task 6 for CLI audit and lifecycle. Make configuration replacement atomic and preserve unrelated entries and user edits. Use representative fake hook and MCP registrations now; add actual adapters in Tasks 9 and 10. Do not enable native failure blocking.

**Definition of done:**

- [ ] Fake hook/MCP client setup/removal tests pass on supported OS paths. Repeated setup/removal is safe; invalid input, ownership conflicts, and interrupted writes preserve a valid prior config. Removing one integration preserves others.
- [ ] Verification runs before installation. Bad signatures/checksums reject install; installed bytes get a hash pin. Locally supplied artifacts require no customer network call.
- [ ] Callable operations have no terminal-only assumption. Per-OS tests show no OS service files, linger, or macOS Background Items registration. Real OS/user-experience checks remain in Tasks 9, 10, and 11.
- [ ] Fake registrations prove binary/config drift diagnostics and audit-gap reporting where possible. Doctor identifies the problem without claiming same-UID tamper prevention.
- [ ] Init/removal invoke Task 6 audit operations and preserve retained records and unrelated user data. Relay startup stays lazy; setup does not install a persistent service.
- [ ] Backend lint/tests pass. Completion requires only conformance, fake clients, and installer fixtures; actual Claude Code/Grok Bot registration and launch checks belong to Tasks 10 and 9 and Task 11.

**Likely files / artifacts affected:** Existing CLI entry points; proposed installer/remover, config ownership manifest, atomic update, and doctor tests. No OS service definitions or desktop app.

**Dependencies / prerequisites:**

- **Hard:** Task 5, Task 6.
- **Soft:** None.
- **Parallel with:** None in this execution group.
- **Gate:** Resolve TQ-2-1 before installer implementation. Preserve unclear ownership rather than overwrite it.

**Dependency rationale:** Task 5 supplies verification and pin operations. Task 6 supplies audit and lifecycle operations, with Tasks 1 through 4 already in its prerequisite chain. These direct edges preserve all six required upstream tasks without adding native adapter gates.

## Task 8: Add bounded local feedback delivery and MCP pull

**Priority:** Risk=5 Complexity=4 Value-unlock=5 Dependency=4 | Total=18/20

**Branch name:** `feature/act-6-task-8-add-bounded-local-feedback-delivery-and`

**Was:** Stage 1 Task H. **Rationale:** Add feedback and MCP through the installed shared path; prove completion with fake clients.

**Objective:** Provide feedback and explicit MCP correlation with independent client tests.

**Relevant requirements and context:** First release. Depends on Task 4, Task 6, and Task 7. Includes the local MCP server and shared skill bundle. This is not ACT-61. Task 8 can finish without real Claude Code or Grok Bot.

- Traces to: FB-1, SEC-1, CQ2, CQ7, ARCH-1, OSS-1, BLOCK-1, TC1, TC7, TC11, TQ-4-1; ACT-53 and Comment 4.

**Questions to answer before starting:** **TQ-4-1, deferred and open:** Review numeric text/score bounds, expiry, capacity, and wait limits before feedback implementation. Use Task 1's channel evidence. These numeric limits are not approved yet.

**Implementation notes:** Use fixed scores, finding codes, and short bounded text rendered by local templates. Never execute feedback as code, approve actions, alter tool input, or change permissions. Own the per-session feedback store, delivery results, bounded waits, MCP tool schemas, and shared skills. `actalog_session_start` is the only session-key exemption. Other tools require the key, including `actalog_task_start`. Every action call additionally requires an open Actalog-issued task ID. Task 8 maps Task 4's deterministic lifecycle to tool calls over the two-call relay contract; it adds no relay RPC. A local test producer seeds feedback through test support. Task 9 supplies the Bot-specific cooperative skill and Task 10 maps real hooks.

**Definition of done:**

- [ ] A local producer's message reaches a fake next-hook client and fake MCP client, not only a store read. Configured synchronous waits honor their deadline and fail open. Late feedback keeps its session/event link.
- [ ] Tool schemas and fake calls enforce the session key on every tool except bootstrap. Missing, unknown, stale, and other-session keys fail with a specific error, bootstrap guidance, and a retry instruction. Keys are never described as authentication.
- [ ] `actalog_task_start` returns random unguessable IDs from Task 4. Tests cover chat/routine/webhook/X-tag/email trigger data, optional native run IDs, and verbatim instructions only with opt-in. Action calls reject missing/unknown/closed task IDs with guidance. No semantic task assignment occurs.
- [ ] Reject malformed, over-limit, foreign-session, stale, and duplicate feedback. Record every sent normalized event and injected feedback item in a user-readable local record. A retired or unconfirmed binding cannot receive feedback.
- [ ] A local fixture tests one-pending-event block with session/event binding, expiry, and stale/foreign/replay rejection. No classifier chooses blocks. No hold/resume or rewrite is added.
- [ ] Shared MCP/skill assets install/remove through Task 7's callable operations using fake registrations. Failure, restart, concurrency, and Bot-isolation tests do not mix feedback or retry tools. Backend lint/tests and selected MCP runtime checks pass.
- [ ] Any contract change updates version and conformance together. Tasks 9 and 10 own real agent feedback delivery; Task 11 owns release verification. No real surface is needed to complete Task 8.

**Likely files / artifacts affected:** Proposed feedback store, renderer, MCP server, shared skill bundle, test producer, and conformance tests under `cli/` or the approved runtime package; Task 7 registration interface.

**Dependencies / prerequisites:**

- **Hard:** Task 7.
- **Soft:** None.
- **Parallel with:** None in this execution group.
- **Gate:** Resolve TQ-4-1 numeric bounds before feedback implementation.

**Dependency rationale:** Task 7 supplies callable installation for shared MCP/skill assets. Its chain already supplies Task 4 records and Task 6 audit. Fake hook/MCP clients prove feedback independently; no real Bot or Claude session is a completion prerequisite.

## Task 9: Integrate Grok Bot through the shared interface

**Priority:** Risk=5 Complexity=5 Value-unlock=5 Dependency=3 | Total=18/20

**Branch name:** `feature/act-6-task-9-integrate-grok-bot-through-the-shared-in`

**Was:** Stage 1 Task I. **Rationale:** Prove the higher-risk cooperative Grok Bot path without claiming complete independent coverage.

**Objective:** Deliver the approved cooperative Grok Bot capture and feedback path.

**Relevant requirements and context:** First release. Depends on Tasks 1 through 8. PF2 explicitly permits self-reported coverage. The local MCP server runs as a command on the Bot's cloud computer. No Actalog-hosted service, remote MCP endpoint, or deferred proxy is required.

- Traces to: PF1, PF2, SURF-1, ARCH-1, FB-1, CQ3, TC7, TC9, TC11, AUDIT-1, SEC-1, INST-1.

**Questions to answer before starting:** Use Task 1's exact supported command/skill path and OS evidence. If that path is unavailable, stop for a scope decision; do not silently add a hosted endpoint.

**Implementation notes:** Add the Bot-specific skill to call MCP before and after high-impact actions, start tasks with the trigger/native run data it can see, and consume returned feedback in the same turn. Never claim a skill enforces calls. Persist one permanent key per Bot; do not use the shared computer/account as the session. Prefer a native Bot ID. If absent, use bootstrap with the Bot name and disclose its unprovable claim. Different Bots must not receive each other's feedback. Use a local producer and safe temporary action targets. Preserve normal Bot entry points such as chat, routine, webhook, X tag, and email where Task 1 verifies them. Verify independent trigger evidence for an Actalog-started routine separately from action self-report.

**Definition of done:**

- [ ] On the real Bot computer, install the MCP command and cooperative skill, run the normal workflow, and remove them cleanly without unrelated configuration loss. Setup/removal uses Task 7 and passes actual signature/checksum/pin checks.
- [ ] A real reported high-impact action produces correlated before/after records and receives producer feedback in the same turn. Test cooperative user exchanges and multiple steps with required opt-ins. State which baseline next-hook/synchronous channels do not exist; do not claim automatic next-answer injection.
- [ ] Deliberately skip an MCP report and show that Actalog receives no action event. Acceptance and user docs explicitly say the Bot reports on itself and skipped actions are invisible. No claim of complete independent prompt/reply/tool coverage or enforced native block is allowed.
- [ ] Real calls prove per-Bot key persistence/isolation, bootstrap fallback, random open task IDs, invalid-key/task error-and-retry guidance, retirement, and retained records. Use Task 1's Actalog-started routine-webhook probe evidence to check pre-issued task linkage separately from self-report. Do not ship an outbound webhook integration in this local-only release.
- [ ] Test MCP pull, bounded feedback, late/stale/foreign feedback, restart/spool/idle behavior, and off/on using this real integration. Exercise one-event block only where Task 1 proves a supported mechanism; otherwise record it as unavailable, not enforced by a skill.
- [ ] Agent-run CLI records correlate only with real evidence; otherwise they are unbound. Include init, doctor, off, removal, and failure cases where callable. Record best-effort attribution and actual gaps.
- [ ] Real startup, capture, MCP, errors, shutdown, and removal send no off-machine Actalog traffic with the telemetry token absent or set. Failures leave the Bot free to continue. Run common conformance and selected runtime/native checks. Task 11 reviews the full release evidence.

**Likely files / artifacts affected:** Proposed Grok Bot cooperative skill/adapter, actual MCP-command registration through Task 7, native integration tests, and compatibility evidence. No hosted service or marketplace integration.

**Dependencies / prerequisites:**

- **Hard:** Task 8.
- **Soft:** None.
- **Parallel with:** Task 10.
- **Gate:** Use Task 1's verified local-command path and OS evidence. Stop for a scope decision if unavailable.

**Dependency rationale:** Task 8 completes the shared path. Its transitive closure includes Tasks 1 through 7. Task 10 is not a prerequisite. Sequence shared schema, registration, and fixture edits while keeping adapter-local work parallel.

## Task 10: Integrate Claude Code native hooks

**Priority:** Risk=4 Complexity=4 Value-unlock=5 Dependency=3 | Total=16/20

**Branch name:** `feature/act-6-task-10-integrate-claude-code-native-hooks`

**Was:** Stage 1 Task J. **Rationale:** Prove complete native Claude Code behavior; adapter-local work can run beside Task 9.

**Objective:** Provide complete Claude Code capture and feedback through the shared local path.

**Relevant requirements and context:** First release. Depends on Tasks 1 through 8. Uses the same normalized interface as Grok Bot, not a Claude-Code-specific `mcp_tool` architecture. Task 10 owns real native proofs moved out of the old relay/install/feedback tasks.

- Traces to: subtask ACT-54; native-hook and zero-friction requirements; PF1, ARCH-1, FB-1, BLOCK-1, AUDIT-1, TC2, TC7, TC9, TC11, INST-1.

**Questions to answer before starting:** Use Task 1's verified events and fields for capture, next-hook feedback, and configured synchronous feedback. Do not infer fields from the old matrix.

**Implementation notes:** Register the small Go binary through Task 7. Preserve native permissions and unrelated hooks. Inject the session key on every event, including `SessionStart` source `compact`. Share the native session ID across main/subagents and retain distinct agent IDs. Use real native IDs for clear/resume/fork parent links where available. Keep the key as correlation only. Measure the context cost of repeated injection against a stated baseline; report bytes/tokens and accumulation through representative sessions, including compaction. Do not silently reduce injection frequency to improve measurements. Treat a local event-bound block as a mechanism, not a judge decision.

**Definition of done:**

- [ ] Real install, unchanged `claude` launch, and clean removal pass on supported OS/version combinations without a wrapper, unrelated configuration loss, service files, or macOS Background Items registration.
- [ ] Every agreed event path passes native/common conformance: safe destructive shell, file write/delete, MCP calls, and multi-step user exchanges. Include `rm -rf` on a disposable tree or `git push --force` to a disposable local bare repository, never valuable data or a remote repository. No uncovered required path is accepted as complete.
- [ ] The local producer's message reaches the agent at the next supported hook. Configured synchronous waits, MCP pull, and delayed feedback work with correct session/event binding. A one-event block affects only that pending event; native permissions remain in force. No auto-approval or tool-input rewrite occurs.
- [ ] Every hook re-injects the required key, including post-compaction `SessionStart`. Main/subagent IDs and concurrent sessions remain separate as specified. Real invalid session/task calls get fix guidance. Clear/resume/fork, late events, and live-binding-only feedback match Tasks 4 and 8.
- [ ] Measure and record per-event and cumulative context cost, including compact/restart cases. Report regression concerns against Task 1's baseline; no new unapproved latency or token SLA is implied.
- [ ] Agent-run CLI commands produce linked hook and CLI records only when evidence exists. Otherwise mark them unbound. Test init, doctor, off/on, removal, retirement, retained records, and best-effort attribution.
- [ ] Real missing-executable, relay outage, timeout, malformed feedback, write failure, startup-spool, idle-stop, concurrent-start, and persistent-off cases continue agent execution and expose honest gaps.
- [ ] Real first-release entry points make no off-machine Actalog call with the telemetry token absent or set. Verify installed signature/checksum/hash pins and binary/config drift warnings. Backend lint/tests and supported-version native checks pass. Task 11 reviews release-wide evidence.

**Likely files / artifacts affected:** Proposed Claude Code adapter/native tests under `cli/`, actual Task 7 registrations, Tasks 4 and 8 fixtures, and native settings in isolated test homes only.

**Dependencies / prerequisites:**

- **Hard:** Task 8.
- **Soft:** None.
- **Parallel with:** Task 9.
- **Gate:** Use Task 1's supported native events and fields. Missing required coverage blocks release.

**Dependency rationale:** Task 8 completes the shared path. Its transitive closure includes Tasks 1 through 7. Task 9 is not a prerequisite. Sequence shared schema, registration, and fixture edits without making either adapter wait for the other to finish.

## Task 11: Align design and architecture with the delivered model

**Priority:** Risk=3 Complexity=3 Value-unlock=5 Dependency=5 | Total=16/20

**Branch name:** `feature/act-6-task-11-align-design-and-architecture-with-the-d`

**Was:** Stage 1 Task K. **Rationale:** Verify the assembled release, signed artifacts, and actual runtime paths; establish contract v1.

**Objective:** Align canonical references and close the first-release evidence gate.

**Relevant requirements and context:** First release. Depends on Tasks 1 through 10. Task 11 verifies the actual complete release, including checks moved from the old core/install/feedback tasks. Later adapters update their own references; they do not delay this gate. Task 2 has already corrected only the conflicting product decisions.

- Traces to: Docs acceptance; ACT-53 documentation; ACT-54 through ACT-61 documentation portions; PF1, PF2, ARCH-1, SCOPE-1, SEC-1, TC1, TC7, TC8, TC9, TC11, INST-1.

**Questions to answer before starting:** Which claims have actual conformance/native evidence? An unproved required claim blocks release. The explicit PF2 cooperative limit is not an unproved claim of complete coverage.

**Implementation notes:** Update `docs/design.md#interception`, `docs/architecture.md`, and `cli/docs/architecture.md` against delivered paths. Distinguish native Claude coverage from self-reported Grok coverage. Document lazy lifecycle, local-only startup, explicit session/task rules, retirement/retention, bounded feedback, permissions, and same-user tampering limits. Review every row of the completion trace table below. Assemble actual signed binaries/checksums through Task 5 and test installation through Task 7. Freeze the shared contract as v1 only at the first release. Keep command/environment inventories in manifests and schemas. Do not implement deployment, judge transport, desktop software, or future adapters in this task.

**Definition of done:**

- [ ] Design and architecture match the delivered core/adapters and no longer prescribe a required alternate launch command. The CLI architecture links real implementation paths and does not label the health HTTP server as the relay.
- [ ] Documentation covers tested setup/removal, doctor, off/on, lazy lock/spool/idle behavior, privacy opt-ins, session-key/bootstrap/task rules, per-Bot limits, retirement/retention, feedback, one-event block limits, fail-open gaps, and all deferred integrations.
- [ ] Grok acceptance and docs explicitly state cooperative self-report and skipped-call invisibility. State the cloud-computer command placement and no hosted Actalog service. Do not relabel unavailable native channels as supported.
- [ ] Review all original-check trace rows. Tasks 1 through 8 have independent completion evidence; Tasks 9 and 10 supply every applicable native check. Require complete Claude Code coverage and the explicit cooperative Grok contract, not blanket full Grok coverage.
- [ ] Build/sign the actual first-release binaries through Task 5. Publish verifiable signatures and checksums, verify offline install and hash pinning through Task 7, and test actual binary/config drift warnings. Keep provenance/SBOM and auto-update claims out of release acceptance.
- [ ] Check every shipped local entry point, including defaults, hook, relay, CLI, MCP, startup, errors, and shutdown, with the telemetry token absent and set. Require no Actalog off-machine send and no exporter construction. Preserve scoped health-service regression evidence.
- [ ] Review actual per-OS setup/removal and no-friction evidence, including no macOS Background Items Added notice and no service files/linger. Review all-command audit, retained records, persistent off after restart, and on/retire behavior.
- [ ] Both PF1 scenarios have safe native/cooperative evidence and local producer feedback reaches the agent. Run the combined conformance suite and affected runtime checks. Establish v1 at release only after all evidence passes; earlier contract changes have matching version/test updates.
- [ ] Task 2's scoped product correction remains consistent. Future identity, recovery, and other unrejected goals remain intact. Document the ACT-8 first-remote-call mTLS/pinned-server/known-release trust gate as future work, not an implemented feature.

**Likely files / artifacts affected:** Existing `docs/design.md`, `docs/architecture.md`, `cli/docs/architecture.md`; implementation-owned compatibility, protocol, release, and evidence references. Task 2 owns `docs/product-decisions.md`; Task 11 checks it rather than broadening its edit scope.

**Dependencies / prerequisites:**

- **Hard:** Task 9, Task 10.
- **Soft:** None.
- **Parallel with:** None in this execution group.
- **Gate:** Require all first-release evidence and actual artifact checks; do not accept unresolved required claims.

**Dependency rationale:** Tasks 9 and 10 supply both real integration evidence sets. Their prerequisite closure includes every earlier first-release task. Review the complete signed release and establish v1 here, not at relay or survey completion.

## Task 12: Integrate the OpenCode plugin

**Priority:** Risk=4 Complexity=4 Value-unlock=3 Dependency=2 | Total=13/20

**Branch name:** `feature/act-6-task-12-integrate-the-opencode-plugin`

**Was:** Stage 1 Task L. **Rationale:** Resolve OpenCode plugin lifecycle risk after the first release; group later native adapters.

**Objective:** Add full OpenCode integration after the first release.

**Relevant requirements and context:** Deferred beyond first release. Depends on Task 1's survey and completed Task 11 milestone, with Tasks 4, 7, 8, and 6 outputs available. Complete coverage is required; PF2's exception applies only to Grok Bot.

- Traces to: subtask ACT-57; Harness matrix and Zero friction; SURF-1, ARCH-1, FB-1, BLOCK-1, TC7.

**Questions to answer before starting:** Confirm current plugin lifecycle/event APIs and supported runtime libraries against Task 1's evidence.

**Implementation notes:** Keep the plugin thin. Translate verified events into Tasks 4 and 8 contracts. Use Task 7 callable setup/removal and Task 6 audit. Preserve native permissions, normal launch, and unrelated configuration. Apply explicit native session/agent binding, MCP session/task requirements, retirement, and late-event rules. Local fixtures supply feedback; remote delivery waits for the ACT-8 security boundary.

**Definition of done:**

- [ ] Complete capture, feedback, supported event-bound block, correlation, installation, and removal pass against verified native behavior. Reject partial required coverage.
- [ ] Common/native conformance covers normal launch/removal, fail-open gaps, CLI-to-hook audit correlation, explicit session/task errors, retirement, and late-event isolation. No hold/resume, rewrite, evaluator, or approval product is added.
- [ ] Backend lint/tests and selected plugin-runtime checks pass. Record supported-version evidence and update compatibility references.

**Likely files / artifacts affected:** Proposed OpenCode plugin package, native tests, Task 7 registration, shared fixtures, and compatibility evidence. Package location follows runtime review.

**Dependencies / prerequisites:**

- **Hard:** Task 11.
- **Soft:** None.
- **Parallel with:** Task 13, Task 14, Task 15, Task 16, Task 17, Task 18, Task 19.

**Dependency rationale:** Task 11 establishes the required first-release milestone and includes Task 1 survey plus shared runtime outputs. No other later adapter is required. Sequence shared registration/fixture edits.

## Task 13: Integrate Codex native hooks and trust setup

**Priority:** Risk=4 Complexity=4 Value-unlock=3 Dependency=2 | Total=13/20

**Branch name:** `feature/act-6-task-13-integrate-codex-native-hooks-and-trust-s`

**Was:** Stage 1 Task M. **Rationale:** Verify Codex native trust and hook behavior after the first release.

**Objective:** Add full Codex integration after the first release.

**Relevant requirements and context:** Deferred beyond first release. Depends on Task 1 and completed Task 11, with Tasks 4, 7, 8, and 6 available.

- Traces to: subtask ACT-56; Harness matrix and Zero friction; SURF-1, ARCH-1, FB-1, BLOCK-1, TC7.

**Questions to answer before starting:** Verify actual hooks, trust review, configuration formats, and feedback fields. Do not treat snapshot paths as current facts.

**Implementation notes:** Translate verified events through Tasks 4 and 8. Install through Task 7 with native trust steps intact. Preserve permissions, arguments, launch, and unrelated config. Use Task 6 audit and explicit native correlation; never guess a session. Require MCP session/task bindings as applicable. No local judging or remote transport belongs here.

**Definition of done:**

- [ ] Complete native capture, feedback, supported event-bound block, correlation, trust setup, and clean removal pass without an alternate launch.
- [ ] Common/native tests cover failure gaps, CLI linkage or explicit unbound status, key/task errors, retirement, late events, and no permission/input changes. No partial required coverage is accepted.
- [ ] Backend lint/tests and selected adapter checks pass, with supported-version evidence and updated compatibility references.

**Likely files / artifacts affected:** Proposed Codex adapter and native tests, Task 7 registration, shared fixtures, and compatibility evidence. Runtime and package location require review.

**Dependencies / prerequisites:**

- **Hard:** Task 11.
- **Soft:** None.
- **Parallel with:** Task 12, Task 14, Task 15, Task 16, Task 17, Task 18, Task 19.

**Dependency rationale:** Task 11 supplies the first-release gate and all common inputs. Codex does not depend on OpenCode or Cursor. Sequence shared registration/fixture edits.

## Task 14: Integrate Cursor native hooks

**Priority:** Risk=4 Complexity=3 Value-unlock=3 Dependency=2 | Total=12/20

**Branch name:** `feature/act-6-task-14-integrate-cursor-native-hooks`

**Was:** Stage 1 Task N. **Rationale:** Resolve Cursor event overlap after the first release; keep native adapter work together.

**Objective:** Add full Cursor integration after the first release.

**Relevant requirements and context:** Deferred beyond first release. Depends on Task 1 and completed Task 11, with Tasks 4, 7, 8, and 6 available.

- Traces to: subtask ACT-55; Harness matrix and Zero friction; SURF-1, ARCH-1, FB-1, BLOCK-1, TC7.

**Questions to answer before starting:** Check overlap among generic, shell, and MCP events. Define one correlated event per native action without dropping coverage.

**Implementation notes:** Translate verified events through Tasks 4 and 8 and remove duplicate observations, not actual actions. Use Task 7 setup/removal and Task 6 audit. Preserve normal launch, permissions, and unrelated config. Apply explicit session/agent/task linkage and unbound fallback without semantic inference.

**Definition of done:**

- [ ] Complete native capture, feedback, supported one-event block, correlation, setup, and removal pass. Overlapping hooks neither duplicate records nor drop required events.
- [ ] Common/native tests cover fail-open gaps, CLI audit linkage, key/task errors, retirement, late events, and unchanged permissions/arguments. Reject partial required coverage.
- [ ] Backend lint/tests and selected adapter checks pass, with supported-version evidence and compatibility updates. No hold/resume, rewrite, evaluator, or approval UI is added.

**Likely files / artifacts affected:** Proposed Cursor adapter/native tests, Task 7 registration, shared fixtures, and compatibility evidence. Runtime and package location require review.

**Dependencies / prerequisites:**

- **Hard:** Task 11.
- **Soft:** None.
- **Parallel with:** Task 12, Task 13, Task 15, Task 16, Task 17, Task 18, Task 19.

**Dependency rationale:** Task 11 supplies the first-release gate and all common inputs. Cursor does not depend on Codex or OpenCode. Sequence shared registration/fixture edits.

## Task 15: Add the optional MCP proxy adapter

**Priority:** Risk=4 Complexity=4 Value-unlock=2 Dependency=2 | Total=12/20

**Branch name:** `feature/act-6-task-15-add-the-optional-mcp-proxy-adapter`

**Was:** Stage 1 Task O. **Rationale:** Decide the later optional proxy need; it does not block unrelated adapters or the breakdown.

**Objective:** Provide a proxy only if the survey identifies a no-hook surface that needs it.

**Relevant requirements and context:** ACT-61 remains conditional and after the first release. Depends on Task 1 and completed Task 11. Task 8's required local MCP server and Task 9's command integration do not imply a proxy requirement.

- Traces to: subtask ACT-61; optional MCP acceptance; CQ7, SURF-1, SEC-1, OSS-1, TC7.

**Questions to answer before starting:** Which named surface requires the proxy? Can it meet complete coverage? Which upstream transport and removal contract apply? Without a demonstrated need, record exclusion rather than implement.

**Implementation notes:** Review maintained MCP SDKs and transport compatibility. Keep the proxy thin, through Tasks 4 and 8. Preserve native authorization, upstream errors, cancellation, and hook/proxy correlation. Require explicit session and open task binding for Actalog calls. Do not add a judge, identity product, or remote transport.

**Definition of done:**

- [ ] Record a survey-backed need or explicit exclusion from ACT-6. Exclusion is not implementation.
- [ ] If needed, real discovery/tool calls pass relevant conformance without duplicate records or tool dispatch. Test cancellation, supported single-event blocks, key/task errors, late events, and fail-open gaps.
- [ ] Setup/removal preserves settings and unrelated servers. Documentation calls the proxy optional and does not replace native adapters.
- [ ] Selected runtime checks pass. No hold/resume, permission approval, tool-input rewrite, or evaluator is introduced.

**Likely files / artifacts affected:** Proposed proxy module/native tests only after the gate; compatibility and canonical references. SDK selection remains pending.

**Dependencies / prerequisites:**

- **Hard:** Task 11.
- **Soft:** None.
- **Parallel with:** Task 12, Task 13, Task 14, Task 16, Task 17, Task 18, Task 19.
- **Gate:** Require a survey-backed no-hook need before proxy implementation; otherwise record exclusion.

**Dependency rationale:** Task 11 supplies the first-release gate and survey. A demonstrated no-hook need gates implementation; absent that need, record exclusion. Neither the first release nor Task 19's breakdown waits for a proxy.

## Task 16: Add Python and TypeScript tool wrappers

**Priority:** Risk=3 Complexity=4 Value-unlock=4 Dependency=3 | Total=14/20

**Branch name:** `feature/act-6-task-16-add-python-and-typescript-tool-wrappers`

**Was:** Stage 1 Task P. **Rationale:** Resolve CQ4 and provide both typed wrapper clients; reuse by frameworks remains optional.

**Objective:** Give custom agents in both languages the shared capture and feedback path.

**Relevant requirements and context:** Deferred beyond first release. Depends on Task 1 and completed Task 11. CQ4 blocks package work. Task 17 may reuse Task 16 clients only when the contract matches.

- Traces to: subtask ACT-60; P1 matrix and Zero friction; SURF-1, SCOPE-1, FB-1, TC3, TC7, OSS-1.

**Questions to answer before starting:** Resolve CQ4. Agree on synchronous and asynchronous wrapper/executor contracts for both languages from Task 1's custom-agent evidence.

**Implementation notes:** Use concrete typed contracts and reviewed libraries. Keep configuration explicit and validated, with no adapter raw environment reads. Preserve tool arguments/results, permissions, and normal process launch. Use Tasks 4, 8, and 6 for capture, feedback, audit, and deterministic correlation. There is no HITL, checkpoint hold/resume, evaluator, or rewrite product.

**Definition of done:**

- [ ] Both languages meet minimal setup/removal and unchanged launch requirements.
- [ ] Real handler tests pass full capture, correlated sessions/tasks, local feedback, supported one-event block, failure, cancellation, and gap cases. Unsupported required paths prevent completion.
- [ ] Callbacks/replay never execute a tool twice due to transport retry. Do not retry a tool with an uncertain outcome. Validate explicit keys/tasks and late/retired records.
- [ ] Packages declare and pass lint, type, and test checks with supported-runtime evidence and compatibility updates.

**Likely files / artifacts affected:** Proposed SDK packages, typed clients, manifests, examples, and tests at CQ4-approved locations. No frontend SDK placement is assumed.

**Dependencies / prerequisites:**

- **Hard:** Task 11.
- **Soft:** None.
- **Parallel with:** Task 12, Task 13, Task 14, Task 15, Task 17, Task 18, Task 19.
- **Gate:** Resolve CQ4 before package scaffolding or implementation.

**Dependency rationale:** Task 11 supplies the first-release gate and shared contracts. CQ4 is a separate unresolved package/runtime gate. Other later adapters are not prerequisites.

## Task 17: Add LangGraph and LangChain middleware

**Priority:** Risk=4 Complexity=4 Value-unlock=3 Dependency=2 | Total=13/20

**Branch name:** `feature/act-6-task-17-add-langgraph-and-langchain-middleware`

**Was:** Stage 1 Task Q. **Rationale:** Prove both framework entry paths; prefer Task 16 only if its reviewed contract fits.

**Objective:** Give LangGraph and LangChain the shared capture and feedback path.

**Relevant requirements and context:** Deferred beyond first release. Depends on Task 1 and completed Task 11. CQ4 blocks package work. Task 16 is a soft prerequisite only if a reviewed client contract fits; Task 18 reuse is also conditional.

- Traces to: subtask ACT-58; P1 matrix and Zero friction; SURF-1, SCOPE-1, FB-1, TC3, TC7, OSS-1.

**Questions to answer before starting:** Resolve CQ4. Which verified middleware and low-level graph-executor paths cover each framework's required events with minimal setup?

**Implementation notes:** Prove both a LangChain middleware list entry and the agreed low-level LangGraph tool-executor path. Do not redesign graphs. Use reviewed libraries, validated configuration, and Tasks 4 and 8 deterministic session/task contracts. Preserve permissions, arguments, results, and launch. Do not add raw environment reads, HITL, checkpoint holds, judging, or rewrite behavior.

**Definition of done:**

- [ ] Both frameworks meet agreed one-import/one-entry setup and clean removal without graph redesign or launch changes.
- [ ] Real handler tests pass all required capture, explicit correlation, local feedback, supported one-event block, failure/cancellation, retirement, and gap cases. Unsupported required paths prevent completion.
- [ ] Callback/replay does not repeat tools because of transport retry or uncertain outcomes.
- [ ] Approved packages pass their lint/type/test checks with supported-runtime evidence and updated compatibility references.

**Likely files / artifacts affected:** Proposed framework packages, typed clients, manifests, examples, and tests at CQ4-approved locations.

**Dependencies / prerequisites:**

- **Hard:** Task 11.
- **Soft:** Task 16.
- **Parallel with:** Task 12, Task 13, Task 14, Task 15, Task 16, Task 18, Task 19.
- **Gate:** Resolve CQ4 before package scaffolding or implementation.

**Dependency rationale:** Task 11 and the CQ4 decision are required. Task 16 reuse is a preference only until a concrete matching client contract makes it necessary; do not block independent framework work on speculative reuse.

## Task 18: Add DeepAgents middleware

**Priority:** Risk=3 Complexity=3 Value-unlock=2 Dependency=1 | Total=9/20

**Branch name:** `feature/act-6-task-18-add-deepagents-middleware`

**Was:** Stage 1 Task R. **Rationale:** Prove generated and delegated paths; prefer Task 17 only if middleware contracts fit.

**Objective:** Give DeepAgents the shared capture and feedback path.

**Relevant requirements and context:** Deferred beyond first release. Depends on Task 1 and completed Task 11. CQ4 blocks package work. Task 17 is a soft prerequisite only where middleware contracts match.

- Traces to: subtask ACT-59; P1 matrix and Zero friction; SURF-1, SCOPE-1, FB-1, TC3, TC7, OSS-1.

**Questions to answer before starting:** Resolve CQ4. Which generated and delegated tool paths need separate evidence beyond Task 17's middleware coverage?

**Implementation notes:** Reuse Task 17 only after contract review. Do not change framework internals. Preserve tool behavior, permissions, launch, and validated configuration. Use explicit native/child-agent bindings and Tasks 4 and 8 session/task rules, not semantic task inference. No raw environment reads, HITL, checkpoint holds, evaluator, or rewrite product.

**Definition of done:**

- [ ] Minimal middleware setup/removal leaves DeepAgents internals and normal launch unchanged.
- [ ] Generated and delegated tools pass complete real-handler capture, correlation, feedback, supported block, failure/cancellation, retirement, and gap tests. Reject unsupported required coverage.
- [ ] Callbacks/replay do not repeat a tool because of transport retry or an uncertain outcome.
- [ ] Approved packages pass lint/type/test checks with supported-runtime evidence and compatibility updates.

**Likely files / artifacts affected:** Proposed DeepAgents package, approved client reuse, manifests, examples, and tests at CQ4-approved locations.

**Dependencies / prerequisites:**

- **Hard:** Task 11.
- **Soft:** Task 17.
- **Parallel with:** Task 12, Task 13, Task 14, Task 15, Task 16, Task 17, Task 19.
- **Gate:** Resolve CQ4 before package scaffolding or implementation.

**Dependency rationale:** Task 11 and the CQ4 decision are required. Task 17 reuse is a preference only when the reviewed middleware contract fits. Verify delegated paths separately.

## Task 19: Deliver remaining surveyed surfaces after the first release

**Priority:** Risk=3 Complexity=4 Value-unlock=2 Dependency=1 | Total=10/20

**Branch name:** `feature/act-6-task-19-deliver-remaining-surveyed-surfaces-afte`

**Was:** Stage 1 Task S. **Rationale:** Plan separate feasible remaining integrations; do not start a combined implementation.

**Objective:** Prepare separate complete integrations for the remaining feasible ADEs and assistants.

**Relevant requirements and context:** Deferred beyond first release. Covers T3 Code, Orca, Warp, Claude Cowork, ChatGPT Desktop App, Claude Desktop App, Instinct, and Muse. Depends on Task 1 and completed Task 11. This is a conditional breakdown package, not a combined implementation task.

- Traces to: SURF-1, ARCH-1, PF1, FB-1, CQ3, TC7, SEC-1.

**Questions to answer before starting:** Which rows have feasible complete APIs? Decide unsupported rows explicitly. PF2 does not authorize new cooperative exceptions for other surfaces.

**Implementation notes:** Give each approved feasible integration a separate proposed subtask before implementation. Use Tasks 4 and 8, Task 7, and Task 6 contracts. If a row needs the later proxy, Task 15 becomes a hard gate for that implementation only, not for this breakdown. Do not create speculative implementation subtasks for unknown APIs. No platform mutation is authorized by this plan.

**Definition of done:**

- [ ] Every named row has a scheduled, blocked, or excluded disposition with evidence and a reason.
- [ ] Every feasible row has a separate proposed subtask covering native capture, feedback, supported event-bound block, setup/removal, explicit session/task/CLI correlation, retirement, privacy, and complete coverage.
- [ ] Each proposal requires native/common conformance, normal-workflow checks, fail-open gaps, no uncertain-outcome retry, runtime checks, and compatibility updates before its adapter can be called complete.
- [ ] Remote sending remains gated by the separately reviewed ACT-8 boundary. This planning package does not claim that future adapters are already implemented.

**Likely files / artifacts affected:** Proposed per-surface specifications and compatibility dispositions. Future approved adapter packages/tests/registrations are outputs of those separate tasks, not of this breakdown.

**Dependencies / prerequisites:**

- **Hard:** Task 11.
- **Soft:** None.
- **Parallel with:** Task 12, Task 13, Task 14, Task 15, Task 16, Task 17, Task 18.
- **Gate:** Approve separate per-surface scopes before later implementation; no platform creation is authorized.

**Dependency rationale:** Task 11 supplies the first-release gate and completed survey. This task creates proposed scopes, not adapters. Only a later implementation that actually needs the proxy gains a hard Task 15 dependency.

## Notes

### Decision precedence and artifact preservation

Both decision iterations govern this plan, including deferred questions. Iteration 2 overrides iteration 1 where they conflict. The old classify/evaluate, mandatory hold/deny, local classification-log, wrapper-launch, and identity requirements are superseded, not silently omitted. BLOCK-1 retains a one-event block mechanism but failures fail open. The final plan's old inline annotations and validation text are historical, not evidence that the new plan is implemented.

This dispatch writes only `docs/ACT-6-stage-2-prioritized.md`. It leaves Stage 1, the final plan, and its Decisions Log unchanged. The preserved log from `## Decisions Log` to EOF has 15745 bytes and SHA256 `073ab66dd03bc987e5a4be70a1754fcc1f765aefc91c7ea01fcbf0ba84f2e951`. No source, package, configuration, version-control, tracker, deployment, or downstream validation mutation occurs here. PRIORITIZATION PASS reports producer checks only. Independent stage and final-task validation remain separate gates.

### Task boundaries, order, and count

There are 19 tasks. The normal 4-15 target is exceeded to keep three previously mixed work streams independently completable and to add the required early product correction. TC10 is addressed by splitting old installation Task 3 into Task 5 release integrity, Task 6 CLI audit/lifecycle, Task 7 setup/removal, and Task 3 local startup/telemetry. Keep setup and removal together in Task 7 because they share the same ownership manifest, atomic-config rules, and rollback tests. Splitting them would hide the inverse-operation contract rather than create a useful independent result.

Recommended order is Task 1, Task 2, Task 3, Task 4, Task 5, Task 6, Task 7, Task 8, then Tasks 9 and 10, then Task 11. Task 5's release tooling can run after Task 2, with Task 3 needed only for CLI wiring. Task 6 depends on Tasks 3 and 4. Task 7 consumes Tasks 3, 4, 5, and 6. Task 8 consumes Tasks 4, 6, and 7. Task 9 and Task 10 can run in parallel after Task 8, but sequence shared registration, schema, and fixture edits. Task 11 requires every first-release output and both integration evidence sets. Tasks 4, 7, and 8 use only their own conformance and fake hook/MCP clients for completion. No task waits for a later native adapter to be marked done. Task 11 checks the assembled release rather than retroactively completing upstream tasks.

All Tasks 12 through 19 work waits for Task 1 and Task 11. Prefer Task 16 before Task 17 before Task 18 when reuse fits; those are soft dependencies until a concrete matching contract requires them. Task 15 remains conditional. Task 19 starts with a breakdown only. A resulting proxy-dependent integration waits for Task 15.

Task 4 owns capture wire/schema, deterministic records, redaction, lock/spool, and relay lifecycle operations. Task 6 owns CLI audit and user lifecycle commands. Task 5 owns signing/verifying/pinning mechanisms. Task 7 owns callable setup/removal, configuration manifests, and config drift. Task 8 owns feedback semantics and MCP/skill contracts. Tasks 9 and 10 own actual surface registrations and real behavior. Task 11 owns release artifact verification, v1, and canonical delivery claims. Changes to the provisional contract require a version and conformance update in the same change, including changes introduced by Tasks 9 and 10.

### Stable task identities

Stage 2 assigns final task numbers and deterministic branches. Task 1 keeps its baseline number, title, and branch. All other branches are regenerated because their number or title changed. The reconciliation table below uses the final plan before this re-plan as its only old-task baseline. Older branch histories do not override it.

### Branch and task reconciliation

The old number column refers only to the preserved final plan before this re-plan. Stage 1 letters are historical identity labels. All live references elsewhere use the new numbers. Prefix `feature/` and parent-ticket mode are unchanged. Preserve an old branch only when both number and title match; derive every other branch from its new number and exact title.

| Stage 1 | Old final number | New number | Title                                                       | Branch disposition                           | New branch                                                       |
| ------- | ---------------- | ---------- | ----------------------------------------------------------- | -------------------------------------------- | ---------------------------------------------------------------- |
| A       | 1                | 1          | Survey all integration surfaces, starting with Grok Bot     | Preserved. Number and title unchanged.       | `feature/act-6-task-1-survey-all-integration-surfaces-starting`  |
| B       | None             | 2          | Correct ACT-6 conflicts in product decisions                | New task. No matching number/title baseline. | `feature/act-6-task-2-correct-act-6-conflicts-in-product-decis`  |
| C       | None             | 3          | Separate local startup from telemetry                       | New task. No matching number/title baseline. | `feature/act-6-task-3-separate-local-startup-from-telemetry`     |
| D       | 2                | 4          | Build the local capture relay and conformance contract      | Regenerated. Task number changed.            | `feature/act-6-task-4-build-the-local-capture-relay-and-confor`  |
| E       | None             | 5          | Add release signing and install integrity checks            | New task. No matching number/title baseline. | `feature/act-6-task-5-add-release-signing-and-install-integrit`  |
| F       | None             | 6          | Add CLI audit and capture lifecycle commands                | New task. No matching number/title baseline. | `feature/act-6-task-6-add-cli-audit-and-capture-lifecycle-comm`  |
| G       | 3                | 7          | Add safe one-time installation and removal                  | Regenerated. Task number changed.            | `feature/act-6-task-7-add-safe-one-time-installation-and-remov`  |
| H       | 4                | 8          | Add bounded local feedback delivery and MCP pull            | Regenerated. Task number changed.            | `feature/act-6-task-8-add-bounded-local-feedback-delivery-and`   |
| I       | 5                | 9          | Integrate Grok Bot through the shared interface             | Regenerated. Task number changed.            | `feature/act-6-task-9-integrate-grok-bot-through-the-shared-in`  |
| J       | 6                | 10         | Integrate Claude Code native hooks                          | Regenerated. Task number changed.            | `feature/act-6-task-10-integrate-claude-code-native-hooks`       |
| K       | 7                | 11         | Align design and architecture with the delivered model      | Regenerated. Task number changed.            | `feature/act-6-task-11-align-design-and-architecture-with-the-d` |
| L       | 8                | 12         | Integrate the OpenCode plugin                               | Regenerated. Task number changed.            | `feature/act-6-task-12-integrate-the-opencode-plugin`            |
| M       | 9                | 13         | Integrate Codex native hooks and trust setup                | Regenerated. Task number changed.            | `feature/act-6-task-13-integrate-codex-native-hooks-and-trust-s` |
| N       | 10               | 14         | Integrate Cursor native hooks                               | Regenerated. Task number changed.            | `feature/act-6-task-14-integrate-cursor-native-hooks`            |
| O       | 11               | 15         | Add the optional MCP proxy adapter                          | Regenerated. Task number changed.            | `feature/act-6-task-15-add-the-optional-mcp-proxy-adapter`       |
| P       | 12               | 16         | Add Python and TypeScript tool wrappers                     | Regenerated. Task number changed.            | `feature/act-6-task-16-add-python-and-typescript-tool-wrappers`  |
| Q       | 13               | 17         | Add LangGraph and LangChain middleware                      | Regenerated. Task number changed.            | `feature/act-6-task-17-add-langgraph-and-langchain-middleware`   |
| R       | 14               | 18         | Add DeepAgents middleware                                   | Regenerated. Task number changed.            | `feature/act-6-task-18-add-deepagents-middleware`                |
| S       | 15               | 19         | Deliver remaining surveyed surfaces after the first release | Regenerated. Task number changed.            | `feature/act-6-task-19-deliver-remaining-surveyed-surfaces-afte` |

Old installation Task 3 is now Task 7 for setup/removal. Its separated local startup, release integrity, and CLI audit work are Tasks 3, 5, and 6. The new scoped product correction is Task 2. Old Tasks 2 and 4 are now Tasks 4 and 8. Old native proof owners 5/6 and release owner 7 are now Tasks 9/10 and 11. The original-check inventory below retains old IDs only in its explicitly historical columns.

### Subtask coverage

| Existing subtask                          | Planned owner                                                   | Release disposition                                                                                                                     |
| ----------------------------------------- | --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| ACT-53, Core host API + conformance suite | Task 4 capture/correlation; Task 8 feedback; Task 11 references | First release. Supersede classify/evaluate/hold/rewrite with capture, records, deterministic correlation, and feedback.                 |
| ACT-54, Claude Code                       | Task 10; Task 7 setup/removal, Task 5 integrity, Task 6 audit   | First release with complete native coverage.                                                                                            |
| ACT-55, Cursor                            | Task 14; shared Tasks 7, 5, and 6 services                      | After Task 1 and first release.                                                                                                         |
| ACT-56, Codex                             | Task 13; shared Tasks 7, 5, and 6 services                      | After Task 1 and first release.                                                                                                         |
| ACT-57, OpenCode                          | Task 12; shared Tasks 7, 5, and 6 services                      | After Task 1 and first release.                                                                                                         |
| ACT-58, LangGraph/LangChain               | Task 17                                                         | Later P1; CQ4 remains open.                                                                                                             |
| ACT-59, DeepAgents                        | Task 18                                                         | Later P1; CQ4 remains open.                                                                                                             |
| ACT-60, Python/TypeScript wrappers        | Task 16                                                         | Later P1; both languages retained; CQ4 open.                                                                                            |
| ACT-61, optional MCP proxy                | Task 15                                                         | Later and conditional on a survey-backed no-hook need. Otherwise explicitly exclude and propose separate work. Not Task 8's MCP server. |

Tasks 1, 2, 3, 5, 6, 7, 8, 9, and 11 have no exact standalone subtask in the snapshot. Keep this mapping file-only. Reconcile Task 8 with ACT-53 if subtask creation is later authorized. Task 19 prepares separate proposed scopes only for feasible remaining integrations. No subtask creation is authorized here.

### Required survey matrix

This is a work inventory, not a completed survey. Task 1 must fill each row with sources, versions, probes, exact fields, normal workflow, correlation, attribution, privacy, escalation, and limits.

| Order | Surface             | Capture                                               | Feedback                                              | One-event block                                  | Setup/removal                 | Coverage disposition                                                 | Delivery owner         |
| ----- | ------------------- | ----------------------------------------------------- | ----------------------------------------------------- | ------------------------------------------------ | ----------------------------- | -------------------------------------------------------------------- | ---------------------- |
| 1     | Grok Bot            | Probe self-report and independent evidence separately | Probe same-turn MCP; mark unavailable native channels | Verify applicability; no skill enforcement claim | Local command on Bot computer | Approved cooperative exception, not complete independent observation | Task 9, first release  |
| 2     | Claude Code         | Pending Task 1                                        | Pending Task 1                                        | Pending Task 1                                   | Pending Task 1                | Complete agreed native coverage required                             | Task 10, first release |
| 3     | Cursor              | Pending Task 1                                        | Pending Task 1                                        | Pending Task 1                                   | Pending Task 1                | Pending Task 1                                                       | Task 14, later         |
| 4     | Codex               | Pending Task 1                                        | Pending Task 1                                        | Pending Task 1                                   | Pending Task 1                | Pending Task 1                                                       | Task 13, later         |
| 5     | OpenCode            | Pending Task 1                                        | Pending Task 1                                        | Pending Task 1                                   | Pending Task 1                | Pending Task 1                                                       | Task 12, later         |
| 6     | T3 Code             | Pending Task 1                                        | Pending Task 1                                        | Pending Task 1                                   | Pending Task 1                | Pending Task 1                                                       | Task 19, later         |
| 7     | Orca                | Pending Task 1                                        | Pending Task 1                                        | Pending Task 1                                   | Pending Task 1                | Pending Task 1                                                       | Task 19, later         |
| 8     | Warp                | Pending Task 1                                        | Pending Task 1                                        | Pending Task 1                                   | Pending Task 1                | Pending Task 1                                                       | Task 19, later         |
| 9     | Claude Cowork       | Pending Task 1                                        | Pending Task 1                                        | Pending Task 1                                   | Pending Task 1                | Pending Task 1                                                       | Task 19, later         |
| 10    | ChatGPT Desktop App | Pending Task 1                                        | Pending Task 1                                        | Pending Task 1                                   | Pending Task 1                | Pending Task 1                                                       | Task 19, later         |
| 11    | Claude Desktop App  | Pending Task 1                                        | Pending Task 1                                        | Pending Task 1                                   | Pending Task 1                | Pending Task 1                                                       | Task 19, later         |
| 12    | Instinct            | Pending Task 1                                        | Pending Task 1                                        | Pending Task 1                                   | Pending Task 1                | Pending Task 1                                                       | Task 19, later         |
| 13    | Muse                | Pending Task 1                                        | Pending Task 1                                        | Pending Task 1                                   | Pending Task 1                | Pending Task 1                                                       | Task 19, later         |

### Original completion-check inventory and new owners

Baseline is the final plan before this re-plan. Its original Tasks 2, 3, and 4 have seven, seven, and six checkboxes. Their older Stage 1 labels were A, B, and N. The first column below preserves these historical check IDs; they are not current task references. Rows inventory all 20 checks, including every compound check. New owners use final task numbers and own completion evidence, not just prerequisites. Real-surface completion checks belong only to Tasks 9, 10, or 11. Tasks 4, 7, and 8 finish with conformance and fake clients. Explicit supersessions remain dispositions rather than dropped checks.

| Original check | Original required evidence                                                                                                                                           | New independent owner and test                                                                                                    | New real-surface/release owner or supersession                                                                                                                                                 |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2.1 / A.1      | Version two-call protocol and schema with session, surface, event, tool, time, data class, redaction, feedback ID/absence                                            | Task 4 wire/schema conformance, including TC7 fields and provisional versions                                                     | Task 11 establishes v1 at release under TC1; Tasks 9 and 10 update version/tests if their integration changes it.                                                                              |
| 2.2 / A.2      | OTel GenAI mapping, source/version notes, unmatched fields; no exporter/stable-schema claim                                                                          | Task 4 mapping review and fixtures                                                                                                | Task 11 verifies docs do not imply external stability or OTLP implementation.                                                                                                                  |
| 2.3 / A.3      | User relay, 0600 socket, 0700 directory, both-end UID checks on macOS/Linux; unsafe/foreign rejection; no network listener                                           | Task 4 fake clients and OS conformance                                                                                            | Tasks 9 and 10 run actual local integration paths; Task 11 checks delivered platform claims.                                                                                                   |
| 2.4 / A.4      | Redact before queues/logs/sends; metadata default; separate prompt, command, file opt-ins                                                                            | Task 4 sensitive fixtures, including startup spool                                                                                | Tasks 9 and 10 real event payload tests; Task 11 runtime privacy audit.                                                                                                                        |
| 2.5 / A.5      | Destructive shell, file write/delete, MCP-shaped tools, multi-step exchanges, concurrent correlation, feedback cases from old Task 4                                 | Task 4 base capture/correlation fixtures; Task 8 full feedback fixtures. Task 4 uses fake feedback and does not depend on Task 8. | Task 10 real complete suite; Task 9 cooperative action/exchange suite with skipped-call limit; Task 11 both PF1 scenarios.                                                                     |
| 2.6 / A.6      | Relay unavailable, timeout, invalid wire, full queue, write failure: continue, report gap, no export, no fabricated completeness                                     | Task 4 fake hook/MCP failure fixtures                                                                                             | Tasks 9 and 10 actual supported failures; Task 11 no-export and honest-gap review.                                                                                                             |
| 2.7 / A.7      | No evaluator/classifier/identity/hold/resume/rewrite; backend lint and race tests                                                                                    | Task 4 source boundary and affected runtime checks                                                                                | Task 11 checks assembled release boundary; Tasks 8, 9, and 10 run their own changed-runtime checks.                                                                                            |
| 3.1 / B.1      | Signed release binaries, published checksums, reject invalid signature/checksum, pin hash, offline installation                                                      | Task 5 signing/verifier/pin fixtures; Task 7 installer invocation tests                                                           | Task 11 signs/verifies actual release set and checks publication/offline install; Tasks 9 and 10 use verified native installs.                                                                 |
| 3.2 / B.2      | Repeatable init/removal, invalid/ownership conflicts unchanged, interrupted writes preserve prior config, remove one without affecting others                        | Task 7 fake registration and atomic-update fixtures                                                                               | Tasks 9 and 10 real setup/removal and unrelated-config preservation; Task 11 supported-OS review.                                                                                              |
| 3.3 / B.3      | Init starts service; concurrent singleton; off records before stop; uninstall retains audit and unrelated data                                                       | Task 4 singleton/lazy start; Task 6 ordered off state; Task 7 removal retention fixtures                                          | TC9 supersedes init-started OS service with lazy start, lock, private spool, idle stop, persistent off/on. Tasks 9 and 10 prove real behavior; Task 11 checks no service/linger and retention. |
| 3.4 / B.4      | Audit every CLI action/failure, init/doctor/off/uninstall; correlate agent CLI with hook; best-effort/unknown actor                                                  | Task 6 CLI and fake lifecycle audit; Task 7 actual setup/removal calls                                                            | Tasks 9 and 10 real event-linked CLI or explicit unbound results; Task 11 all-command audit review, including on/retire.                                                                       |
| 3.5 / B.5      | Binary/config drift warns locally and reports gaps where possible; same-user limit stated                                                                            | Task 5 binary integrity; Task 7 config manifest/doctor fixtures; Task 6 diagnostic audit                                          | Tasks 9 and 10 real drift cases; Task 11 final warnings and same-UID-limit documentation.                                                                                                      |
| 3.6 / B.6      | Hook/relay/CLI/MCP/startup/error/shutdown run without token and make no off-machine sends even when token set; real entry points; env validation only in config.Load | Task 3 local dispatcher/config tests and fake clients; Tasks 4, 7, 8, and 6 each test their added path                            | Tasks 9 and 10 actual surface entry points; Task 11 entire shipped artifact/legacy-default audit with token absent and set.                                                                    |
| 3.7 / B.7      | Backend lint/tests, existing command results, scoped health regressions                                                                                              | Task 3 owns config/health regressions; Tasks 4, 5, 6, and 7 run affected checks                                                   | Task 11 combines actual release evidence without changing deployed health infrastructure.                                                                                                      |
| 4.1 / N.1      | Producer inserts message; agent receives at next supported action; real Claude/Grok proof beyond store reads                                                         | Task 8 fake next-hook/MCP clients, not just store reads                                                                           | Task 10 actual next-hook delivery; Task 9 same-turn cooperative MCP delivery under PF2; Task 11 verifies each supported channel and explicit unavailable-channel disposition.                  |
| 4.2 / N.2      | Fixed synchronous deadline, timeout fail-open, delayed correlation, session-scoped MCP pull                                                                          | Task 8 fake clients and deadline/session tests                                                                                    | Task 10 real configured synchronous/MCP checks; Task 9 real MCP checks, native synchronous/next-hook channels inapplicable per Task 1; Task 11 records applicability.                          |
| 4.3 / N.3      | Reject malformed/over-limit/foreign/stale/duplicate feedback; readable record of sent events/injected feedback                                                       | Task 8 validation/record fixtures                                                                                                 | Tasks 9 and 10 real rejected/live-binding cases and record inspection; Task 11 privacy/record review.                                                                                          |
| 4.4 / N.4      | Separate block-one-event fixture; session/event binding, expiry, stale/foreign/replay rejection; no classifier; ACT-8 owns choice                                    | Task 8 standalone conformance fixture                                                                                             | Task 10 supported native one-event block; Task 9 only if supported, else PF2 explicitly permits no enforcement; Task 11 states the limit.                                                      |
| 4.5 / N.5      | Plugin skills/local MCP install/remove through installer; no server code execution, secrets, remote transport, identity, hold/resume/rewrite                         | Task 8 shared assets and Task 7 fake registration conformance                                                                     | Tasks 9 and 10 actual skill/MCP registration/removal; Task 11 source/runtime boundary review. Task 9 owns the Bot-specific skill.                                                              |
| 4.6 / N.6      | Backend and MCP runtime checks; failure/restart/concurrency do not mix feedback or retry tools                                                                       | Task 8 own runtime/fake-client tests                                                                                              | Tasks 9 and 10 actual restart/concurrency and no tool retry; Task 11 combined suite.                                                                                                           |

No original check requires a later task to finish Task 4, Task 7, or Task 8. Scope changed only where TC1, TC7, TC9, TC11, PF2, or INST-1 explicitly overrides the baseline. This table replaces the old rule that upstream tasks stay incomplete until native adapters exist.

### Acceptance and comment coverage

| Source requirement                                       | Effective scope and evidence                                                                                                                                                                                             |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Stable classify/evaluate/log protocol                    | Task 4 supplies provisional capture/record contracts; Task 8 supplies feedback. SCOPE-1/CQ2 remove evaluation/classification. Task 11 establishes v1.                                                                    |
| Common conformance and local classification log          | Tasks 4 and 8 fixtures; Tasks 9 and 10 actual evidence. CQ6 replaces classification fields with the owned correlated record schema and OTel name mapping.                                                                |
| Normal launches and clean removal                        | Task 7 independent lifecycle tests; Tasks 9 and 10 first-release native/cooperative proof; Tasks 12 through 19 later evidence. INST-1 callable operations permit future desktop use without building it.                 |
| Four P0 adapters and pre-exec block/hold                 | SURF-1 changes first release to Claude Code and Grok Bot. Tasks 12, 13, and 14 retain OpenCode/Codex/Cursor after release. BLOCK-1 keeps only supported one-event block; PF2 states Grok enforcement limits.             |
| P1 adapters                                              | Tasks 16, 17, and 18 retain both languages and all frameworks after release; CQ4 remains open. No HITL or hold/resume prerequisite.                                                                                      |
| Optional MCP proxy                                       | Task 15 follows CQ7. Tasks 8 and 9 first-release command MCP is not the proxy.                                                                                                                                           |
| Canonical documentation                                  | Task 2 corrects only ACT-6 product conflicts before Task 4. Task 11 aligns design/architecture after actual delivery.                                                                                                    |
| Comments 1/2 and 4, native setup and thin shared clients | Tasks 4, 7, 8, 9, and 10 preserve unchanged launch, Go command hooks where supported, local MCP/skills, and no local judge/server-supplied code execution.                                                               |
| Comment 3 and ACT-8 linkage                              | Judging stays in ACT-8. TC7 permits deterministic correlation only. No identity layer or OCSF implementation is added.                                                                                                   |
| Comment 5 and adapter security comments                  | Tasks 5 and 7 signed artifacts, checksums, pins, drift; Task 4 private sockets and redaction; Task 3 no exports; Task 6 local audit; Task 8 bounded feedback. SEC-1 explicitly defers the remaining security work below. |
| PF1 destructive and multi-step scenarios                 | Task 4 safe fixtures; Task 10 actual complete observations; Task 9 cooperative reports with explicit limits. Task 11 checks both scenarios with feedback and opt-in content rules.                                       |
| AUDIT-1 and TC7 lifecycle                                | Task 6 all CLI audit, off/on/retire and retention; Tasks 9 and 10 actual linkage or unbound status. Session keys are correlation only.                                                                                   |

### Deferred questions and critique disposition

CQ1 is resolved to the private Unix relay; TC9 resolves its lifecycle. CQ2 resolves no evaluator. Task 1 covers CQ3's revised capture/feedback/block/escalation survey. TC7 resolves CQ5 through explicit session/task bindings. TC1 resolves freeze timing to release v1. TC8 resolves CQ8 by authorizing Task 2. CQ4 remains deferred before Tasks 16, 17, and 18. TQ-2-1 remains in Task 7; TQ-4-1 remains in Task 8. TQ-1-1 is irrelevant without a classifier. CQ6 fixes schema/privacy; BLOCK-1 supersedes its old write-failure blocking. CQ7 keeps the proxy conditional and later. TC2 is reversed to fail-open. TC3 adds no hold/resume prerequisite.

TC4 and TC5 were medium comments not surfaced in iteration 1. Retain their remaining concerns: preserve native permission composition, never auto-approve or rewrite, reject stale/replayed block messages, and never repeat a tool after an uncertain outcome. Task 8 and the adapters own those tests. TC6 calls for actual native latency measurements; the supplied CQ1 measurements are evidence, not an SLA. Task 10 adds the required per-event key context-cost measurement. TC10 is addressed by the Tasks 3, 5, 6, and 7 split. TC11 is addressed by the original-check trace table and independently completable Tasks 4, 7, and 8. No resolved question is left open merely because a baseline annotation still calls it open.

### Repository evidence and required configuration fix

The baseline reports that `cli/main.go` sends no-argument execution to `run()`, then `config.Load()`, `telemetry.New()`, and the health `newServer`. It reports that local recovery commands also use `config.Load()` and that the PostHog token's `notblank`/`startswith=phc_` validation prevents token-free local startup. It reports that `telemetry.New()` constructs PostHog and an OTLP HTTP log exporter to `us.i.posthog.com`. These are carried-forward findings, not a new source audit in this planning pass. Task 3 must verify them before edits and isolate local startup at the schema/dispatch boundary. Skipping explicit event sends alone is insufficient.

The baseline inspected env/v11, validator, UUID, and telemetry dependencies but found no direct library proving a current harness/framework/MCP integration. Implementers must check current installed dependencies, service `AGENTS.md`, conventions, and relevant shared guides before service edits. New runtime/package paths remain proposed. Keep the health service separate from the relay and preserve its scoped regressions. Frontend/Vercel telemetry does not belong in this local release.

### Proposed separate work outside ACT-6

Notes only; create no issue here. Preserve proposals for provenance/SBOM, signed auto-updates with rollback protection, managed enterprise installation, sandbox isolation, OCSF export, and ACT-47 threat-model updates in separately authorized work. Defer OTLP export and Enterprise Action Recording. Defer local-layer source publication, identity, reports, and verifier work. The optional MCP proxy remains within ACT-6 only if Task 1 establishes need; otherwise propose it separately.

OS service-manager exploration is tracked only as a later Notes link: https://github.com/b-mendoza/actalog/issues/110. Do not add service files or linger to first-release acceptance.

Propose a later Grok Bot marketplace integration after ACT-8; it may require a hosted endpoint. Propose a later desktop app for terminal-free setup/configuration. Neither is an ACT-6 implementation task. Business action only, not an engineering task: apply to the xAI Partner Network to request a pre-action hook with feedback.

At ACT-8's first remote-call boundary, require mTLS, pinned server identity, and reviewed known-release hash/attestation trust before traffic. Keep one outbound HTTPS connection when remote sending exists. Do not build that connection or store remote secrets now. Preserve SEC-1's accepted risk that a compromised Actalog server compromises the system; fixed feedback limits do not prove otherwise.

Snapshot/restore engines, resource credential proxies, portable identity, signed session logs, payment/message adapters, Windows, and hosted Actalog operation remain outside this release. Retrieval warnings retain the Linear/Jira mapping and empty unsupported fields. No new requirement comes from the stale mirror attachment.

## Dependency Graph

### Critical path

Task 1 -> Task 2 -> Task 3 -> Task 4 -> Task 6 -> Task 7 -> Task 8 -> Task 9 -> Task 11 -> Task 12

The longest hard-dependency path has 10 tasks and 9 edges. Task 10 can replace Task 9. Any one of Tasks 12 through 19 can be the terminal task. The first-release segment ends at Task 11 and has 9 tasks. This is a dependency count, not a duration estimate. Task 5 is a separate required input to Task 7.

### Parallel groups

- **Group 1, after Task 2:** Task 5 beside the runtime chain of Tasks 3, 4, and 6. Tasks 4 and 6 start only after their own hard prerequisites. Optional CLI wiring waits for Task 3, not the standalone signing work. Sequence shared CLI edits.
- **Group 2, after Task 8:** Tasks 9 and 10. Sequence common schema, registration, and fixture edits; keep adapter-local completion independent.
- **Group 3, after Task 11:** Tasks 12 through 19, subject to their explicit gates. Soft client reuse does not add a hard edge. Sequence shared registration and fixture edits. Task 19's proposed scopes do not depend on Task 15.

### Dependency matrix

| Task | Branch                                                           | Hard depends on | Soft depends on | Parallel with              |
| ---- | ---------------------------------------------------------------- | --------------- | --------------- | -------------------------- |
| 1    | `feature/act-6-task-1-survey-all-integration-surfaces-starting`  | -               | -               | -                          |
| 2    | `feature/act-6-task-2-correct-act-6-conflicts-in-product-decis`  | 1               | -               | -                          |
| 3    | `feature/act-6-task-3-separate-local-startup-from-telemetry`     | 2               | -               | 5                          |
| 4    | `feature/act-6-task-4-build-the-local-capture-relay-and-confor`  | 3               | -               | 5                          |
| 5    | `feature/act-6-task-5-add-release-signing-and-install-integrit`  | 2               | 3               | 3, 4, 6                    |
| 6    | `feature/act-6-task-6-add-cli-audit-and-capture-lifecycle-comm`  | 4               | -               | 5                          |
| 7    | `feature/act-6-task-7-add-safe-one-time-installation-and-remov`  | 5, 6            | -               | -                          |
| 8    | `feature/act-6-task-8-add-bounded-local-feedback-delivery-and`   | 7               | -               | -                          |
| 9    | `feature/act-6-task-9-integrate-grok-bot-through-the-shared-in`  | 8               | -               | 10                         |
| 10   | `feature/act-6-task-10-integrate-claude-code-native-hooks`       | 8               | -               | 9                          |
| 11   | `feature/act-6-task-11-align-design-and-architecture-with-the-d` | 9, 10           | -               | -                          |
| 12   | `feature/act-6-task-12-integrate-the-opencode-plugin`            | 11              | -               | 13, 14, 15, 16, 17, 18, 19 |
| 13   | `feature/act-6-task-13-integrate-codex-native-hooks-and-trust-s` | 11              | -               | 12, 14, 15, 16, 17, 18, 19 |
| 14   | `feature/act-6-task-14-integrate-cursor-native-hooks`            | 11              | -               | 12, 13, 15, 16, 17, 18, 19 |
| 15   | `feature/act-6-task-15-add-the-optional-mcp-proxy-adapter`       | 11              | -               | 12, 13, 14, 16, 17, 18, 19 |
| 16   | `feature/act-6-task-16-add-python-and-typescript-tool-wrappers`  | 11              | -               | 12, 13, 14, 15, 17, 18, 19 |
| 17   | `feature/act-6-task-17-add-langgraph-and-langchain-middleware`   | 11              | 16              | 12, 13, 14, 15, 16, 18, 19 |
| 18   | `feature/act-6-task-18-add-deepagents-middleware`                | 11              | 17              | 12, 13, 14, 15, 16, 17, 19 |
| 19   | `feature/act-6-task-19-deliver-remaining-surveyed-surfaces-afte` | 11              | -               | 12, 13, 14, 15, 16, 17, 18 |

Every hard edge points to an earlier numbered task. The graph has no cycle. CQ4, TQ-2-1, TQ-4-1, and conditional feasibility decisions remain explicit gates, not invented task dependencies. Shared-file conflicts require sequencing only the affected edits. They do not make independent tasks wait for each other's full completion.
