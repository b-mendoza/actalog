# ACT-6 - Detailed Task Plan

> Source: docs/ACT-6.md. Re-plan date: 2026-11-08. Decision inputs: iteration 1 in the preserved Decisions Log of docs/ACT-6-tasks.md; /tmp/act6-phase3-iter2-decisions.md and iteration 2 in that log. Iteration 2 takes precedence.

## Ticket Summary

ACT-6 builds event capture, correlated local records, and feedback delivery through one shared integration layer. Survey all 13 named surfaces first, starting with Grok Bot, then correct the conflicting product decisions before implementation. The first release includes the relay, verified installation and removal, CLI audit, local-only startup, Claude Code, and cooperative Grok Bot integration through local MCP. It includes signed releases, published checksums, and install hash pinning, but no Actalog off-machine runtime traffic. Linear is the real platform; this plan uses the user-approved Jira playbook vocabulary and keeps all subtask mapping file-only.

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

The supplied PF2 evidence identifies Grok Bot as https://x.ai/bot, with documentation at https://docs.x.ai/grok-bot. It describes individual-plan limitations and a shared cloud computer for an account's Bots. This planning pass does not claim a new API verification. Task A must record current sources and probes. The supplied CQ1 measurements on macOS arm64 over 200 runs are relay p50 5.7 ms, p95 10.1 ms, direct HTTPS p50 203.6 ms, startup floor 5.8 ms, socket exchange 0.12 ms, and relay-down detection 0.04 ms. These justify investigation; they are not a new latency SLA.

## Assumptions and Constraints

1. ACT-6 is an epic. Current-Subtask Mode is off. Only the snapshot's `## Subtasks` supplies existing-subtask coverage. Ignore the stale GitHub mirror. No platform read or write is needed for this plan.
2. Approved decisions override conflicting snapshot requirements. ACT-6 has no classifier, evaluator, validation product, identity layer, hold/resume, rewrite, or approval UI. ACT-8 owns judging and semantic task assignment. Correlation and fixed deterministic lifecycle rules belong here.
3. Local runtime support is macOS and Linux. Windows and hosted multi-tenant Actalog remain excluded. A local Actalog process on Grok Bot's cloud computer is allowed; an Actalog-hosted service is not. Survey the actual OS there before claiming compatibility.
4. The first release requires Tasks A through K. Tasks L through S remain after that release. All 13 survey rows precede production adapter work. The contract stays provisional until release, even after survey completion. Every pre-release contract change updates its version field and conformance tests in the same change. Task K establishes v1 at the first release.
5. First-release Actalog runtime paths send no off-machine traffic, including telemetry. The Bot's own service traffic is not an Actalog export. There is no remote judge, remote MCP endpoint, or OTLP exporter. Installation consumes locally supplied verified artifacts. Publishing release artifacts is separate from customer runtime traffic.
6. Run one relay per user as that user. Use a 0600 Unix socket in a 0700 directory. Check peer UID at both ends with LOCAL_PEERCRED or SO_PEERCRED. Expose only submit event and get feedback. Open no TCP or UDP listener. Do not reuse the health server `newServer` as the relay.
7. The first hook or MCP process that finds no relay starts it in the background without waiting. A lock file prevents duplicate starts. Redact before appending events to a short private startup spool. Delete the spool after the relay ingests it. The relay stops after an idle period. Add no OS service files or linger. `actalog off` writes its record, stops the relay, then sets persistent off state. Hooks do nothing after that, including after reboot, until `actalog on`. Serialize state transitions so a concurrent hook cannot restart capture during off.
8. Require a session-key argument on every Actalog MCP tool except `actalog_session_start`. That bootstrap returns the key. Missing, unknown, stale, or other-session keys fail with guidance that names the problem, points to bootstrap, and asks the caller to retry. This is correlation, not authentication. No current-directory or most-recent-session guesses are allowed.
9. Claude Code uses one native session ID across its main agent and subagents, with distinct agent IDs inside that session. Inject its session key on every hook event, including `SessionStart` with source `compact`. Grok Bot uses one permanent key per Bot, not per shared computer or account. If its native ID is unavailable, bootstrap with the Bot name and persist that binding. This name claim cannot be proved and is part of the cooperative limit.
10. `actalog_task_start` issues a random, unguessable task ID. The agent never chooses it. It takes trigger type, any visible native chat/run ID, and the verbatim instruction only with prompt-content opt-in. Every action call requires an open task ID. Reject missing, unknown, or closed IDs with fix guidance. ACT-6 applies fixed deterministic rules; ACT-8 owns semantic matching, reused/merged tasks, and later re-segmentation. Clear/resume/fork create linked records when a parent ID exists. Keep late events marked late. Deliver feedback only to live, confirmed bindings. Mark CLI records unbound without real linkage evidence. A retire CLI command revokes keys and records retirement. Keep records under user-controlled retention; retirement does not delete them. Delete only by explicit user choice.
11. Use an owned, versioned record schema with an OTel GenAI name mapping where names match. Metadata is the default. Prompt, command, and file content each need a separate opt-in. Redact before any queue, spool, record, or send. Errors fail open with visible gaps, including record-write failure. Do not claim durable evidence when storage itself fails.
12. Keep hook, relay, MCP, and redaction modules limited to normalization, transport, storage, and the required deterministic correlation rules. Add no judging logic or embedded secrets. Build first; open-source later. Check installed libraries before implementation. Add a library only after maintenance, tests, documentation, license, and runtime review, and only when integration is smaller than the code replaced. Keep backend environment parsing and validation in `config.Load()`. Proposed paths below are not claims that those files exist.

## Cross-Cutting Open Questions

1. **CQ4, deferred: Where will Python and TypeScript packages live, and which framework languages and runtimes will they support?** Resolve before Tasks P, Q, and R. The private frontend is not an SDK distribution location. Do not create package scaffolding before this decision.

## Tasks

### Task A: Survey all integration surfaces, starting with Grok Bot

**Objective:** Establish supported integration paths and their limits before production implementation.

**Relevant requirements and context:** First execution task. Survey all 13 named surfaces. PF2 already selects cooperative Grok Bot coverage; the survey verifies that path rather than reopening its approved exception. The contract remains provisional until K.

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

### Task B: Correct ACT-6 conflicts in product decisions

**Objective:** Remove contradictory guidance before the relay and adapter work starts.

**Relevant requirements and context:** First release. Depends on A. This is the small early docs task required by TC8. K still aligns design and architecture with delivered behavior.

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

### Task C: Separate local startup from telemetry

**Objective:** Let local commands run without telemetry credentials or exporter construction.

**Relevant requirements and context:** First release. Depends on A and B. This isolates the configuration and dispatch work formerly inside the installation task. D and later consumers use this local startup path.

- Traces to: SEC-1, CQ1, TC10, TC11; baseline configuration findings; Comment 5 data minimization.

**Questions to answer before starting:** None at product level. Confirm the baseline's `config.Load()` and `telemetry.New()` observations before changing code.

**Implementation notes:** Keep validation at `config.Load()`. Separate validated local-mode inputs from credentials required by the deployed health/telemetry mode. Add no later environment fallback or raw read. Exercise real CLI dispatch with fake hook/MCP clients and an exporter/network sentinel. Keep local startup, errors, and shutdown out of both PostHog and OTLP construction. Preserve separately deployed health behavior. D, G, H, I, and J must use this path; K owns the complete shipped-entry-point audit.

**Definition of done:**

- [ ] Local-mode dispatch works with `POSTHOG_PROJECT_TOKEN` absent and when set. Neither case constructs or invokes an outbound exporter.
- [ ] No-argument and legacy dispatch paths have an explicit mode boundary. Local callers cannot accidentally enter the network health mode.
- [ ] Configuration tests cover missing/invalid mode-specific values at `config.Load()`. Callers use validated values, not raw environment reads or later defaults.
- [ ] Fake hook/MCP client, startup, error, and shutdown tests prove no off-machine call in this task's paths. No real harness is required to finish C.
- [ ] Backend lint/tests pass, including existing command results and scoped deployed-health regressions. K retains the full first-release runtime audit.

**Likely files / artifacts affected:** Existing `cli/main.go`, `cli/main_test.go`, `cli/internal/config/config.go`, config tests, and telemetry wiring/tests where needed. No frontend or deployed infrastructure rewrite.

### Task D: Build the local capture relay and conformance contract

**Objective:** Provide the shared capture, correlation, and local-record path with standalone conformance tests.

**Relevant requirements and context:** First release. Depends on A, B, and C. Replaces the stale classify/evaluate host from ACT-53. D can finish with conformance fixtures and fake clients; it does not wait for H, I, or J.

- Traces to: subtask ACT-53; Core acceptance; SCOPE-1, ARCH-1, CQ1, CQ2, CQ6, TC1, TC7, TC9, TC11, OSS-1, AUDIT-1.

**Questions to answer before starting:** Review concrete resource and idle/spool limits against A's evidence. Do not invent approved numeric limits. TQ-1-1 is irrelevant because there is no classifier.

**Implementation notes:** Define typed submit-event/get-feedback wire contracts and a provisional version field. Submit capture without waiting for feedback or judging. Bound local sends and all resources. Own lazy start, lock-file singleton, secure socket/spool paths, redaction, ingest, idle stop, and off-state checks. F owns user-facing lifecycle commands; D exposes the deterministic local operations they need. Provide record and correlation operations for bootstrap, random task IDs, explicit bindings, retirement, late events, and retention. H maps these operations to MCP tools. Do not add relay RPCs for task/session control; carry deterministic record events through submit-event. Supply a fake feedback response for base wire tests; H owns full feedback semantics. Redact before any storage. Keep record storage distinct from recovery-result files.

**Definition of done:**

- [ ] Document the provisional two-call protocol and record schema: session key/ID, agent ID, task ID, event/call/parent links, surface, event type, tool, time, data class, redaction record, and feedback ID or explicit absence. Every contract change updates version and conformance together. Do not call it v1 yet.
- [ ] Map matching OTel GenAI names with source/version notes and unmatched fields. Do not claim external schema stability or add OTLP export.
- [ ] Fake clients prove socket 0600, directory 0700, UID checks at both ends on macOS/Linux, unsafe-path rejection, and no network listener.
- [ ] Concurrent fake hook/MCP starts create one relay without waiting. Valid startup events enter only the redacted private spool, ingest once, and leave no spool after successful ingest. Test lock recovery, relay failure during ingest, idle stop, and persistent-off restart prevention. Report bounded-spool failures honestly.
- [ ] Sensitive fixtures prove metadata defaults and separate prompt/command/file opt-ins before queues, spool, records, or sends.
- [ ] Conformance covers temporary destructive shell and file targets, MCP-shaped tools, multi-step exchanges, concurrent sessions, distinct Bots, distinct subagents, deterministic task lifecycle, and fake feedback responses. No real surface or H implementation is needed.
- [ ] Explicit session/task binding tests cover random task issuance, rejection of invalid/closed IDs, parent-linked clear/resume/fork, late-event marking, live-binding-only feedback, unbound CLI fallback, key revocation, and record retention after retirement. Apply no semantic task inference.
- [ ] Relay outage, timeout, invalid wire data, queue/spool exhaustion, and write failure allow client execution to continue and report a gap without export. Backend lint and race-enabled tests pass. No evaluator, identity product, hold/resume, or rewrite exists.

**Likely files / artifacts affected:** Existing CLI/config entry points where needed; proposed relay, protocol, record, correlation, redaction, spool, lock, and conformance modules under `cli/`. K updates architecture references.

### Task E: Add release signing and install integrity checks

**Objective:** Supply signed-artifact production and verification without coupling them to native adapters.

**Relevant requirements and context:** First release. Depends on A and B; use C for any CLI wiring. Split from old installation work under TC10. G consumes this verifier. K signs/verifies the actual complete release artifact set.

- Traces to: Comment 5 and subtask security comments; SEC-1, TC10, TC11; signed releases, published checksums, install hash pinning.

**Questions to answer before starting:** Select a maintained signing tool after checking installed dependencies, license, supported platforms, and offline verification. Review the trust-root handling; do not create custom cryptography.

**Implementation notes:** Produce detached verifiable signatures and checksum artifacts. Verify locally supplied artifacts before installation. Provide installed hash pinning and drift checks for G/F to call. Keep trust material and signing secrets out of source and logs. Doctor diagnoses drift; it is not a trust anchor. Provenance/SBOM, platform-managed installs, auto-updates, and rollback protection remain separately proposed work under SEC-1.

**Definition of done:**

- [ ] The release mechanism signs fixture binaries and produces publishable checksums. Offline verifier tests accept authentic fixtures and reject changed bytes, invalid signatures/checksums, and untrusted signers.
- [ ] Integrity tests establish and compare installed hash pins. Failure returns a clear local diagnostic without executing unverified code or configuring native failure blocking.
- [ ] G can call the verifier and pin operations without terminal-only assumptions. No harness or final adapter build is needed to complete E.
- [ ] Record signing/verification instructions and trust limitations in the appropriate release artifact reference. Tests for the selected tooling and affected backend lint/tests pass.
- [ ] K has an explicit check to sign and verify the real release binaries and publish their checksums. E does not mark those future binaries as already signed.

**Likely files / artifacts affected:** Proposed release-signing/checksum artifacts and integrity module/tests; exact release paths require implementation discovery. Existing CLI code only for scoped integration.

### Task F: Add CLI audit and capture lifecycle commands

**Objective:** Record CLI actions and implement on, off, and retirement with deterministic local state.

**Relevant requirements and context:** First release. Depends on C and D. Split CLI audit from installation under TC10. G uses F's audit path for setup/removal; F tests those records through fake lifecycle operations and need not wait for G.

- Traces to: AUDIT-1, TC7, TC9, TC10, TC11, SEC-1; Comment 5 tamper visibility.

**Questions to answer before starting:** Review the retention control and explicit-delete interface before adding it. Do not choose a retention period for the user or equate retirement with deletion.

**Implementation notes:** Route every CLI client action and failure through local audit, including init, doctor, off, on, removal, and retire. Bind to a hook event only with real supplied evidence; otherwise mark unbound and attribution best effort. Keep the CLI usable when persistent-off is set. Off must attempt its audit record first, stop the relay, then persist off before returning success. Coordinate with D's lock/state so no concurrent client restarts it. On clears the persistent state; the next client starts lazily. Retire revokes the selected session/Bot and task bindings without deleting records. Surface failed writes rather than fabricate an audit result.

**Definition of done:**

- [ ] Fake lifecycle and CLI tests cover every command class, successful/failed actions, best-effort actor attribution, known event linkage, and unbound linkage. Existing CLI results remain valid.
- [ ] Tests prove off record-before-stop-before-persistent-off order, concurrent off/start handling, reboot-equivalent persistence, and on re-enablement. A hook does no capture work while off.
- [ ] A user-run retire command revokes keys and open tasks for the selected Bot/agent. Other Bots on the same computer remain active. Records remain available under user-controlled retention and explicit deletion behavior.
- [ ] Storage failures produce clear diagnostics and honest gaps. No off command claims an unwritten record exists. Backend lint and tests pass without a real harness.
- [ ] I and J own real agent-run CLI correlation checks. K owns the all-command audit review in the complete release. No native check blocks F completion.

**Likely files / artifacts affected:** Existing CLI dispatch/tests; proposed audit, lifecycle, retention, and retirement command code using D's local record operations.

### Task G: Add safe one-time installation and removal

**Objective:** Install and remove verified local integrations without changing launch commands.

**Relevant requirements and context:** First release. Depends on A through F. This task owns per-OS setup/removal and configuration ownership, not release tooling, telemetry separation, or the audit engine. I and J own actual surface registrations and native proofs.

- Traces to: Zero friction acceptance; installation portions of ACT-54 through ACT-57; Comments 1, 4, 5; INST-1, TQ-2-1, TC9, TC10, TC11, SEC-1.

**Questions to answer before starting:** **TQ-2-1, deferred and open:** What exact removal command and default configuration scope should users get? How should init distinguish user/project ownership and report conflicting managed entries? Resolve before G. If ownership is unclear, report it and leave the file unchanged.

**Implementation notes:** Implement install, setup, and removal as callable operations used by `actalog init` and a future desktop app. Do not build that app or a speculative desktop framework. Per-OS implementations may differ. Avoid added friction, including macOS Background Items Added. Install no launchd/systemd service file and enable no linger. Use E for signature/checksum validation, pins, and binary drift; own config-entry manifests and drift detection. Use F for CLI audit and lifecycle. Make configuration replacement atomic and preserve unrelated entries and user edits. Use representative fake hook and MCP registrations now; add actual adapters in I/J. Do not enable native failure blocking.

**Definition of done:**

- [ ] Fake hook/MCP client setup/removal tests pass on supported OS paths. Repeated setup/removal is safe; invalid input, ownership conflicts, and interrupted writes preserve a valid prior config. Removing one integration preserves others.
- [ ] Verification runs before installation. Bad signatures/checksums reject install; installed bytes get a hash pin. Locally supplied artifacts require no customer network call.
- [ ] Callable operations have no terminal-only assumption. Per-OS tests show no OS service files, linger, or macOS Background Items registration. Real OS/user-experience checks remain in I/J/K.
- [ ] Fake registrations prove binary/config drift diagnostics and audit-gap reporting where possible. Doctor identifies the problem without claiming same-UID tamper prevention.
- [ ] Init/removal invoke F audit operations and preserve retained records and unrelated user data. Relay startup stays lazy; setup does not install a persistent service.
- [ ] Backend lint/tests pass. Completion requires only conformance, fake clients, and installer fixtures; actual Claude Code/Grok Bot registration and launch checks belong to J/I and K.

**Likely files / artifacts affected:** Existing CLI entry points; proposed installer/remover, config ownership manifest, atomic update, and doctor tests. No OS service definitions or desktop app.

### Task H: Add bounded local feedback delivery and MCP pull

**Objective:** Provide feedback and explicit MCP correlation with independent client tests.

**Relevant requirements and context:** First release. Depends on D, F, and G. Includes the local MCP server and shared skill bundle. This is not ACT-61. H can finish without real Claude Code or Grok Bot.

- Traces to: FB-1, SEC-1, CQ2, CQ7, ARCH-1, OSS-1, BLOCK-1, TC1, TC7, TC11, TQ-4-1; ACT-53 and Comment 4.

**Questions to answer before starting:** **TQ-4-1, deferred and open:** Review numeric text/score bounds, expiry, capacity, and wait limits before feedback implementation. Use A's channel evidence. These numeric limits are not approved yet.

**Implementation notes:** Use fixed scores, finding codes, and short bounded text rendered by local templates. Never execute feedback as code, approve actions, alter tool input, or change permissions. Own the per-session feedback store, delivery results, bounded waits, MCP tool schemas, and shared skills. `actalog_session_start` is the only session-key exemption. Other tools require the key, including `actalog_task_start`. Every action call additionally requires an open Actalog-issued task ID. H maps D's deterministic lifecycle to tool calls over the two-call relay contract; it adds no relay RPC. A local test producer seeds feedback through test support. I supplies the Bot-specific cooperative skill and J maps real hooks.

**Definition of done:**

- [ ] A local producer's message reaches a fake next-hook client and fake MCP client, not only a store read. Configured synchronous waits honor their deadline and fail open. Late feedback keeps its session/event link.
- [ ] Tool schemas and fake calls enforce the session key on every tool except bootstrap. Missing, unknown, stale, and other-session keys fail with a specific error, bootstrap guidance, and a retry instruction. Keys are never described as authentication.
- [ ] `actalog_task_start` returns random unguessable IDs from D. Tests cover chat/routine/webhook/X-tag/email trigger data, optional native run IDs, and verbatim instructions only with opt-in. Action calls reject missing/unknown/closed task IDs with guidance. No semantic task assignment occurs.
- [ ] Reject malformed, over-limit, foreign-session, stale, and duplicate feedback. Record every sent normalized event and injected feedback item in a user-readable local record. A retired or unconfirmed binding cannot receive feedback.
- [ ] A local fixture tests one-pending-event block with session/event binding, expiry, and stale/foreign/replay rejection. No classifier chooses blocks. No hold/resume or rewrite is added.
- [ ] Shared MCP/skill assets install/remove through G's callable operations using fake registrations. Failure, restart, concurrency, and Bot-isolation tests do not mix feedback or retry tools. Backend lint/tests and selected MCP runtime checks pass.
- [ ] Any contract change updates version and conformance together. I/J own real agent feedback delivery; K owns release verification. No real surface is needed to complete H.

**Likely files / artifacts affected:** Proposed feedback store, renderer, MCP server, shared skill bundle, test producer, and conformance tests under `cli/` or the approved runtime package; G registration interface.

### Task I: Integrate Grok Bot through the shared interface

**Objective:** Deliver the approved cooperative Grok Bot capture and feedback path.

**Relevant requirements and context:** First release. Depends on A through H. PF2 explicitly permits self-reported coverage. The local MCP server runs as a command on the Bot's cloud computer. No Actalog-hosted service, remote MCP endpoint, or deferred proxy is required.

- Traces to: PF1, PF2, SURF-1, ARCH-1, FB-1, CQ3, TC7, TC9, TC11, AUDIT-1, SEC-1, INST-1.

**Questions to answer before starting:** Use A's exact supported command/skill path and OS evidence. If that path is unavailable, stop for a scope decision; do not silently add a hosted endpoint.

**Implementation notes:** Add the Bot-specific skill to call MCP before and after high-impact actions, start tasks with the trigger/native run data it can see, and consume returned feedback in the same turn. Never claim a skill enforces calls. Persist one permanent key per Bot; do not use the shared computer/account as the session. Prefer a native Bot ID. If absent, use bootstrap with the Bot name and disclose its unprovable claim. Different Bots must not receive each other's feedback. Use a local producer and safe temporary action targets. Preserve normal Bot entry points such as chat, routine, webhook, X tag, and email where A verifies them. Verify independent trigger evidence for an Actalog-started routine separately from action self-report.

**Definition of done:**

- [ ] On the real Bot computer, install the MCP command and cooperative skill, run the normal workflow, and remove them cleanly without unrelated configuration loss. Setup/removal uses G and passes actual signature/checksum/pin checks.
- [ ] A real reported high-impact action produces correlated before/after records and receives producer feedback in the same turn. Test cooperative user exchanges and multiple steps with required opt-ins. State which baseline next-hook/synchronous channels do not exist; do not claim automatic next-answer injection.
- [ ] Deliberately skip an MCP report and show that Actalog receives no action event. Acceptance and user docs explicitly say the Bot reports on itself and skipped actions are invisible. No claim of complete independent prompt/reply/tool coverage or enforced native block is allowed.
- [ ] Real calls prove per-Bot key persistence/isolation, bootstrap fallback, random open task IDs, invalid-key/task error-and-retry guidance, retirement, and retained records. Use A's Actalog-started routine-webhook probe evidence to check pre-issued task linkage separately from self-report. Do not ship an outbound webhook integration in this local-only release.
- [ ] Test MCP pull, bounded feedback, late/stale/foreign feedback, restart/spool/idle behavior, and off/on using this real integration. Exercise one-event block only where A proves a supported mechanism; otherwise record it as unavailable, not enforced by a skill.
- [ ] Agent-run CLI records correlate only with real evidence; otherwise they are unbound. Include init, doctor, off, removal, and failure cases where callable. Record best-effort attribution and actual gaps.
- [ ] Real startup, capture, MCP, errors, shutdown, and removal send no off-machine Actalog traffic with the telemetry token absent or set. Failures leave the Bot free to continue. Run common conformance and selected runtime/native checks. K reviews the full release evidence.

**Likely files / artifacts affected:** Proposed Grok Bot cooperative skill/adapter, actual MCP-command registration through G, native integration tests, and compatibility evidence. No hosted service or marketplace integration.

### Task J: Integrate Claude Code native hooks

**Objective:** Provide complete Claude Code capture and feedback through the shared local path.

**Relevant requirements and context:** First release. Depends on A through H. Uses the same normalized interface as Grok Bot, not a Claude-Code-specific `mcp_tool` architecture. J owns real native proofs moved out of the old relay/install/feedback tasks.

- Traces to: subtask ACT-54; native-hook and zero-friction requirements; PF1, ARCH-1, FB-1, BLOCK-1, AUDIT-1, TC2, TC7, TC9, TC11, INST-1.

**Questions to answer before starting:** Use A's verified events and fields for capture, next-hook feedback, and configured synchronous feedback. Do not infer fields from the old matrix.

**Implementation notes:** Register the small Go binary through G. Preserve native permissions and unrelated hooks. Inject the session key on every event, including `SessionStart` source `compact`. Share the native session ID across main/subagents and retain distinct agent IDs. Use real native IDs for clear/resume/fork parent links where available. Keep the key as correlation only. Measure the context cost of repeated injection against a stated baseline; report bytes/tokens and accumulation through representative sessions, including compaction. Do not silently reduce injection frequency to improve measurements. Treat a local event-bound block as a mechanism, not a judge decision.

**Definition of done:**

- [ ] Real install, unchanged `claude` launch, and clean removal pass on supported OS/version combinations without a wrapper, unrelated configuration loss, service files, or macOS Background Items registration.
- [ ] Every agreed event path passes native/common conformance: safe destructive shell, file write/delete, MCP calls, and multi-step user exchanges. Include `rm -rf` on a disposable tree or `git push --force` to a disposable local bare repository, never valuable data or a remote repository. No uncovered required path is accepted as complete.
- [ ] The local producer's message reaches the agent at the next supported hook. Configured synchronous waits, MCP pull, and delayed feedback work with correct session/event binding. A one-event block affects only that pending event; native permissions remain in force. No auto-approval or tool-input rewrite occurs.
- [ ] Every hook re-injects the required key, including post-compaction `SessionStart`. Main/subagent IDs and concurrent sessions remain separate as specified. Real invalid session/task calls get fix guidance. Clear/resume/fork, late events, and live-binding-only feedback match D/H.
- [ ] Measure and record per-event and cumulative context cost, including compact/restart cases. Report regression concerns against A's baseline; no new unapproved latency or token SLA is implied.
- [ ] Agent-run CLI commands produce linked hook and CLI records only when evidence exists. Otherwise mark them unbound. Test init, doctor, off/on, removal, retirement, retained records, and best-effort attribution.
- [ ] Real missing-executable, relay outage, timeout, malformed feedback, write failure, startup-spool, idle-stop, concurrent-start, and persistent-off cases continue agent execution and expose honest gaps.
- [ ] Real first-release entry points make no off-machine Actalog call with the telemetry token absent or set. Verify installed signature/checksum/hash pins and binary/config drift warnings. Backend lint/tests and supported-version native checks pass. K reviews release-wide evidence.

**Likely files / artifacts affected:** Proposed Claude Code adapter/native tests under `cli/`, actual G registrations, D/H fixtures, and native settings in isolated test homes only.

### Task K: Align design and architecture with the delivered model

**Objective:** Align canonical references and close the first-release evidence gate.

**Relevant requirements and context:** First release. Depends on A through J. K verifies the actual complete release, including checks moved from the old core/install/feedback tasks. Later adapters update their own references; they do not delay this gate. B has already corrected only the conflicting product decisions.

- Traces to: Docs acceptance; ACT-53 documentation; ACT-54 through ACT-61 documentation portions; PF1, PF2, ARCH-1, SCOPE-1, SEC-1, TC1, TC7, TC8, TC9, TC11, INST-1.

**Questions to answer before starting:** Which claims have actual conformance/native evidence? An unproved required claim blocks release. The explicit PF2 cooperative limit is not an unproved claim of complete coverage.

**Implementation notes:** Update `docs/design.md#interception`, `docs/architecture.md`, and `cli/docs/architecture.md` against delivered paths. Distinguish native Claude coverage from self-reported Grok coverage. Document lazy lifecycle, local-only startup, explicit session/task rules, retirement/retention, bounded feedback, permissions, and same-user tampering limits. Review every row of the completion trace table below. Assemble actual signed binaries/checksums through E and test installation through G. Freeze the shared contract as v1 only at the first release. Keep command/environment inventories in manifests and schemas. Do not implement deployment, judge transport, desktop software, or future adapters in this task.

**Definition of done:**

- [ ] Design and architecture match the delivered core/adapters and no longer prescribe a required alternate launch command. The CLI architecture links real implementation paths and does not label the health HTTP server as the relay.
- [ ] Documentation covers tested setup/removal, doctor, off/on, lazy lock/spool/idle behavior, privacy opt-ins, session-key/bootstrap/task rules, per-Bot limits, retirement/retention, feedback, one-event block limits, fail-open gaps, and all deferred integrations.
- [ ] Grok acceptance and docs explicitly state cooperative self-report and skipped-call invisibility. State the cloud-computer command placement and no hosted Actalog service. Do not relabel unavailable native channels as supported.
- [ ] Review all original-check trace rows. A through H have independent completion evidence; I/J supply every applicable native check. Require complete Claude Code coverage and the explicit cooperative Grok contract, not blanket full Grok coverage.
- [ ] Build/sign the actual first-release binaries through E. Publish verifiable signatures and checksums, verify offline install and hash pinning through G, and test actual binary/config drift warnings. Keep provenance/SBOM and auto-update claims out of release acceptance.
- [ ] Check every shipped local entry point, including defaults, hook, relay, CLI, MCP, startup, errors, and shutdown, with the telemetry token absent and set. Require no Actalog off-machine send and no exporter construction. Preserve scoped health-service regression evidence.
- [ ] Review actual per-OS setup/removal and no-friction evidence, including no macOS Background Items Added notice and no service files/linger. Review all-command audit, retained records, persistent off after restart, and on/retire behavior.
- [ ] Both PF1 scenarios have safe native/cooperative evidence and local producer feedback reaches the agent. Run the combined conformance suite and affected runtime checks. Establish v1 at release only after all evidence passes; earlier contract changes have matching version/test updates.
- [ ] B's scoped product correction remains consistent. Future identity, recovery, and other unrejected goals remain intact. Document the ACT-8 first-remote-call mTLS/pinned-server/known-release trust gate as future work, not an implemented feature.

**Likely files / artifacts affected:** Existing `docs/design.md`, `docs/architecture.md`, `cli/docs/architecture.md`; implementation-owned compatibility, protocol, release, and evidence references. B owns `docs/product-decisions.md`; K checks it rather than broadening its edit scope.

### Task L: Integrate the OpenCode plugin

**Objective:** Add full OpenCode integration after the first release.

**Relevant requirements and context:** Deferred beyond first release. Depends on A's survey and completed K milestone, with D/G/H/F outputs available. Complete coverage is required; PF2's exception applies only to Grok Bot.

- Traces to: subtask ACT-57; Harness matrix and Zero friction; SURF-1, ARCH-1, FB-1, BLOCK-1, TC7.

**Questions to answer before starting:** Confirm current plugin lifecycle/event APIs and supported runtime libraries against A's evidence.

**Implementation notes:** Keep the plugin thin. Translate verified events into D/H contracts. Use G callable setup/removal and F audit. Preserve native permissions, normal launch, and unrelated configuration. Apply explicit native session/agent binding, MCP session/task requirements, retirement, and late-event rules. Local fixtures supply feedback; remote delivery waits for the ACT-8 security boundary.

**Definition of done:**

- [ ] Complete capture, feedback, supported event-bound block, correlation, installation, and removal pass against verified native behavior. Reject partial required coverage.
- [ ] Common/native conformance covers normal launch/removal, fail-open gaps, CLI-to-hook audit correlation, explicit session/task errors, retirement, and late-event isolation. No hold/resume, rewrite, evaluator, or approval product is added.
- [ ] Backend lint/tests and selected plugin-runtime checks pass. Record supported-version evidence and update compatibility references.

**Likely files / artifacts affected:** Proposed OpenCode plugin package, native tests, G registration, shared fixtures, and compatibility evidence. Package location follows runtime review.

### Task M: Integrate Codex native hooks and trust setup

**Objective:** Add full Codex integration after the first release.

**Relevant requirements and context:** Deferred beyond first release. Depends on A and completed K, with D/G/H/F available.

- Traces to: subtask ACT-56; Harness matrix and Zero friction; SURF-1, ARCH-1, FB-1, BLOCK-1, TC7.

**Questions to answer before starting:** Verify actual hooks, trust review, configuration formats, and feedback fields. Do not treat snapshot paths as current facts.

**Implementation notes:** Translate verified events through D/H. Install through G with native trust steps intact. Preserve permissions, arguments, launch, and unrelated config. Use F audit and explicit native correlation; never guess a session. Require MCP session/task bindings as applicable. No local judging or remote transport belongs here.

**Definition of done:**

- [ ] Complete native capture, feedback, supported event-bound block, correlation, trust setup, and clean removal pass without an alternate launch.
- [ ] Common/native tests cover failure gaps, CLI linkage or explicit unbound status, key/task errors, retirement, late events, and no permission/input changes. No partial required coverage is accepted.
- [ ] Backend lint/tests and selected adapter checks pass, with supported-version evidence and updated compatibility references.

**Likely files / artifacts affected:** Proposed Codex adapter and native tests, G registration, shared fixtures, and compatibility evidence. Runtime and package location require review.

### Task N: Integrate Cursor native hooks

**Objective:** Add full Cursor integration after the first release.

**Relevant requirements and context:** Deferred beyond first release. Depends on A and completed K, with D/G/H/F available.

- Traces to: subtask ACT-55; Harness matrix and Zero friction; SURF-1, ARCH-1, FB-1, BLOCK-1, TC7.

**Questions to answer before starting:** Check overlap among generic, shell, and MCP events. Define one correlated event per native action without dropping coverage.

**Implementation notes:** Translate verified events through D/H and remove duplicate observations, not actual actions. Use G setup/removal and F audit. Preserve normal launch, permissions, and unrelated config. Apply explicit session/agent/task linkage and unbound fallback without semantic inference.

**Definition of done:**

- [ ] Complete native capture, feedback, supported one-event block, correlation, setup, and removal pass. Overlapping hooks neither duplicate records nor drop required events.
- [ ] Common/native tests cover fail-open gaps, CLI audit linkage, key/task errors, retirement, late events, and unchanged permissions/arguments. Reject partial required coverage.
- [ ] Backend lint/tests and selected adapter checks pass, with supported-version evidence and compatibility updates. No hold/resume, rewrite, evaluator, or approval UI is added.

**Likely files / artifacts affected:** Proposed Cursor adapter/native tests, G registration, shared fixtures, and compatibility evidence. Runtime and package location require review.

### Task O: Add the optional MCP proxy adapter

**Objective:** Provide a proxy only if the survey identifies a no-hook surface that needs it.

**Relevant requirements and context:** ACT-61 remains conditional and after the first release. Depends on A and completed K. H's required local MCP server and I's command integration do not imply a proxy requirement.

- Traces to: subtask ACT-61; optional MCP acceptance; CQ7, SURF-1, SEC-1, OSS-1, TC7.

**Questions to answer before starting:** Which named surface requires the proxy? Can it meet complete coverage? Which upstream transport and removal contract apply? Without a demonstrated need, record exclusion rather than implement.

**Implementation notes:** Review maintained MCP SDKs and transport compatibility. Keep the proxy thin, through D/H. Preserve native authorization, upstream errors, cancellation, and hook/proxy correlation. Require explicit session and open task binding for Actalog calls. Do not add a judge, identity product, or remote transport.

**Definition of done:**

- [ ] Record a survey-backed need or explicit exclusion from ACT-6. Exclusion is not implementation.
- [ ] If needed, real discovery/tool calls pass relevant conformance without duplicate records or tool dispatch. Test cancellation, supported single-event blocks, key/task errors, late events, and fail-open gaps.
- [ ] Setup/removal preserves settings and unrelated servers. Documentation calls the proxy optional and does not replace native adapters.
- [ ] Selected runtime checks pass. No hold/resume, permission approval, tool-input rewrite, or evaluator is introduced.

**Likely files / artifacts affected:** Proposed proxy module/native tests only after the gate; compatibility and canonical references. SDK selection remains pending.

### Task P: Add Python and TypeScript tool wrappers

**Objective:** Give custom agents in both languages the shared capture and feedback path.

**Relevant requirements and context:** Deferred beyond first release. Depends on A and completed K. CQ4 blocks package work. Q may reuse P clients only when the contract matches.

- Traces to: subtask ACT-60; P1 matrix and Zero friction; SURF-1, SCOPE-1, FB-1, TC3, TC7, OSS-1.

**Questions to answer before starting:** Resolve CQ4. Agree on synchronous and asynchronous wrapper/executor contracts for both languages from A's custom-agent evidence.

**Implementation notes:** Use concrete typed contracts and reviewed libraries. Keep configuration explicit and validated, with no adapter raw environment reads. Preserve tool arguments/results, permissions, and normal process launch. Use D/H/F for capture, feedback, audit, and deterministic correlation. There is no HITL, checkpoint hold/resume, evaluator, or rewrite product.

**Definition of done:**

- [ ] Both languages meet minimal setup/removal and unchanged launch requirements.
- [ ] Real handler tests pass full capture, correlated sessions/tasks, local feedback, supported one-event block, failure, cancellation, and gap cases. Unsupported required paths prevent completion.
- [ ] Callbacks/replay never execute a tool twice due to transport retry. Do not retry a tool with an uncertain outcome. Validate explicit keys/tasks and late/retired records.
- [ ] Packages declare and pass lint, type, and test checks with supported-runtime evidence and compatibility updates.

**Likely files / artifacts affected:** Proposed SDK packages, typed clients, manifests, examples, and tests at CQ4-approved locations. No frontend SDK placement is assumed.

### Task Q: Add LangGraph and LangChain middleware

**Objective:** Give LangGraph and LangChain the shared capture and feedback path.

**Relevant requirements and context:** Deferred beyond first release. Depends on A and completed K. CQ4 blocks package work. P is a soft prerequisite only if a reviewed client contract fits; R reuse is also conditional.

- Traces to: subtask ACT-58; P1 matrix and Zero friction; SURF-1, SCOPE-1, FB-1, TC3, TC7, OSS-1.

**Questions to answer before starting:** Resolve CQ4. Which verified middleware and low-level graph-executor paths cover each framework's required events with minimal setup?

**Implementation notes:** Prove both a LangChain middleware list entry and the agreed low-level LangGraph tool-executor path. Do not redesign graphs. Use reviewed libraries, validated configuration, and D/H deterministic session/task contracts. Preserve permissions, arguments, results, and launch. Do not add raw environment reads, HITL, checkpoint holds, judging, or rewrite behavior.

**Definition of done:**

- [ ] Both frameworks meet agreed one-import/one-entry setup and clean removal without graph redesign or launch changes.
- [ ] Real handler tests pass all required capture, explicit correlation, local feedback, supported one-event block, failure/cancellation, retirement, and gap cases. Unsupported required paths prevent completion.
- [ ] Callback/replay does not repeat tools because of transport retry or uncertain outcomes.
- [ ] Approved packages pass their lint/type/test checks with supported-runtime evidence and updated compatibility references.

**Likely files / artifacts affected:** Proposed framework packages, typed clients, manifests, examples, and tests at CQ4-approved locations.

### Task R: Add DeepAgents middleware

**Objective:** Give DeepAgents the shared capture and feedback path.

**Relevant requirements and context:** Deferred beyond first release. Depends on A and completed K. CQ4 blocks package work. Q is a soft prerequisite only where middleware contracts match.

- Traces to: subtask ACT-59; P1 matrix and Zero friction; SURF-1, SCOPE-1, FB-1, TC3, TC7, OSS-1.

**Questions to answer before starting:** Resolve CQ4. Which generated and delegated tool paths need separate evidence beyond Q's middleware coverage?

**Implementation notes:** Reuse Q only after contract review. Do not change framework internals. Preserve tool behavior, permissions, launch, and validated configuration. Use explicit native/child-agent bindings and D/H session/task rules, not semantic task inference. No raw environment reads, HITL, checkpoint holds, evaluator, or rewrite product.

**Definition of done:**

- [ ] Minimal middleware setup/removal leaves DeepAgents internals and normal launch unchanged.
- [ ] Generated and delegated tools pass complete real-handler capture, correlation, feedback, supported block, failure/cancellation, retirement, and gap tests. Reject unsupported required coverage.
- [ ] Callbacks/replay do not repeat a tool because of transport retry or an uncertain outcome.
- [ ] Approved packages pass lint/type/test checks with supported-runtime evidence and compatibility updates.

**Likely files / artifacts affected:** Proposed DeepAgents package, approved client reuse, manifests, examples, and tests at CQ4-approved locations.

### Task S: Deliver remaining surveyed surfaces after the first release

**Objective:** Prepare separate complete integrations for the remaining feasible ADEs and assistants.

**Relevant requirements and context:** Deferred beyond first release. Covers T3 Code, Orca, Warp, Claude Cowork, ChatGPT Desktop App, Claude Desktop App, Instinct, and Muse. Depends on A and completed K. This is a conditional breakdown package, not a combined implementation task.

- Traces to: SURF-1, ARCH-1, PF1, FB-1, CQ3, TC7, SEC-1.

**Questions to answer before starting:** Which rows have feasible complete APIs? Decide unsupported rows explicitly. PF2 does not authorize new cooperative exceptions for other surfaces.

**Implementation notes:** Give each approved feasible integration a separate proposed subtask before implementation. Use D/H, G, and F contracts. If a row needs the later proxy, O becomes a hard gate for that implementation only, not for this breakdown. Do not create speculative implementation subtasks for unknown APIs. No platform mutation is authorized by this plan.

**Definition of done:**

- [ ] Every named row has a scheduled, blocked, or excluded disposition with evidence and a reason.
- [ ] Every feasible row has a separate proposed subtask covering native capture, feedback, supported event-bound block, setup/removal, explicit session/task/CLI correlation, retirement, privacy, and complete coverage.
- [ ] Each proposal requires native/common conformance, normal-workflow checks, fail-open gaps, no uncertain-outcome retry, runtime checks, and compatibility updates before its adapter can be called complete.
- [ ] Remote sending remains gated by the separately reviewed ACT-8 boundary. This planning package does not claim that future adapters are already implemented.

**Likely files / artifacts affected:** Proposed per-surface specifications and compatibility dispositions. Future approved adapter packages/tests/registrations are outputs of those separate tasks, not of this breakdown.

## Notes

### Decision precedence and artifact preservation

Both decision iterations govern this plan, including deferred questions. Iteration 2 overrides iteration 1 where they conflict. The old classify/evaluate, mandatory hold/deny, local classification-log, wrapper-launch, and identity requirements are superseded, not silently omitted. BLOCK-1 retains a one-event block mechanism but failures fail open. The final plan's old inline annotations and validation text are historical, not evidence that the new plan is implemented.

This dispatch writes only `docs/ACT-6-stage-1-detailed.md`. It leaves the final plan and Decisions Log untouched. The existing log from `## Decisions Log` to EOF has 15745 bytes and SHA256 `073ab66dd03bc987e5a4be70a1754fcc1f765aefc91c7ea01fcbf0ba84f2e951`. No source, package, configuration, version-control, tracker, deployment, or downstream validation mutation occurs here. PLAN PASS means this producer completed, not that independent stage or task validation passed.

### Task boundaries, order, and count

There are 19 tasks. The normal 4-15 target is exceeded to keep three previously mixed work streams independently completable and to add the required early product correction. TC10 is addressed by splitting old installation Task 3 into E release integrity, F CLI audit/lifecycle, G setup/removal, and C local startup/telemetry. Keep setup and removal together in G because they share the same ownership manifest, atomic-config rules, and rollback tests. Splitting them would hide the inverse-operation contract rather than create a useful independent result.

Recommended order is A, B, C, D, E, F, G, H, then I/J, then K. E's release tooling can run after B, with C needed only for CLI wiring. F depends on C/D. G consumes C/D/E/F. H consumes D/F/G. I and J can run in parallel after H, but sequence shared registration, schema, and fixture edits. K requires every first-release output and both integration evidence sets. D/G/H use only their own conformance and fake hook/MCP clients for completion. No task waits for a later native adapter to be marked done. K checks the assembled release rather than retroactively completing upstream tasks.

All L-S work waits for A and K. Prefer P before Q before R when reuse fits; those are soft dependencies until a concrete matching contract requires them. O remains conditional. S starts with a breakdown only. A resulting proxy-dependent integration waits for O.

D owns capture wire/schema, deterministic records, redaction, lock/spool, and relay lifecycle operations. F owns CLI audit and user lifecycle commands. E owns signing/verifying/pinning mechanisms. G owns callable setup/removal, configuration manifests, and config drift. H owns feedback semantics and MCP/skill contracts. I/J own actual surface registrations and real behavior. K owns release artifact verification, v1, and canonical delivery claims. Changes to the provisional contract require a version and conformance update in the same change, including changes introduced by I/J.

### Stable task identities

Stage 2 owns final numbering and branch generation. Preserve a prior branch only if final number, title, prefix, and mode are unchanged. A retains old final Task 1's title and expected position. D corresponds to old Task 2; G to old Task 3; H to old Task 4; I to old Task 5; J to old Task 6; K to old Task 7; L/M/N/O/P/Q/R/S to old Tasks 8-15. B/C/E/F are new split or early tasks. Their insertion can change later numbers; do not preserve an invalid branch merely to keep old text. Use the current final plan, not its older branch-reconciliation history, as the baseline.

### Subtask coverage

| Existing subtask                          | Planned owner                                   | Release disposition                                                                                                                |
| ----------------------------------------- | ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| ACT-53, Core host API + conformance suite | D capture/correlation; H feedback; K references | First release. Supersede classify/evaluate/hold/rewrite with capture, records, deterministic correlation, and feedback.            |
| ACT-54, Claude Code                       | J; G setup/removal, E integrity, F audit        | First release with complete native coverage.                                                                                       |
| ACT-55, Cursor                            | N; shared G/E/F services                        | After A and first release.                                                                                                         |
| ACT-56, Codex                             | M; shared G/E/F services                        | After A and first release.                                                                                                         |
| ACT-57, OpenCode                          | L; shared G/E/F services                        | After A and first release.                                                                                                         |
| ACT-58, LangGraph/LangChain               | Q                                               | Later P1; CQ4 remains open.                                                                                                        |
| ACT-59, DeepAgents                        | R                                               | Later P1; CQ4 remains open.                                                                                                        |
| ACT-60, Python/TypeScript wrappers        | P                                               | Later P1; both languages retained; CQ4 open.                                                                                       |
| ACT-61, optional MCP proxy                | O                                               | Later and conditional on a survey-backed no-hook need. Otherwise explicitly exclude and propose separate work. Not H's MCP server. |

A/B/C/E/F/G/H/I/K have no exact standalone subtask in the snapshot. Keep this mapping file-only. Reconcile H with ACT-53 if subtask creation is later authorized. S prepares separate proposed scopes only for feasible remaining integrations. No subtask creation is authorized here.

### Required survey matrix

This is a work inventory, not a completed survey. A must fill each row with sources, versions, probes, exact fields, normal workflow, correlation, attribution, privacy, escalation, and limits.

| Order | Surface             | Capture                                               | Feedback                                              | One-event block                                  | Setup/removal                 | Coverage disposition                                                 | Delivery owner   |
| ----- | ------------------- | ----------------------------------------------------- | ----------------------------------------------------- | ------------------------------------------------ | ----------------------------- | -------------------------------------------------------------------- | ---------------- |
| 1     | Grok Bot            | Probe self-report and independent evidence separately | Probe same-turn MCP; mark unavailable native channels | Verify applicability; no skill enforcement claim | Local command on Bot computer | Approved cooperative exception, not complete independent observation | I, first release |
| 2     | Claude Code         | Pending A                                             | Pending A                                             | Pending A                                        | Pending A                     | Complete agreed native coverage required                             | J, first release |
| 3     | Cursor              | Pending A                                             | Pending A                                             | Pending A                                        | Pending A                     | Pending A                                                            | N, later         |
| 4     | Codex               | Pending A                                             | Pending A                                             | Pending A                                        | Pending A                     | Pending A                                                            | M, later         |
| 5     | OpenCode            | Pending A                                             | Pending A                                             | Pending A                                        | Pending A                     | Pending A                                                            | L, later         |
| 6     | T3 Code             | Pending A                                             | Pending A                                             | Pending A                                        | Pending A                     | Pending A                                                            | S, later         |
| 7     | Orca                | Pending A                                             | Pending A                                             | Pending A                                        | Pending A                     | Pending A                                                            | S, later         |
| 8     | Warp                | Pending A                                             | Pending A                                             | Pending A                                        | Pending A                     | Pending A                                                            | S, later         |
| 9     | Claude Cowork       | Pending A                                             | Pending A                                             | Pending A                                        | Pending A                     | Pending A                                                            | S, later         |
| 10    | ChatGPT Desktop App | Pending A                                             | Pending A                                             | Pending A                                        | Pending A                     | Pending A                                                            | S, later         |
| 11    | Claude Desktop App  | Pending A                                             | Pending A                                             | Pending A                                        | Pending A                     | Pending A                                                            | S, later         |
| 12    | Instinct            | Pending A                                             | Pending A                                             | Pending A                                        | Pending A                     | Pending A                                                            | S, later         |
| 13    | Muse                | Pending A                                             | Pending A                                             | Pending A                                        | Pending A                     | Pending A                                                            | S, later         |

### Original completion-check inventory and new owners

Baseline is the current final plan before this re-plan: Task 2 has seven checkboxes, Task 3 has seven, and Task 4 has six. The old Stage 1 equivalents are A, B, and N. Rows below inventory all 20, including every compound check. New owners are final evidence owners, not just start prerequisites. Real-surface checks belong only to I, J, or K. D/G/H completion requires no real surface. Explicit supersessions are retained as dispositions rather than dropped checks.

| Original check | Original required evidence                                                                                                                                           | New independent owner and test                                                                                | New real-surface/release owner or supersession                                                                                                                                |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2.1 / A.1      | Version two-call protocol and schema with session, surface, event, tool, time, data class, redaction, feedback ID/absence                                            | D wire/schema conformance, including TC7 fields and provisional versions                                      | K establishes v1 at release under TC1; I/J update version/tests if their integration changes it.                                                                              |
| 2.2 / A.2      | OTel GenAI mapping, source/version notes, unmatched fields; no exporter/stable-schema claim                                                                          | D mapping review and fixtures                                                                                 | K verifies docs do not imply external stability or OTLP implementation.                                                                                                       |
| 2.3 / A.3      | User relay, 0600 socket, 0700 directory, both-end UID checks on macOS/Linux; unsafe/foreign rejection; no network listener                                           | D fake clients and OS conformance                                                                             | I/J run actual local integration paths; K checks delivered platform claims.                                                                                                   |
| 2.4 / A.4      | Redact before queues/logs/sends; metadata default; separate prompt, command, file opt-ins                                                                            | D sensitive fixtures, including startup spool                                                                 | I/J real event payload tests; K runtime privacy audit.                                                                                                                        |
| 2.5 / A.5      | Destructive shell, file write/delete, MCP-shaped tools, multi-step exchanges, concurrent correlation, feedback cases from old Task 4                                 | D base capture/correlation fixtures; H full feedback fixtures. D uses fake feedback and does not depend on H. | J real complete suite; I cooperative action/exchange suite with skipped-call limit; K both PF1 scenarios.                                                                     |
| 2.6 / A.6      | Relay unavailable, timeout, invalid wire, full queue, write failure: continue, report gap, no export, no fabricated completeness                                     | D fake hook/MCP failure fixtures                                                                              | I/J actual supported failures; K no-export and honest-gap review.                                                                                                             |
| 2.7 / A.7      | No evaluator/classifier/identity/hold/resume/rewrite; backend lint and race tests                                                                                    | D source boundary and affected runtime checks                                                                 | K checks assembled release boundary; H/I/J run their own changed-runtime checks.                                                                                              |
| 3.1 / B.1      | Signed release binaries, published checksums, reject invalid signature/checksum, pin hash, offline installation                                                      | E signing/verifier/pin fixtures; G installer invocation tests                                                 | K signs/verifies actual release set and checks publication/offline install; I/J use verified native installs.                                                                 |
| 3.2 / B.2      | Repeatable init/removal, invalid/ownership conflicts unchanged, interrupted writes preserve prior config, remove one without affecting others                        | G fake registration and atomic-update fixtures                                                                | I/J real setup/removal and unrelated-config preservation; K supported-OS review.                                                                                              |
| 3.3 / B.3      | Init starts service; concurrent singleton; off records before stop; uninstall retains audit and unrelated data                                                       | D singleton/lazy start; F ordered off state; G removal retention fixtures                                     | TC9 supersedes init-started OS service with lazy start, lock, private spool, idle stop, persistent off/on. I/J prove real behavior; K checks no service/linger and retention. |
| 3.4 / B.4      | Audit every CLI action/failure, init/doctor/off/uninstall; correlate agent CLI with hook; best-effort/unknown actor                                                  | F CLI and fake lifecycle audit; G actual setup/removal calls                                                  | I/J real event-linked CLI or explicit unbound results; K all-command audit review, including on/retire.                                                                       |
| 3.5 / B.5      | Binary/config drift warns locally and reports gaps where possible; same-user limit stated                                                                            | E binary integrity; G config manifest/doctor fixtures; F diagnostic audit                                     | I/J real drift cases; K final warnings and same-UID-limit documentation.                                                                                                      |
| 3.6 / B.6      | Hook/relay/CLI/MCP/startup/error/shutdown run without token and make no off-machine sends even when token set; real entry points; env validation only in config.Load | C local dispatcher/config tests and fake clients; D/G/H/F each test their added path                          | I/J actual surface entry points; K entire shipped artifact/legacy-default audit with token absent and set.                                                                    |
| 3.7 / B.7      | Backend lint/tests, existing command results, scoped health regressions                                                                                              | C owns config/health regressions; D/E/F/G run affected checks                                                 | K combines actual release evidence without changing deployed health infrastructure.                                                                                           |
| 4.1 / N.1      | Producer inserts message; agent receives at next supported action; real Claude/Grok proof beyond store reads                                                         | H fake next-hook/MCP clients, not just store reads                                                            | J actual next-hook delivery; I same-turn cooperative MCP delivery under PF2; K verifies each supported channel and explicit unavailable-channel disposition.                  |
| 4.2 / N.2      | Fixed synchronous deadline, timeout fail-open, delayed correlation, session-scoped MCP pull                                                                          | H fake clients and deadline/session tests                                                                     | J real configured synchronous/MCP checks; I real MCP checks, native synchronous/next-hook channels inapplicable per A; K records applicability.                               |
| 4.3 / N.3      | Reject malformed/over-limit/foreign/stale/duplicate feedback; readable record of sent events/injected feedback                                                       | H validation/record fixtures                                                                                  | I/J real rejected/live-binding cases and record inspection; K privacy/record review.                                                                                          |
| 4.4 / N.4      | Separate block-one-event fixture; session/event binding, expiry, stale/foreign/replay rejection; no classifier; ACT-8 owns choice                                    | H standalone conformance fixture                                                                              | J supported native one-event block; I only if supported, else PF2 explicitly permits no enforcement; K states the limit.                                                      |
| 4.5 / N.5      | Plugin skills/local MCP install/remove through installer; no server code execution, secrets, remote transport, identity, hold/resume/rewrite                         | H shared assets and G fake registration conformance                                                           | I/J actual skill/MCP registration/removal; K source/runtime boundary review. I owns the Bot-specific skill.                                                                   |
| 4.6 / N.6      | Backend and MCP runtime checks; failure/restart/concurrency do not mix feedback or retry tools                                                                       | H own runtime/fake-client tests                                                                               | I/J actual restart/concurrency and no tool retry; K combined suite.                                                                                                           |

No original check requires a later task to finish D, G, or H. Scope changed only where TC1, TC7, TC9, TC11, PF2, or INST-1 explicitly overrides the baseline. This table replaces the old rule that upstream tasks stay incomplete until native adapters exist.

### Acceptance and comment coverage

| Source requirement                                       | Effective scope and evidence                                                                                                                                                                  |
| -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Stable classify/evaluate/log protocol                    | D supplies provisional capture/record contracts; H supplies feedback. SCOPE-1/CQ2 remove evaluation/classification. K establishes v1.                                                         |
| Common conformance and local classification log          | D/H fixtures; I/J actual evidence. CQ6 replaces classification fields with the owned correlated record schema and OTel name mapping.                                                          |
| Normal launches and clean removal                        | G independent lifecycle tests; I/J first-release native/cooperative proof; L-S later evidence. INST-1 callable operations permit future desktop use without building it.                      |
| Four P0 adapters and pre-exec block/hold                 | SURF-1 changes first release to Claude Code and Grok Bot. L/M/N retain OpenCode/Codex/Cursor after release. BLOCK-1 keeps only supported one-event block; PF2 states Grok enforcement limits. |
| P1 adapters                                              | P/Q/R retain both languages and all frameworks after release; CQ4 remains open. No HITL or hold/resume prerequisite.                                                                          |
| Optional MCP proxy                                       | O follows CQ7. H/I first-release command MCP is not the proxy.                                                                                                                                |
| Canonical documentation                                  | B corrects only ACT-6 product conflicts before D. K aligns design/architecture after actual delivery.                                                                                         |
| Comments 1/2 and 4, native setup and thin shared clients | D/G/H/I/J preserve unchanged launch, Go command hooks where supported, local MCP/skills, and no local judge/server-supplied code execution.                                                   |
| Comment 3 and ACT-8 linkage                              | Judging stays in ACT-8. TC7 permits deterministic correlation only. No identity layer or OCSF implementation is added.                                                                        |
| Comment 5 and adapter security comments                  | E/G signed artifacts, checksums, pins, drift; D private sockets and redaction; C no exports; F local audit; H bounded feedback. SEC-1 explicitly defers the remaining security work below.    |
| PF1 destructive and multi-step scenarios                 | D safe fixtures; J actual complete observations; I cooperative reports with explicit limits. K checks both scenarios with feedback and opt-in content rules.                                  |
| AUDIT-1 and TC7 lifecycle                                | F all CLI audit, off/on/retire and retention; I/J actual linkage or unbound status. Session keys are correlation only.                                                                        |

### Deferred questions and critique disposition

CQ1 is resolved to the private Unix relay; TC9 resolves its lifecycle. CQ2 resolves no evaluator. A covers CQ3's revised capture/feedback/block/escalation survey. TC7 resolves CQ5 through explicit session/task bindings. TC1 resolves freeze timing to release v1. TC8 resolves CQ8 by authorizing B. CQ4 remains deferred before P/Q/R. TQ-2-1 remains in G; TQ-4-1 remains in H. TQ-1-1 is irrelevant without a classifier. CQ6 fixes schema/privacy; BLOCK-1 supersedes its old write-failure blocking. CQ7 keeps the proxy conditional and later. TC2 is reversed to fail-open. TC3 adds no hold/resume prerequisite.

TC4 and TC5 were medium comments not surfaced in iteration 1. Retain their remaining concerns: preserve native permission composition, never auto-approve or rewrite, reject stale/replayed block messages, and never repeat a tool after an uncertain outcome. H and the adapters own those tests. TC6 calls for actual native latency measurements; the supplied CQ1 measurements are evidence, not an SLA. J adds the required per-event key context-cost measurement. TC10 is addressed by the C/E/F/G split. TC11 is addressed by the original-check trace table and independently completable D/G/H. No resolved question is left open merely because a baseline annotation still calls it open.

### Repository evidence and required configuration fix

The baseline reports that `cli/main.go` sends no-argument execution to `run()`, then `config.Load()`, `telemetry.New()`, and the health `newServer`. It reports that local recovery commands also use `config.Load()` and that the PostHog token's `notblank`/`startswith=phc_` validation prevents token-free local startup. It reports that `telemetry.New()` constructs PostHog and an OTLP HTTP log exporter to `us.i.posthog.com`. These are carried-forward findings, not a new source audit in this planning pass. C must verify them before edits and isolate local startup at the schema/dispatch boundary. Skipping explicit event sends alone is insufficient.

The baseline inspected env/v11, validator, UUID, and telemetry dependencies but found no direct library proving a current harness/framework/MCP integration. Implementers must check current installed dependencies, service `AGENTS.md`, conventions, and relevant shared guides before service edits. New runtime/package paths remain proposed. Keep the health service separate from the relay and preserve its scoped regressions. Frontend/Vercel telemetry does not belong in this local release.

### Proposed separate work outside ACT-6

Notes only; create no issue here. Preserve proposals for provenance/SBOM, signed auto-updates with rollback protection, managed enterprise installation, sandbox isolation, OCSF export, and ACT-47 threat-model updates in separately authorized work. Defer OTLP export and Enterprise Action Recording. Defer local-layer source publication, identity, reports, and verifier work. The optional MCP proxy remains within ACT-6 only if A establishes need; otherwise propose it separately.

OS service-manager exploration is tracked only as a later Notes link: https://github.com/b-mendoza/actalog/issues/110. Do not add service files or linger to first-release acceptance.

Propose a later Grok Bot marketplace integration after ACT-8; it may require a hosted endpoint. Propose a later desktop app for terminal-free setup/configuration. Neither is an ACT-6 implementation task. Business action only, not an engineering task: apply to the xAI Partner Network to request a pre-action hook with feedback.

At ACT-8's first remote-call boundary, require mTLS, pinned server identity, and reviewed known-release hash/attestation trust before traffic. Keep one outbound HTTPS connection when remote sending exists. Do not build that connection or store remote secrets now. Preserve SEC-1's accepted risk that a compromised Actalog server compromises the system; fixed feedback limits do not prove otherwise.

Snapshot/restore engines, resource credential proxies, portable identity, signed session logs, payment/message adapters, Windows, and hosted Actalog operation remain outside this release. Retrieval warnings retain the Linear/Jira mapping and empty unsupported fields. No new requirement comes from the stale mirror attachment.
