# ACT-6 Linear preview

This file proposes changes only. It does not authorize or perform Linear writes, GitHub writes, or commits.

Sources: `docs/ACT-6-tasks.md`, including both Decisions Log iterations and Notes, and `docs/ACT-6.md`. Current Linear reads confirm the issue metadata below. Iteration 2 overrides iteration 1 where they conflict. Historical task numbers in the Decisions Log do not replace the final plan numbers.

## A. Mapping table

| Task # | plan title                                                  | Linear issue (existing key or NEW) | first release?  | action                   |
| ------ | ----------------------------------------------------------- | ---------------------------------- | --------------- | ------------------------ |
| 1      | Survey all integration surfaces, starting with Grok Bot     | NEW                                | Yes             | create                   |
| 2      | Correct ACT-6 conflicts in product decisions                | NEW                                | Yes             | create                   |
| 3      | Separate local startup from telemetry                       | NEW                                | Yes             | create                   |
| 4      | Build the local capture relay and conformance contract      | ACT-53                             | Yes             | update description+title |
| 5      | Add release signing and install integrity checks            | NEW                                | Yes             | create                   |
| 6      | Add CLI audit and capture lifecycle commands                | NEW                                | Yes             | create                   |
| 7      | Add safe one-time installation and removal                  | NEW                                | Yes             | create                   |
| 8      | Add bounded local feedback delivery and MCP pull            | NEW                                | Yes             | create                   |
| 9      | Integrate Grok Bot through the shared interface             | NEW                                | Yes             | create                   |
| 10     | Integrate Claude Code native hooks                          | ACT-54                             | Yes             | update description+title |
| 11     | Align design and architecture with the delivered model      | NEW                                | Yes             | create                   |
| 12     | Integrate the OpenCode plugin                               | ACT-57                             | No              | update description+title |
| 13     | Integrate Codex native hooks and trust setup                | ACT-56                             | No              | update description+title |
| 14     | Integrate Cursor native hooks                               | ACT-55                             | No              | update description+title |
| 15     | Add the optional MCP proxy adapter                          | ACT-61                             | No; conditional | update description+title |
| 16     | Add Python and TypeScript tool wrappers                     | ACT-60                             | No              | update description+title |
| 17     | Add LangGraph and LangChain middleware                      | ACT-58                             | No              | update description+title |
| 18     | Add DeepAgents middleware                                   | ACT-59                             | No              | update description+title |
| 19     | Deliver remaining surveyed surfaces after the first release | NEW                                | No              | create                   |

Each task has one child. Task 8 gets a new child instead of sharing ACT-53 with Task 4. This follows the requested Phase 4 mapping. No issue is link-only because every existing description needs the approved scope correction.

## B. ACT-6 new description

Status remains Todo. Keep the current team, project, labels, and title. Replace only the description with the exact Markdown below.

```markdown
GitHub mirror: [https://github.com/b-mendoza/actalog/issues/62](https://github.com/b-mendoza/actalog/issues/62) — stale; do not use it as the source of current scope.

## Goal

ACT-6 builds a surface-agnostic integration layer for event capture, a correlated session record, and a feedback channel. Thin adapters use one shared local path. After one-time setup, users keep their normal launch commands.

Actalog is not a firewall or a permissions layer. ACT-6 does not judge actions. ACT-8 owns scoring, evaluation, semantic task assignment, and any decision to block or escalate. A block can affect one pending event where the integration supports it. Blocking and requests for human help are allowed only when necessary. They are the least desirable outcomes. ACT-6 does not add hold/resume or tool-input rewrite.

Actalog failures fail open and report gaps. This includes timeouts, relay failure, invalid feedback, and record-write failure. If storage fails, do not claim that a durable record exists.

See the workflow decision comments on this issue (Nov 8, 2026). The approved task plan and its Decisions Log define the current scope. They replace the older classify/evaluate/hold/rewrite requirements.

## First release

Tasks 1–11 form the first release. Survey all 13 named surfaces first, starting with Grok Bot. Correct the conflicting product decisions before service implementation.

Ship the shared local relay, correlated records, bounded feedback, and local MCP pull. Include CLI audit, capture lifecycle commands, verified one-time installation, and clean removal. Keep the shared contract provisional during development. Establish v1 only at the first release.

Ship two integrations:

- Claude Code must cover the complete agreed native event set. Feedback must reach the agent through the supported channels.
- Grok Bot uses a cooperative skill and a local MCP command on the Bot's cloud computer. The skill asks the Bot to report before and after high-impact actions and read feedback in the same turn. The Bot reports its own actions. If it skips a call, Actalog sees nothing. This is an explicit exception to the complete-coverage rule. Do not claim independent coverage of every prompt, reply, or tool action.

Support local Actalog runtime on macOS and Linux. Verify the actual Bot computer OS before claiming support. Send no off-machine Actalog runtime traffic, including telemetry. Do not add a remote judge, remote MCP endpoint, or OTLP exporter. The Bot's own service traffic is not an Actalog export.

Ship signed release artifacts, published checksums, offline installation verification, and installed hash pins. Installation uses locally supplied verified artifacts. Publishing release artifacts is separate from customer runtime traffic. Diagnose binary and configuration changes without claiming protection from all same-user tampering.

Keep metadata by default. Require separate opt-ins for prompt, command, and file content. Redact before any queue, spool, record, or send. Keep records under user-controlled retention. Retiring a Bot or agent revokes its keys but does not delete its records. Delete records only by explicit user choice.

## Later scope

Tasks 12–19 follow the first release and depend on the survey.

- Add OpenCode, Codex, and Cursor integrations after their native behavior is verified.
- Add the optional MCP proxy only if the survey proves a no-hook need. It is not the first-release local MCP feedback server.
- Add Python and TypeScript tool wrappers, LangGraph and LangChain middleware, and DeepAgents middleware after package locations and supported runtimes are decided.
- Prepare separate proposals for feasible integrations with T3 Code, Orca, Warp, Claude Cowork, ChatGPT Desktop App, Claude Desktop App, Instinct, and Muse. Task 19 is a breakdown task, not a combined implementation. Unsupported or unknown APIs need explicit dispositions. They do not gain Grok Bot's cooperative exception.

## Out of scope

- Classifiers, evaluators, validation products, semantic task matching, and approval UI. ACT-8 owns these decisions and product behavior.
- Identity products, portable identity, and credential brokering. Session keys provide correlation, not authentication.
- Hold/resume, tool-input rewrite, automatic approval, and resource credential proxies as the primary integration path.
- Snapshot/restore engines, signed session logs, reports, and a report verifier.
- Windows, hosted multi-tenant Actalog, payment/message adapters, and required alternate launch commands.
- Off-machine Actalog runtime traffic in the first release. At ACT-8's first remote call, require mTLS, a pinned server identity, and reviewed known-release hash or attestation trust.
- Separate proposed work for provenance/SBOM, signed auto-updates with rollback protection, managed enterprise installation, sandbox isolation, OCSF export, and ACT-47 threat-model updates.
- OTLP export, Enterprise Action Recording, and local-layer source publication. Build first and open-source later.
- OS service-manager integration, a desktop setup app, and a later Grok Bot marketplace integration. Do not add OS service files or linger now.
- Applying to the xAI Partner Network is a business action, not an ACT-6 engineering task.

## Acceptance criteria

- [ ] Complete the 13-surface survey with Grok Bot first. Record sources, versions, probes, exact fields, coverage gaps, and supported feedback paths. Establish the required Claude Code and cooperative Grok Bot paths or report a release blocker.
- [ ] Correct only the ACT-6 conflicts in `docs/product-decisions.md` before service implementation. Preserve unrelated and unrejected future goals.
- [ ] Provide one shared local capture, record, and feedback path. Keep adapters thin. Add no classifier, evaluator, identity product, hold/resume, or rewrite product.
- [ ] Version the provisional protocol and update conformance with every pre-release contract change. Establish v1 only after the first-release evidence passes.
- [ ] Use a private per-user Unix relay with both-end UID checks and no network listener. Prove lazy start, single-instance locking, redacted startup spool, idle stop, and persistent off/on behavior.
- [ ] Local startup and every shipped local entry point work with the telemetry token absent or set. Neither case constructs an exporter or sends off-machine Actalog traffic. Preserve the separate health-service behavior.
- [ ] Use explicit session and task bindings without guesses. Require a session key on every MCP tool except `actalog_session_start`. Require an open Actalog-issued task ID on every action call. Reject invalid keys or tasks with fix and retry guidance.
- [ ] Keep Claude Code main and subagent records in one native session with distinct agent IDs. Keep each Grok Bot's permanent key separate. Mark late events and unbound CLI records honestly. Retire keys without deleting retained records.
- [ ] Store metadata by default. Test separate content opt-ins and redaction before queues, spools, records, and sends. Keep user-controlled retention and explicit deletion.
- [ ] Deliver a local test producer's feedback to the agent, not only to storage. Test supported next-hook delivery, bounded synchronous waits, and MCP pull. Reject malformed, over-limit, stale, duplicate, or foreign-session feedback. Add no evaluator or server-provided code execution.
- [ ] Test the supported one-pending-event block with event/session binding, expiry, and replay rejection. Preserve native permissions. Do not use native failure blocking for Actalog errors.
- [ ] Sign the actual release binaries and publish verifiable signatures and checksums. Verify offline installation and installed hash pins. Test binary and configuration drift diagnostics.
- [ ] Install and remove integrations through callable operations. Preserve normal launches, unrelated configuration, and retained records. Add no OS service files, linger, or macOS Background Items registration.
- [ ] Record CLI actions and failures, including setup, doctor, off/on, removal, and retirement. Link an agent-run CLI action only when evidence exists. Otherwise mark it unbound. Keep actor attribution best effort.
- [ ] Claude Code passes every agreed native event path and common conformance. Grok Bot passes its explicit cooperative contract, including a skipped-report test that shows the visibility limit. Each integration passes real setup/removal and failure checks.
- [ ] Prove a safe destructive-action example with delivered test feedback. Prove a correlated multi-step session with user exchanges and the required content opt-ins. State the native and cooperative evidence limits.
- [ ] Tasks 3–8 finish with their own tests, conformance, and fake clients. Tasks 9 and 10 supply real integration evidence. Task 11 checks the complete release, affected runtime checks, and the original-check trace table.
- [ ] `docs/design.md#interception`, `docs/architecture.md`, and `cli/docs/architecture.md` match delivered behavior. State fail-open gaps, privacy rules, same-user tampering limits, and deferred work without claiming it is implemented.

+++ Agent notes

### Task list

1. Survey all integration surfaces, starting with Grok Bot.
2. Correct ACT-6 conflicts in product decisions.
3. Separate local startup from telemetry.
4. Build the local capture relay and conformance contract. Existing child: ACT-53.
5. Add release signing and install integrity checks.
6. Add CLI audit and capture lifecycle commands.
7. Add safe one-time installation and removal.
8. Add bounded local feedback delivery and MCP pull. Create its own child; do not share ACT-53.
9. Integrate Grok Bot through the shared interface.
10. Integrate Claude Code native hooks. Existing child: ACT-54.
11. Align design and architecture with the delivered model.
12. Integrate the OpenCode plugin. Existing child: ACT-57.
13. Integrate Codex native hooks and trust setup. Existing child: ACT-56.
14. Integrate Cursor native hooks. Existing child: ACT-55.
15. Add the optional MCP proxy adapter. Existing child: ACT-61.
16. Add Python and TypeScript tool wrappers. Existing child: ACT-60.
17. Add LangGraph and LangChain middleware. Existing child: ACT-58.
18. Add DeepAgents middleware. Existing child: ACT-59.
19. Deliver remaining surveyed surfaces after the first release. Prepare proposals only.

### Decision IDs

Use `docs/ACT-6-tasks.md` and its preserved Decisions Log. Final task numbers above take precedence over historical numbers in the log.

- Iteration 1: PF1, SCOPE-1, SURF-1, BLOCK-1, ARCH-1, FB-1, CQ1, CQ2, CQ6, AUDIT-1, SEC-1, OSS-1, CQ7, TQ-1-1, TC2, TC3.
- Iteration 2: PF2, OSS-1, TC1, TC7, TC8, TC9, TC11, INST-1. These override conflicting iteration-1 decisions.
- The plan retains CQ4 as a gate before Tasks 16–18, TQ-2-1 before Task 7, and TQ-4-1 before Task 8. Resolve these before the affected implementation. Do not invent package choices or numeric limits.
- TC10's split and the original completion-check trace table preserve independent completion for the shared tasks. TC4/TC5 concerns retain permission composition and no uncertain-outcome tool retry. TC6 calls for native measurements, not a new latency SLA.

+++
```

## C. Existing sub-issue updates

All nine issues keep their current parent, team, project, and Product label. Status is unchanged. The title and description below are the proposed replacements.

### ACT-53

Proposed new title: `Task 4: Build the local capture relay and conformance contract`

Status: unchanged, Backlog.

Full exact new description:

```markdown
First release. Part of Tasks 1–11.

Parent: [ACT-6](https://linear.app/actalog/issue/ACT-6/epic-harness-agnostic-session-interception).

Build the shared local capture and correlated-record path. Keep the contract provisional and test it with fake clients. Add no classifier or evaluator. Task 8 owns full feedback behavior, so this task does not wait for real adapters or feedback implementation.

+++ Agent notes

### Objective

Provide the shared capture, correlation, and local-record path with standalone conformance tests.

### Relevant Requirements and Context

First release. Depends on Task 1, Task 2, and Task 3. Replaces the stale classify/evaluate host from ACT-53. Task 4 can finish with conformance fixtures and fake clients; it does not wait for Task 8, Task 9, or Task 10.

- Traces to: subtask ACT-53; Core acceptance; SCOPE-1, ARCH-1, CQ1, CQ2, CQ6, TC1, TC7, TC9, TC11, OSS-1, AUDIT-1.

### Dependencies / Prerequisites

- **Hard:** Task 3.
- **Soft:** None.
- **Parallel with:** Task 5.

Dependency rationale: Task 3 supplies the validated local dispatch path; Tasks 1 and 2 are transitive prerequisites. Fake clients and a fake feedback response make this task independent of feedback and native adapters.

### Questions to Answer Before Starting

Review concrete resource and idle/spool limits against Task 1's evidence. Do not invent approved numeric limits. TQ-1-1 is irrelevant because there is no classifier.

### Implementation Notes

Define typed submit-event/get-feedback wire contracts and a provisional version field. Submit capture without waiting for feedback or judging. Bound local sends and all resources. Own lazy start, lock-file singleton, secure socket/spool paths, redaction, ingest, idle stop, and off-state checks. Task 6 owns user-facing lifecycle commands; Task 4 exposes the deterministic local operations they need. Provide record and correlation operations for bootstrap, random task IDs, explicit bindings, retirement, late events, and retention. Task 8 maps these operations to MCP tools. Do not add relay RPCs for task/session control; carry deterministic record events through submit-event. Supply a fake feedback response for base wire tests; Task 8 owns full feedback semantics. Redact before any storage. Keep record storage distinct from recovery-result files.

### Definition of Done

- [ ] Document the provisional two-call protocol and record schema: session key/ID, agent ID, task ID, event/call/parent links, surface, event type, tool, time, data class, redaction record, and feedback ID or explicit absence. Every contract change updates version and conformance together. Do not call it v1 yet.
- [ ] Map matching OTel GenAI names with source/version notes and unmatched fields. Do not claim external schema stability or add OTLP export.
- [ ] Fake clients prove socket 0600, directory 0700, UID checks at both ends on macOS/Linux, unsafe-path rejection, and no network listener.
- [ ] Concurrent fake hook/MCP starts create one relay without waiting. Valid startup events enter only the redacted private spool, ingest once, and leave no spool after successful ingest. Test lock recovery, relay failure during ingest, idle stop, and persistent-off restart prevention. Report bounded-spool failures honestly.
- [ ] Sensitive fixtures prove metadata defaults and separate prompt/command/file opt-ins before queues, spool, records, or sends.
- [ ] Conformance covers temporary destructive shell and file targets, MCP-shaped tools, multi-step exchanges, concurrent sessions, distinct Bots, distinct subagents, deterministic task lifecycle, and fake feedback responses. No real surface or Task 8 implementation is needed.
- [ ] Explicit session/task binding tests cover random task issuance, rejection of invalid/closed IDs, parent-linked clear/resume/fork, late-event marking, live-binding-only feedback, unbound CLI fallback, key revocation, and record retention after retirement. Apply no semantic task inference.
- [ ] Relay outage, timeout, invalid wire data, queue/spool exhaustion, and write failure allow client execution to continue and report a gap without export. Backend lint and race-enabled tests pass. No evaluator, identity product, hold/resume, or rewrite exists.

### Likely Files / Artifacts Affected

Existing CLI/config entry points where needed; proposed relay, protocol, record, correlation, redaction, spool, lock, and conformance modules under `cli/`. Task 11 updates architecture references.

+++
```

### ACT-54

Proposed new title: `Task 10: Integrate Claude Code native hooks`

Status: unchanged, Backlog.

Full exact new description:

```markdown
First release. Part of Tasks 1–11.

Parent: [ACT-6](https://linear.app/actalog/issue/ACT-6/epic-harness-agnostic-session-interception).

Connect Claude Code native hooks to the shared local path. Cover every agreed native event and prove real feedback delivery. Preserve normal launches, permissions, and unrelated hooks. Measure the context cost of session-key injection without reducing its required frequency.

+++ Agent notes

### Objective

Provide complete Claude Code capture and feedback through the shared local path.

### Relevant Requirements and Context

First release. Depends on Tasks 1 through 8. Uses the same normalized interface as Grok Bot, not a Claude-Code-specific `mcp_tool` architecture. Task 10 owns real native proofs moved out of the old relay/install/feedback tasks.

- Traces to: subtask ACT-54; native-hook and zero-friction requirements; PF1, ARCH-1, FB-1, BLOCK-1, AUDIT-1, TC2, TC7, TC9, TC11, INST-1.

### Dependencies / Prerequisites

- **Hard:** Task 8.
- **Soft:** None.
- **Parallel with:** Task 9.
- **Gate:** Use Task 1's supported native events and fields. Missing required coverage blocks release.

Dependency rationale: Task 8 completes the shared path. Its transitive closure includes Tasks 1 through 7. Task 9 is not a prerequisite. Sequence shared schema, registration, and fixture edits without making either adapter wait for the other to finish.

### Questions to Answer Before Starting

Use Task 1's verified events and fields for capture, next-hook feedback, and configured synchronous feedback. Do not infer fields from the old matrix.

### Implementation Notes

Register the small Go binary through Task 7. Preserve native permissions and unrelated hooks. Inject the session key on every event, including `SessionStart` source `compact`. Share the native session ID across main/subagents and retain distinct agent IDs. Use real native IDs for clear/resume/fork parent links where available. Keep the key as correlation only. Measure the context cost of repeated injection against a stated baseline; report bytes/tokens and accumulation through representative sessions, including compaction. Do not silently reduce injection frequency to improve measurements. Treat a local event-bound block as a mechanism, not a judge decision.

### Definition of Done

- [ ] Real install, unchanged `claude` launch, and clean removal pass on supported OS/version combinations without a wrapper, unrelated configuration loss, service files, or macOS Background Items registration.
- [ ] Every agreed event path passes native/common conformance: safe destructive shell, file write/delete, MCP calls, and multi-step user exchanges. Include `rm -rf` on a disposable tree or `git push --force` to a disposable local bare repository, never valuable data or a remote repository. No uncovered required path is accepted as complete.
- [ ] The local producer's message reaches the agent at the next supported hook. Configured synchronous waits, MCP pull, and delayed feedback work with correct session/event binding. A one-event block affects only that pending event; native permissions remain in force. No auto-approval or tool-input rewrite occurs.
- [ ] Every hook re-injects the required key, including post-compaction `SessionStart`. Main/subagent IDs and concurrent sessions remain separate as specified. Real invalid session/task calls get fix guidance. Clear/resume/fork, late events, and live-binding-only feedback match Tasks 4 and 8.
- [ ] Measure and record per-event and cumulative context cost, including compact/restart cases. Report regression concerns against Task 1's baseline; no new unapproved latency or token SLA is implied.
- [ ] Agent-run CLI commands produce linked hook and CLI records only when evidence exists. Otherwise mark them unbound. Test init, doctor, off/on, removal, retirement, retained records, and best-effort attribution.
- [ ] Real missing-executable, relay outage, timeout, malformed feedback, write failure, startup-spool, idle-stop, concurrent-start, and persistent-off cases continue agent execution and expose honest gaps.
- [ ] Real first-release entry points make no off-machine Actalog call with the telemetry token absent or set. Verify installed signature/checksum/hash pins and binary/config drift warnings. Backend lint/tests and supported-version native checks pass. Task 11 reviews release-wide evidence.

### Likely Files / Artifacts Affected

Proposed Claude Code adapter/native tests under `cli/`, actual Task 7 registrations, Tasks 4 and 8 fixtures, and native settings in isolated test homes only.

+++
```

### ACT-55

Proposed new title: `Task 14: Integrate Cursor native hooks`

Status: unchanged, Backlog.

Full exact new description:

```markdown
After the first release. Gated on the Task 1 survey and completion of Task 11.

Parent: [ACT-6](https://linear.app/actalog/issue/ACT-6/epic-harness-agnostic-session-interception).

Connect Cursor native hooks to the shared capture and feedback path. Resolve overlapping generic, shell, and MCP events without losing actions or duplicating records. Preserve normal launch and native permissions. Complete required coverage is mandatory.

+++ Agent notes

### Objective

Add full Cursor integration after the first release.

### Relevant Requirements and Context

Deferred beyond first release. Depends on Task 1 and completed Task 11, with Tasks 4, 7, 8, and 6 available.

- Traces to: subtask ACT-55; Harness matrix and Zero friction; SURF-1, ARCH-1, FB-1, BLOCK-1, TC7.

### Dependencies / Prerequisites

- **Hard:** Task 11.
- **Soft:** None.
- **Parallel with:** Task 12, Task 13, Task 15, Task 16, Task 17, Task 18, Task 19.

Dependency rationale: Task 11 supplies the first-release gate and all common inputs. Cursor does not depend on Codex or OpenCode. Sequence shared registration/fixture edits.

### Questions to Answer Before Starting

Check overlap among generic, shell, and MCP events. Define one correlated event per native action without dropping coverage.

### Implementation Notes

Translate verified events through Tasks 4 and 8 and remove duplicate observations, not actual actions. Use Task 7 setup/removal and Task 6 audit. Preserve normal launch, permissions, and unrelated config. Apply explicit session/agent/task linkage and unbound fallback without semantic inference.

### Definition of Done

- [ ] Complete native capture, feedback, supported one-event block, correlation, setup, and removal pass. Overlapping hooks neither duplicate records nor drop required events.
- [ ] Common/native tests cover fail-open gaps, CLI audit linkage, key/task errors, retirement, late events, and unchanged permissions/arguments. Reject partial required coverage.
- [ ] Backend lint/tests and selected adapter checks pass, with supported-version evidence and compatibility updates. No hold/resume, rewrite, evaluator, or approval UI is added.

### Likely Files / Artifacts Affected

Proposed Cursor adapter/native tests, Task 7 registration, shared fixtures, and compatibility evidence. Runtime and package location require review.

+++
```

### ACT-56

Proposed new title: `Task 13: Integrate Codex native hooks and trust setup`

Status: unchanged, Backlog.

Full exact new description:

```markdown
After the first release. Gated on the Task 1 survey and completion of Task 11.

Parent: [ACT-6](https://linear.app/actalog/issue/ACT-6/epic-harness-agnostic-session-interception).

Connect Codex native hooks to the shared capture and feedback path. Verify current hook behavior and trust setup. Preserve normal launch and native permissions. Complete required coverage is mandatory.

+++ Agent notes

### Objective

Add full Codex integration after the first release.

### Relevant Requirements and Context

Deferred beyond first release. Depends on Task 1 and completed Task 11, with Tasks 4, 7, 8, and 6 available.

- Traces to: subtask ACT-56; Harness matrix and Zero friction; SURF-1, ARCH-1, FB-1, BLOCK-1, TC7.

### Dependencies / Prerequisites

- **Hard:** Task 11.
- **Soft:** None.
- **Parallel with:** Task 12, Task 14, Task 15, Task 16, Task 17, Task 18, Task 19.

Dependency rationale: Task 11 supplies the first-release gate and all common inputs. Codex does not depend on OpenCode or Cursor. Sequence shared registration/fixture edits.

### Questions to Answer Before Starting

Verify actual hooks, trust review, configuration formats, and feedback fields. Do not treat snapshot paths as current facts.

### Implementation Notes

Translate verified events through Tasks 4 and 8. Install through Task 7 with native trust steps intact. Preserve permissions, arguments, launch, and unrelated config. Use Task 6 audit and explicit native correlation; never guess a session. Require MCP session/task bindings as applicable. No local judging or remote transport belongs here.

### Definition of Done

- [ ] Complete native capture, feedback, supported event-bound block, correlation, trust setup, and clean removal pass without an alternate launch.
- [ ] Common/native tests cover failure gaps, CLI linkage or explicit unbound status, key/task errors, retirement, late events, and no permission/input changes. No partial required coverage is accepted.
- [ ] Backend lint/tests and selected adapter checks pass, with supported-version evidence and updated compatibility references.

### Likely Files / Artifacts Affected

Proposed Codex adapter and native tests, Task 7 registration, shared fixtures, and compatibility evidence. Runtime and package location require review.

+++
```

### ACT-57

Proposed new title: `Task 12: Integrate the OpenCode plugin`

Status: unchanged, Backlog.

Full exact new description:

```markdown
After the first release. Gated on the Task 1 survey and completion of Task 11.

Parent: [ACT-6](https://linear.app/actalog/issue/ACT-6/epic-harness-agnostic-session-interception).

Connect OpenCode to the shared capture and feedback path. Verify current plugin behavior before implementation. Preserve normal launch, permissions, and unrelated configuration. Complete required coverage is mandatory.

+++ Agent notes

### Objective

Add full OpenCode integration after the first release.

### Relevant Requirements and Context

Deferred beyond first release. Depends on Task 1's survey and completed Task 11 milestone, with Tasks 4, 7, 8, and 6 outputs available. Complete coverage is required; PF2's exception applies only to Grok Bot.

- Traces to: subtask ACT-57; Harness matrix and Zero friction; SURF-1, ARCH-1, FB-1, BLOCK-1, TC7.

### Dependencies / Prerequisites

- **Hard:** Task 11.
- **Soft:** None.
- **Parallel with:** Task 13, Task 14, Task 15, Task 16, Task 17, Task 18, Task 19.

Dependency rationale: Task 11 establishes the required first-release milestone and includes Task 1 survey plus shared runtime outputs. No other later adapter is required. Sequence shared registration/fixture edits.

### Questions to Answer Before Starting

Confirm current plugin lifecycle/event APIs and supported runtime libraries against Task 1's evidence.

### Implementation Notes

Keep the plugin thin. Translate verified events into Tasks 4 and 8 contracts. Use Task 7 callable setup/removal and Task 6 audit. Preserve native permissions, normal launch, and unrelated configuration. Apply explicit native session/agent binding, MCP session/task requirements, retirement, and late-event rules. Local fixtures supply feedback; remote delivery waits for the ACT-8 security boundary.

### Definition of Done

- [ ] Complete capture, feedback, supported event-bound block, correlation, installation, and removal pass against verified native behavior. Reject partial required coverage.
- [ ] Common/native conformance covers normal launch/removal, fail-open gaps, CLI-to-hook audit correlation, explicit session/task errors, retirement, and late-event isolation. No hold/resume, rewrite, evaluator, or approval product is added.
- [ ] Backend lint/tests and selected plugin-runtime checks pass. Record supported-version evidence and update compatibility references.

### Likely Files / Artifacts Affected

Proposed OpenCode plugin package, native tests, Task 7 registration, shared fixtures, and compatibility evidence. Package location follows runtime review.

+++
```

### ACT-58

Proposed new title: `Task 17: Add LangGraph and LangChain middleware`

Status: unchanged, Backlog.

Full exact new description:

```markdown
After the first release. Gated on the Task 1 survey and completion of Task 11.

Parent: [ACT-6](https://linear.app/actalog/issue/ACT-6/epic-harness-agnostic-session-interception).

Connect both LangGraph and LangChain to the shared capture and feedback path. Keep setup small and do not redesign graphs. Resolve package locations and runtimes before package work. Reuse Task 16 only if its reviewed client contract fits.

+++ Agent notes

### Objective

Give LangGraph and LangChain the shared capture and feedback path.

### Relevant Requirements and Context

Deferred beyond first release. Depends on Task 1 and completed Task 11. CQ4 blocks package work. Task 16 is a soft prerequisite only if a reviewed client contract fits; Task 18 reuse is also conditional.

- Traces to: subtask ACT-58; P1 matrix and Zero friction; SURF-1, SCOPE-1, FB-1, TC3, TC7, OSS-1.

### Dependencies / Prerequisites

- **Hard:** Task 11.
- **Soft:** Task 16.
- **Parallel with:** Task 12, Task 13, Task 14, Task 15, Task 16, Task 18, Task 19.
- **Gate:** Resolve CQ4 before package scaffolding or implementation.

Dependency rationale: Task 11 and the CQ4 decision are required. Task 16 reuse is a preference only until a concrete matching client contract makes it necessary; do not block independent framework work on speculative reuse.

### Questions to Answer Before Starting

Resolve CQ4. Which verified middleware and low-level graph-executor paths cover each framework's required events with minimal setup?

### Implementation Notes

Prove both a LangChain middleware list entry and the agreed low-level LangGraph tool-executor path. Do not redesign graphs. Use reviewed libraries, validated configuration, and Tasks 4 and 8 deterministic session/task contracts. Preserve permissions, arguments, results, and launch. Do not add raw environment reads, HITL, checkpoint holds, judging, or rewrite behavior.

### Definition of Done

- [ ] Both frameworks meet agreed one-import/one-entry setup and clean removal without graph redesign or launch changes.
- [ ] Real handler tests pass all required capture, explicit correlation, local feedback, supported one-event block, failure/cancellation, retirement, and gap cases. Unsupported required paths prevent completion.
- [ ] Callback/replay does not repeat tools because of transport retry or uncertain outcomes.
- [ ] Approved packages pass their lint/type/test checks with supported-runtime evidence and updated compatibility references.

### Likely Files / Artifacts Affected

Proposed framework packages, typed clients, manifests, examples, and tests at CQ4-approved locations.

+++
```

### ACT-59

Proposed new title: `Task 18: Add DeepAgents middleware`

Status: unchanged, Backlog.

Full exact new description:

```markdown
After the first release. Gated on the Task 1 survey and completion of Task 11.

Parent: [ACT-6](https://linear.app/actalog/issue/ACT-6/epic-harness-agnostic-session-interception).

Connect DeepAgents to the shared capture and feedback path. Verify generated and delegated tool paths. Resolve package locations and runtimes before package work. Reuse Task 17 only if its reviewed middleware contract fits.

+++ Agent notes

### Objective

Give DeepAgents the shared capture and feedback path.

### Relevant Requirements and Context

Deferred beyond first release. Depends on Task 1 and completed Task 11. CQ4 blocks package work. Task 17 is a soft prerequisite only where middleware contracts match.

- Traces to: subtask ACT-59; P1 matrix and Zero friction; SURF-1, SCOPE-1, FB-1, TC3, TC7, OSS-1.

### Dependencies / Prerequisites

- **Hard:** Task 11.
- **Soft:** Task 17.
- **Parallel with:** Task 12, Task 13, Task 14, Task 15, Task 16, Task 17, Task 19.
- **Gate:** Resolve CQ4 before package scaffolding or implementation.

Dependency rationale: Task 11 and the CQ4 decision are required. Task 17 reuse is a preference only when the reviewed middleware contract fits. Verify delegated paths separately.

### Questions to Answer Before Starting

Resolve CQ4. Which generated and delegated tool paths need separate evidence beyond Task 17's middleware coverage?

### Implementation Notes

Reuse Task 17 only after contract review. Do not change framework internals. Preserve tool behavior, permissions, launch, and validated configuration. Use explicit native/child-agent bindings and Tasks 4 and 8 session/task rules, not semantic task inference. No raw environment reads, HITL, checkpoint holds, evaluator, or rewrite product.

### Definition of Done

- [ ] Minimal middleware setup/removal leaves DeepAgents internals and normal launch unchanged.
- [ ] Generated and delegated tools pass complete real-handler capture, correlation, feedback, supported block, failure/cancellation, retirement, and gap tests. Reject unsupported required coverage.
- [ ] Callbacks/replay do not repeat a tool because of transport retry or an uncertain outcome.
- [ ] Approved packages pass lint/type/test checks with supported-runtime evidence and compatibility updates.

### Likely Files / Artifacts Affected

Proposed DeepAgents package, approved client reuse, manifests, examples, and tests at CQ4-approved locations.

+++
```

### ACT-60

Proposed new title: `Task 16: Add Python and TypeScript tool wrappers`

Status: unchanged, Backlog.

Full exact new description:

```markdown
After the first release. Gated on the Task 1 survey and completion of Task 11.

Parent: [ACT-6](https://linear.app/actalog/issue/ACT-6/epic-harness-agnostic-session-interception).

Provide Python and TypeScript wrappers for the shared capture and feedback path. Keep normal tool behavior and process launch. Resolve package locations and supported runtimes before package work. Do not repeat a tool after an uncertain outcome.

+++ Agent notes

### Objective

Give custom agents in both languages the shared capture and feedback path.

### Relevant Requirements and Context

Deferred beyond first release. Depends on Task 1 and completed Task 11. CQ4 blocks package work. Task 17 may reuse Task 16 clients only when the contract matches.

- Traces to: subtask ACT-60; P1 matrix and Zero friction; SURF-1, SCOPE-1, FB-1, TC3, TC7, OSS-1.

### Dependencies / Prerequisites

- **Hard:** Task 11.
- **Soft:** None.
- **Parallel with:** Task 12, Task 13, Task 14, Task 15, Task 17, Task 18, Task 19.
- **Gate:** Resolve CQ4 before package scaffolding or implementation.

Dependency rationale: Task 11 supplies the first-release gate and shared contracts. CQ4 is a separate unresolved package/runtime gate. Other later adapters are not prerequisites.

### Questions to Answer Before Starting

Resolve CQ4. Agree on synchronous and asynchronous wrapper/executor contracts for both languages from Task 1's custom-agent evidence.

### Implementation Notes

Use concrete typed contracts and reviewed libraries. Keep configuration explicit and validated, with no adapter raw environment reads. Preserve tool arguments/results, permissions, and normal process launch. Use Tasks 4, 8, and 6 for capture, feedback, audit, and deterministic correlation. There is no HITL, checkpoint hold/resume, evaluator, or rewrite product.

### Definition of Done

- [ ] Both languages meet minimal setup/removal and unchanged launch requirements.
- [ ] Real handler tests pass full capture, correlated sessions/tasks, local feedback, supported one-event block, failure, cancellation, and gap cases. Unsupported required paths prevent completion.
- [ ] Callbacks/replay never execute a tool twice due to transport retry. Do not retry a tool with an uncertain outcome. Validate explicit keys/tasks and late/retired records.
- [ ] Packages declare and pass lint, type, and test checks with supported-runtime evidence and compatibility updates.

### Likely Files / Artifacts Affected

Proposed SDK packages, typed clients, manifests, examples, and tests at CQ4-approved locations. No frontend SDK placement is assumed.

+++
```

### ACT-61

Proposed new title: `Task 15: Add the optional MCP proxy adapter`

Status: unchanged, Backlog.

Full exact new description:

```markdown
After the first release. Gated on the Task 1 survey and conditional on a proven no-hook need.

Parent: [ACT-6](https://linear.app/actalog/issue/ACT-6/epic-harness-agnostic-session-interception).

Build a proxy only if the survey proves that a no-hook surface needs it. Otherwise record its exclusion. Preserve native authorization and upstream behavior. The first-release local MCP feedback server does not require this proxy.

+++ Agent notes

### Objective

Provide a proxy only if the survey identifies a no-hook surface that needs it.

### Relevant Requirements and Context

ACT-61 remains conditional and after the first release. Depends on Task 1 and completed Task 11. Task 8's required local MCP server and Task 9's command integration do not imply a proxy requirement.

- Traces to: subtask ACT-61; optional MCP acceptance; CQ7, SURF-1, SEC-1, OSS-1, TC7.

### Dependencies / Prerequisites

- **Hard:** Task 11.
- **Soft:** None.
- **Parallel with:** Task 12, Task 13, Task 14, Task 16, Task 17, Task 18, Task 19.
- **Gate:** Require a survey-backed no-hook need before proxy implementation; otherwise record exclusion.

Dependency rationale: Task 11 supplies the first-release gate and survey. A demonstrated no-hook need gates implementation; absent that need, record exclusion. Neither the first release nor Task 19's breakdown waits for a proxy.

### Questions to Answer Before Starting

Which named surface requires the proxy? Can it meet complete coverage? Which upstream transport and removal contract apply? Without a demonstrated need, record exclusion rather than implement.

### Implementation Notes

Review maintained MCP SDKs and transport compatibility. Keep the proxy thin, through Tasks 4 and 8. Preserve native authorization, upstream errors, cancellation, and hook/proxy correlation. Require explicit session and open task binding for Actalog calls. Do not add a judge, identity product, or remote transport.

### Definition of Done

- [ ] Record a survey-backed need or explicit exclusion from ACT-6. Exclusion is not implementation.
- [ ] If needed, real discovery/tool calls pass relevant conformance without duplicate records or tool dispatch. Test cancellation, supported single-event blocks, key/task errors, late events, and fail-open gaps.
- [ ] Setup/removal preserves settings and unrelated servers. Documentation calls the proxy optional and does not replace native adapters.
- [ ] Selected runtime checks pass. No hold/resume, permission approval, tool-input rewrite, or evaluator is introduced.

### Likely Files / Artifacts Affected

Proposed proxy module/native tests only after the gate; compatibility and canonical references. SDK selection remains pending.

+++
```

## D. New sub-issues

Create ten children only after approval of the exact writes. The metadata for each child comes from the current existing sub-issues. Leave status unset so Linear uses the team default.

### NEW: Task 1

Title: `Task 1: Survey all integration surfaces, starting with Grok Bot`

- Parent: ACT-6.
- Team: Actalog.
- Project: Actalog — Product.
- Labels: Product only.
- Status: team default; do not set.

Full exact description:

```markdown
First release. Part of Tasks 1–11.

Parent: [ACT-6](https://linear.app/actalog/issue/ACT-6/epic-harness-agnostic-session-interception).

Survey all 13 named surfaces before production work. Start with Grok Bot. Record what each integration can capture and how it can return feedback. Separate verified support, unsupported paths, and gaps in evidence. Do not build production adapters in this task.

+++ Agent notes

### Objective

Establish supported integration paths and their limits before production implementation.

### Relevant Requirements and Context

First execution task. Survey all 13 named surfaces. PF2 already selects cooperative Grok Bot coverage; the survey verifies that path rather than reopening its approved exception. The contract remains provisional until Task 11.

- Traces to: SURF-1, PF1, PF2, CQ3, CQ5/TC7, TC1, TC9, INST-1, FB-1, BLOCK-1; snapshot harness matrix and API leads.

### Dependencies / Prerequisites

- **Hard:** None. This is the first independent task.
- **Soft:** None.
- **Parallel with:** None in this execution group.

Dependency rationale: This is the first task by SURF-1. It needs no other planned task. Survey probes gather evidence; they do not implement a production adapter or satisfy downstream completion checks.

### Questions to Answer Before Starting

Identify the exact product/vendor for each remaining ambiguous name. Record inaccessible or unknown APIs as gaps. Do not infer support from the snapshot matrix.

### Implementation Notes

Use current official sources and supported-version probes during execution. For each row, record capture events, feedback channels, block-one-event support, escalation signaling, install/removal, normal launch, correlation, attribution limits, privacy, and coverage. Distinguish unsupported from unverified. Check tool, shell, file, MCP, prompt/reply, and reasoning-session observations where applicable; do not promise private chain-of-thought capture. Probe independent evidence separately from model self-report. Test an Actalog-started routine webhook with the task ID issued before the Bot runs. Record whether this establishes a trigger independently without claiming it proves all subsequent actions. Enterprise Action Recording and OTel export remain later. Probe local command launch, private socket/spool/lock support, idle stop, and per-OS setup without OS services. Keep probes isolated and remove their test configuration.

### Definition of Done

- [ ] Investigate Grok Bot first, then the other 12 rows in Notes. Record source URLs, versions, exact input/output fields, probe results, and gaps.
- [ ] Give separate conclusions for capture, next-hook/synchronous/MCP feedback, one-event block, setup/removal, unchanged launch, and complete coverage. Mark inapplicable paths with reasons.
- [ ] Verify the cooperative skill plus local MCP command on the Bot computer. Test both reported and deliberately skipped actions. State that skipped calls are invisible. Do not claim individual plans have a pre/post-action hook or automatic next-turn injection without evidence.
- [ ] Test independent trigger evidence from an Actalog-started routine webhook and record its boundary. Keep self-report, independent observations, and unavailable Enterprise evidence separate.
- [ ] Supply native ID, subagent ID, compact, clear/resume/fork, late-event, and CLI-binding evidence for TC7. Check cross-Bot separation on the shared computer. Unknown linkage remains unbound.
- [ ] Establish a feasible complete Claude Code path and the approved cooperative Grok Bot path, or report an explicit release blocker. Do not replace either target or add hosted Actalog traffic silently.
- [ ] Record any later ACT-61 need. Supply provisional contract inputs, not a freeze approval. Add no production adapter or permanent user configuration.

### Likely Files / Artifacts Affected

Proposed compatibility matrix and isolated probes at an implementation-approved documentation/test location. No survey completion is claimed by this plan.

+++
```

### NEW: Task 2

Title: `Task 2: Correct ACT-6 conflicts in product decisions`

- Parent: ACT-6.
- Team: Actalog.
- Project: Actalog — Product.
- Labels: Product only.
- Status: team default; do not set.

Full exact description:

```markdown
First release. Part of Tasks 1–11.

Parent: [ACT-6](https://linear.app/actalog/issue/ACT-6/epic-harness-agnostic-session-interception).

Correct the parts of `docs/product-decisions.md` that conflict with the approved ACT-6 scope. Keep unrelated text and unrejected future goals. This is the early product correction, not the final design and architecture update.

+++ Agent notes

### Objective

Remove contradictory guidance before the relay and adapter work starts.

### Relevant Requirements and Context

First release. Depends on Task 1. This is the small early docs task required by TC8. Task 11 still aligns design and architecture with delivered behavior.

- Traces to: TC8/CQ8, PF1, SCOPE-1, SURF-1, BLOCK-1, OSS-1, PF2; `CLAUDE.md` product-decision precedence.

### Dependencies / Prerequisites

- **Hard:** Task 1.
- **Soft:** None.
- **Parallel with:** None in this execution group.

Dependency rationale: Task 1 provides survey evidence for the narrow product correction. TC8 requires this correction before relay and adapter work. It does not authorize unrelated product edits.

### Questions to Answer Before Starting

None. The edit is authorized only for ACT-6 conflicts.

### Implementation Notes

Edit the canonical `docs/product-decisions.md`, not a duplicate policy file. Correct the interview-gate status for this experiment, CLI-shim/MCP-led scope, mandatory approval on validation failure, current identity-layer claims, and first-commit source-publication claims. State the first-release local capture/feedback boundary, unchanged launch, fail-open behavior, ACT-8 judge ownership, and the explicit Grok cooperative exception. Qualify broader MVP/build-order text only where it would contradict ACT-6. Keep recovery decisions, later identity/permissions goals, commercial goals, interview methods, and unrelated text intact.

### Definition of Done

- [ ] The file permits the approved ACT-6 experiment despite the unmet interview gate. It does not claim that interviews occurred.
- [ ] ACT-6 guidance uses native setup plus the shared local path, not a required wrapper or MCP proxy. First-release scope distinguishes Claude Code from cooperative Grok Bot.
- [ ] Failure guidance says fail open with gaps. Blocking and human escalation are least-desirable ACT-8 choices, not automatic failure behavior.
- [ ] The file distinguishes correlation now from identity reuse and future identity goals. It says build first and open-source later without publishing anything.
- [ ] Review the diff against both decision iterations. Every changed passage resolves an ACT-6 conflict; unrelated and unrejected future goals remain intact.

### Likely Files / Artifacts Affected

Existing `docs/product-decisions.md` only. No service source, package, or infrastructure changes.

+++
```

### NEW: Task 3

Title: `Task 3: Separate local startup from telemetry`

- Parent: ACT-6.
- Team: Actalog.
- Project: Actalog — Product.
- Labels: Product only.
- Status: team default; do not set.

Full exact description:

```markdown
First release. Part of Tasks 1–11.

Parent: [ACT-6](https://linear.app/actalog/issue/ACT-6/epic-harness-agnostic-session-interception).

Let local commands start without telemetry credentials or outbound exporters. Test the token both absent and set. Preserve the separate deployed health behavior. Complete this task with fake hook and MCP clients, without a real integration.

+++ Agent notes

### Objective

Let local commands run without telemetry credentials or exporter construction.

### Relevant Requirements and Context

First release. Depends on Task 1 and Task 2. This isolates the configuration and dispatch work formerly inside the installation task. Task 4 and later consumers use this local startup path.

- Traces to: SEC-1, CQ1, TC10, TC11; baseline configuration findings; Comment 5 data minimization.

### Dependencies / Prerequisites

- **Hard:** Task 2.
- **Soft:** None.
- **Parallel with:** Task 5.

Dependency rationale: Task 2 removes conflicting guidance before service edits. Task 1 is a transitive prerequisite. Offline release integrity in Task 5 needs no telemetry change.

### Questions to Answer Before Starting

None at product level. Confirm the baseline's `config.Load()` and `telemetry.New()` observations before changing code.

### Implementation Notes

Keep validation at `config.Load()`. Separate validated local-mode inputs from credentials required by the deployed health/telemetry mode. Add no later environment fallback or raw read. Exercise real CLI dispatch with fake hook/MCP clients and an exporter/network sentinel. Keep local startup, errors, and shutdown out of both PostHog and OTLP construction. Preserve separately deployed health behavior. Task 4, Task 7, Task 8, Task 9, and Task 10 must use this path; Task 11 owns the complete shipped-entry-point audit.

### Definition of Done

- [ ] Local-mode dispatch works with `POSTHOG_PROJECT_TOKEN` absent and when set. Neither case constructs or invokes an outbound exporter.
- [ ] No-argument and legacy dispatch paths have an explicit mode boundary. Local callers cannot accidentally enter the network health mode.
- [ ] Configuration tests cover missing/invalid mode-specific values at `config.Load()`. Callers use validated values, not raw environment reads or later defaults.
- [ ] Fake hook/MCP client, startup, error, and shutdown tests prove no off-machine call in this task's paths. No real harness is required to finish Task 3.
- [ ] Backend lint/tests pass, including existing command results and scoped deployed-health regressions. Task 11 retains the full first-release runtime audit.

### Likely Files / Artifacts Affected

Existing `cli/main.go`, `cli/main_test.go`, `cli/internal/config/config.go`, config tests, and telemetry wiring/tests where needed. No frontend or deployed infrastructure rewrite.

+++
```

### NEW: Task 5

Title: `Task 5: Add release signing and install integrity checks`

- Parent: ACT-6.
- Team: Actalog.
- Project: Actalog — Product.
- Labels: Product only.
- Status: team default; do not set.

Full exact description:

```markdown
First release. Part of Tasks 1–11.

Parent: [ACT-6](https://linear.app/actalog/issue/ACT-6/epic-harness-agnostic-session-interception).

Provide release signing, offline verification, and installed hash checks. Test the mechanism with fixture artifacts. Task 7 uses it for installation. Task 11 signs and verifies the actual complete release.

+++ Agent notes

### Objective

Supply signed-artifact production and verification without coupling them to native adapters.

### Relevant Requirements and Context

First release. Depends on Task 1 and Task 2; use Task 3 for any CLI wiring. Split from old installation work under TC10. Task 7 consumes this verifier. Task 11 signs/verifies the actual complete release artifact set.

- Traces to: Comment 5 and subtask security comments; SEC-1, TC10, TC11; signed releases, published checksums, install hash pinning.

### Dependencies / Prerequisites

- **Hard:** Task 2.
- **Soft:** Task 3.
- **Parallel with:** Task 3, Task 4, Task 6.

Dependency rationale: Task 2 is the last required upstream policy output. Offline fixture signing, verification, and pinning do not need the relay, installer, or adapters. Use Task 3 only if optional CLI wiring consumes its local dispatch. Sequence overlapping CLI edits; do not block standalone tooling on that optional wiring.

### Questions to Answer Before Starting

Select a maintained signing tool after checking installed dependencies, license, supported platforms, and offline verification. Review the trust-root handling; do not create custom cryptography.

### Implementation Notes

Produce detached verifiable signatures and checksum artifacts. Verify locally supplied artifacts before installation. Provide installed hash pinning and drift checks for Tasks 7 and 6 to call. Keep trust material and signing secrets out of source and logs. Doctor diagnoses drift; it is not a trust anchor. Provenance/SBOM, platform-managed installs, auto-updates, and rollback protection remain separately proposed work under SEC-1.

### Definition of Done

- [ ] The release mechanism signs fixture binaries and produces publishable checksums. Offline verifier tests accept authentic fixtures and reject changed bytes, invalid signatures/checksums, and untrusted signers.
- [ ] Integrity tests establish and compare installed hash pins. Failure returns a clear local diagnostic without executing unverified code or configuring native failure blocking.
- [ ] Task 7 can call the verifier and pin operations without terminal-only assumptions. No harness or final adapter build is needed to complete Task 5.
- [ ] Record signing/verification instructions and trust limitations in the appropriate release artifact reference. Tests for the selected tooling and affected backend lint/tests pass.
- [ ] Task 11 has an explicit check to sign and verify the real release binaries and publish their checksums. Task 5 does not mark those future binaries as already signed.

### Likely Files / Artifacts Affected

Proposed release-signing/checksum artifacts and integrity module/tests; exact release paths require implementation discovery. Existing CLI code only for scoped integration.

+++
```

### NEW: Task 6

Title: `Task 6: Add CLI audit and capture lifecycle commands`

- Parent: ACT-6.
- Team: Actalog.
- Project: Actalog — Product.
- Labels: Product only.
- Status: team default; do not set.

Full exact description:

```markdown
First release. Part of Tasks 1–11.

Parent: [ACT-6](https://linear.app/actalog/issue/ACT-6/epic-harness-agnostic-session-interception).

Record CLI actions and failures. Add on, off, and retirement behavior with deterministic local state. Keep retained records after retirement. Prove the behavior with fake lifecycle operations, without waiting for native integrations.

+++ Agent notes

### Objective

Record CLI actions and implement on, off, and retirement with deterministic local state.

### Relevant Requirements and Context

First release. Depends on Task 3 and Task 4. Split CLI audit from installation under TC10. Task 7 uses Task 6's audit path for setup/removal; Task 6 tests those records through fake lifecycle operations and need not wait for Task 7.

- Traces to: AUDIT-1, TC7, TC9, TC10, TC11, SEC-1; Comment 5 tamper visibility.

### Dependencies / Prerequisites

- **Hard:** Task 4.
- **Soft:** None.
- **Parallel with:** Task 5.

Dependency rationale: Task 4 supplies deterministic records and relay lifecycle operations. Task 3 is transitive. Fake lifecycle operations prove audit and off/on behavior without Task 7 or a real integration. Task 5 can proceed independently; sequence shared CLI edits when needed.

### Questions to Answer Before Starting

Review the retention control and explicit-delete interface before adding it. Do not choose a retention period for the user or equate retirement with deletion.

### Implementation Notes

Route every CLI client action and failure through local audit, including init, doctor, off, on, removal, and retire. Bind to a hook event only with real supplied evidence; otherwise mark unbound and attribution best effort. Keep the CLI usable when persistent-off is set. Off must attempt its audit record first, stop the relay, then persist off before returning success. Coordinate with Task 4's lock/state so no concurrent client restarts it. On clears the persistent state; the next client starts lazily. Retire revokes the selected session/Bot and task bindings without deleting records. Surface failed writes rather than fabricate an audit result.

### Definition of Done

- [ ] Fake lifecycle and CLI tests cover every command class, successful/failed actions, best-effort actor attribution, known event linkage, and unbound linkage. Existing CLI results remain valid.
- [ ] Tests prove off record-before-stop-before-persistent-off order, concurrent off/start handling, reboot-equivalent persistence, and on re-enablement. A hook does no capture work while off.
- [ ] A user-run retire command revokes keys and open tasks for the selected Bot/agent. Other Bots on the same computer remain active. Records remain available under user-controlled retention and explicit deletion behavior.
- [ ] Storage failures produce clear diagnostics and honest gaps. No off command claims an unwritten record exists. Backend lint and tests pass without a real harness.
- [ ] Task 9 and Task 10 own real agent-run CLI correlation checks. Task 11 owns the all-command audit review in the complete release. No native check blocks Task 6 completion.

### Likely Files / Artifacts Affected

Existing CLI dispatch/tests; proposed audit, lifecycle, retention, and retirement command code using Task 4's local record operations.

+++
```

### NEW: Task 7

Title: `Task 7: Add safe one-time installation and removal`

- Parent: ACT-6.
- Team: Actalog.
- Project: Actalog — Product.
- Labels: Product only.
- Status: team default; do not set.

Full exact description:

```markdown
First release. Part of Tasks 1–11.

Parent: [ACT-6](https://linear.app/actalog/issue/ACT-6/epic-harness-agnostic-session-interception).

Install and remove verified local integrations without changing how users launch their agents. Preserve unrelated configuration and retained records. Make setup and removal callable without terminal-only assumptions. Resolve the removal command and configuration ownership question before implementation.

+++ Agent notes

### Objective

Install and remove verified local integrations without changing launch commands.

### Relevant Requirements and Context

First release. Depends on Tasks 1 through 6. This task owns per-OS setup/removal and configuration ownership, not release tooling, telemetry separation, or the audit engine. Task 9 and Task 10 own actual surface registrations and native proofs.

- Traces to: Zero friction acceptance; installation portions of ACT-54 through ACT-57; Comments 1, 4, 5; INST-1, TQ-2-1, TC9, TC10, TC11, SEC-1.

### Dependencies / Prerequisites

- **Hard:** Task 5, Task 6.
- **Soft:** None.
- **Parallel with:** None in this execution group.
- **Gate:** Resolve TQ-2-1 before installer implementation. Preserve unclear ownership rather than overwrite it.

Dependency rationale: Task 5 supplies verification and pin operations. Task 6 supplies audit and lifecycle operations, with Tasks 1 through 4 already in its prerequisite chain. These direct edges preserve all six required upstream tasks without adding native adapter gates.

### Questions to Answer Before Starting

**TQ-2-1, deferred and open:** What exact removal command and default configuration scope should users get? How should init distinguish user/project ownership and report conflicting managed entries? Resolve before Task 7. If ownership is unclear, report it and leave the file unchanged. [DEFERRED — will ask before Task 7 execution]

### Implementation Notes

Implement install, setup, and removal as callable operations used by `actalog init` and a future desktop app. Do not build that app or a speculative desktop framework. Per-OS implementations may differ. Avoid added friction, including macOS Background Items Added. Install no launchd/systemd service file and enable no linger. Use Task 5 for signature/checksum validation, pins, and binary drift; own config-entry manifests and drift detection. Use Task 6 for CLI audit and lifecycle. Make configuration replacement atomic and preserve unrelated entries and user edits. Use representative fake hook and MCP registrations now; add actual adapters in Tasks 9 and 10. Do not enable native failure blocking.

### Definition of Done

- [ ] Fake hook/MCP client setup/removal tests pass on supported OS paths. Repeated setup/removal is safe; invalid input, ownership conflicts, and interrupted writes preserve a valid prior config. Removing one integration preserves others.
- [ ] Verification runs before installation. Bad signatures/checksums reject install; installed bytes get a hash pin. Locally supplied artifacts require no customer network call.
- [ ] Callable operations have no terminal-only assumption. Per-OS tests show no OS service files, linger, or macOS Background Items registration. Real OS/user-experience checks remain in Tasks 9, 10, and 11.
- [ ] Fake registrations prove binary/config drift diagnostics and audit-gap reporting where possible. Doctor identifies the problem without claiming same-UID tamper prevention.
- [ ] Init/removal invoke Task 6 audit operations and preserve retained records and unrelated user data. Relay startup stays lazy; setup does not install a persistent service.
- [ ] Backend lint/tests pass. Completion requires only conformance, fake clients, and installer fixtures; actual Claude Code/Grok Bot registration and launch checks belong to Tasks 10 and 9 and Task 11.

### Likely Files / Artifacts Affected

Existing CLI entry points; proposed installer/remover, config ownership manifest, atomic update, and doctor tests. No OS service definitions or desktop app.

+++
```

### NEW: Task 8

Title: `Task 8: Add bounded local feedback delivery and MCP pull`

- Parent: ACT-6.
- Team: Actalog.
- Project: Actalog — Product.
- Labels: Product only.
- Status: team default; do not set.

Full exact description:

```markdown
First release. Part of Tasks 1–11.

Parent: [ACT-6](https://linear.app/actalog/issue/ACT-6/epic-harness-agnostic-session-interception).

Deliver bounded local feedback and provide MCP pull through the shared local path. Prove delivery with fake clients and a local test producer. Do not add an evaluator. This is the required local MCP feedback server, not the optional ACT-61 proxy. Resolve feedback limits before implementation.

+++ Agent notes

### Objective

Provide feedback and explicit MCP correlation with independent client tests.

### Relevant Requirements and Context

First release. Depends on Task 4, Task 6, and Task 7. Includes the local MCP server and shared skill bundle. This is not ACT-61. Task 8 can finish without real Claude Code or Grok Bot.

- Traces to: FB-1, SEC-1, CQ2, CQ7, ARCH-1, OSS-1, BLOCK-1, TC1, TC7, TC11, TQ-4-1; ACT-53 and Comment 4.

### Dependencies / Prerequisites

- **Hard:** Task 7.
- **Soft:** None.
- **Parallel with:** None in this execution group.
- **Gate:** Resolve TQ-4-1 numeric bounds before feedback implementation.

Dependency rationale: Task 7 supplies callable installation for shared MCP/skill assets. Its chain already supplies Task 4 records and Task 6 audit. Fake hook/MCP clients prove feedback independently; no real Bot or Claude session is a completion prerequisite.

### Questions to Answer Before Starting

**TQ-4-1, deferred and open:** Review numeric text/score bounds, expiry, capacity, and wait limits before feedback implementation. Use Task 1's channel evidence. These numeric limits are not approved yet. [DEFERRED — will ask before Task 8 execution]

### Implementation Notes

Use fixed scores, finding codes, and short bounded text rendered by local templates. Never execute feedback as code, approve actions, alter tool input, or change permissions. Own the per-session feedback store, delivery results, bounded waits, MCP tool schemas, and shared skills. `actalog_session_start` is the only session-key exemption. Other tools require the key, including `actalog_task_start`. Every action call additionally requires an open Actalog-issued task ID. Task 8 maps Task 4's deterministic lifecycle to tool calls over the two-call relay contract; it adds no relay RPC. A local test producer seeds feedback through test support. Task 9 supplies the Bot-specific cooperative skill and Task 10 maps real hooks.

### Definition of Done

- [ ] A local producer's message reaches a fake next-hook client and fake MCP client, not only a store read. Configured synchronous waits honor their deadline and fail open. Late feedback keeps its session/event link.
- [ ] Tool schemas and fake calls enforce the session key on every tool except bootstrap. Missing, unknown, stale, and other-session keys fail with a specific error, bootstrap guidance, and a retry instruction. Keys are never described as authentication.
- [ ] `actalog_task_start` returns random unguessable IDs from Task 4. Tests cover chat/routine/webhook/X-tag/email trigger data, optional native run IDs, and verbatim instructions only with opt-in. Action calls reject missing/unknown/closed task IDs with guidance. No semantic task assignment occurs.
- [ ] Reject malformed, over-limit, foreign-session, stale, and duplicate feedback. Record every sent normalized event and injected feedback item in a user-readable local record. A retired or unconfirmed binding cannot receive feedback.
- [ ] A local fixture tests one-pending-event block with session/event binding, expiry, and stale/foreign/replay rejection. No classifier chooses blocks. No hold/resume or rewrite is added.
- [ ] Shared MCP/skill assets install/remove through Task 7's callable operations using fake registrations. Failure, restart, concurrency, and Bot-isolation tests do not mix feedback or retry tools. Backend lint/tests and selected MCP runtime checks pass.
- [ ] Any contract change updates version and conformance together. Tasks 9 and 10 own real agent feedback delivery; Task 11 owns release verification. No real surface is needed to complete Task 8.

### Likely Files / Artifacts Affected

Proposed feedback store, renderer, MCP server, shared skill bundle, test producer, and conformance tests under `cli/` or the approved runtime package; Task 7 registration interface.

+++
```

### NEW: Task 9

Title: `Task 9: Integrate Grok Bot through the shared interface`

- Parent: ACT-6.
- Team: Actalog.
- Project: Actalog — Product.
- Labels: Product only.
- Status: team default; do not set.

Full exact description:

```markdown
First release. Part of Tasks 1–11.

Parent: [ACT-6](https://linear.app/actalog/issue/ACT-6/epic-harness-agnostic-session-interception).

Connect Grok Bot through a cooperative skill and a local MCP command on the Bot computer. Ask the Bot to report before and after high-impact actions and read feedback in the same turn. If it skips a report, Actalog sees no action. Keep that limit explicit and add no hosted Actalog service.

+++ Agent notes

### Objective

Deliver the approved cooperative Grok Bot capture and feedback path.

### Relevant Requirements and Context

First release. Depends on Tasks 1 through 8. PF2 explicitly permits self-reported coverage. The local MCP server runs as a command on the Bot's cloud computer. No Actalog-hosted service, remote MCP endpoint, or deferred proxy is required.

- Traces to: PF1, PF2, SURF-1, ARCH-1, FB-1, CQ3, TC7, TC9, TC11, AUDIT-1, SEC-1, INST-1.

### Dependencies / Prerequisites

- **Hard:** Task 8.
- **Soft:** None.
- **Parallel with:** Task 10.
- **Gate:** Use Task 1's verified local-command path and OS evidence. Stop for a scope decision if unavailable.

Dependency rationale: Task 8 completes the shared path. Its transitive closure includes Tasks 1 through 7. Task 10 is not a prerequisite. Sequence shared schema, registration, and fixture edits while keeping adapter-local work parallel.

### Questions to Answer Before Starting

Use Task 1's exact supported command/skill path and OS evidence. If that path is unavailable, stop for a scope decision; do not silently add a hosted endpoint.

### Implementation Notes

Add the Bot-specific skill to call MCP before and after high-impact actions, start tasks with the trigger/native run data it can see, and consume returned feedback in the same turn. Never claim a skill enforces calls. Persist one permanent key per Bot; do not use the shared computer/account as the session. Prefer a native Bot ID. If absent, use bootstrap with the Bot name and disclose its unprovable claim. Different Bots must not receive each other's feedback. Use a local producer and safe temporary action targets. Preserve normal Bot entry points such as chat, routine, webhook, X tag, and email where Task 1 verifies them. Verify independent trigger evidence for an Actalog-started routine separately from action self-report.

### Definition of Done

- [ ] On the real Bot computer, install the MCP command and cooperative skill, run the normal workflow, and remove them cleanly without unrelated configuration loss. Setup/removal uses Task 7 and passes actual signature/checksum/pin checks.
- [ ] A real reported high-impact action produces correlated before/after records and receives producer feedback in the same turn. Test cooperative user exchanges and multiple steps with required opt-ins. State which baseline next-hook/synchronous channels do not exist; do not claim automatic next-answer injection.
- [ ] Deliberately skip an MCP report and show that Actalog receives no action event. Acceptance and user docs explicitly say the Bot reports on itself and skipped actions are invisible. No claim of complete independent prompt/reply/tool coverage or enforced native block is allowed.
- [ ] Real calls prove per-Bot key persistence/isolation, bootstrap fallback, random open task IDs, invalid-key/task error-and-retry guidance, retirement, and retained records. Use Task 1's Actalog-started routine-webhook probe evidence to check pre-issued task linkage separately from self-report. Do not ship an outbound webhook integration in this local-only release.
- [ ] Test MCP pull, bounded feedback, late/stale/foreign feedback, restart/spool/idle behavior, and off/on using this real integration. Exercise one-event block only where Task 1 proves a supported mechanism; otherwise record it as unavailable, not enforced by a skill.
- [ ] Agent-run CLI records correlate only with real evidence; otherwise they are unbound. Include init, doctor, off, removal, and failure cases where callable. Record best-effort attribution and actual gaps.
- [ ] Real startup, capture, MCP, errors, shutdown, and removal send no off-machine Actalog traffic with the telemetry token absent or set. Failures leave the Bot free to continue. Run common conformance and selected runtime/native checks. Task 11 reviews the full release evidence.

### Likely Files / Artifacts Affected

Proposed Grok Bot cooperative skill/adapter, actual MCP-command registration through Task 7, native integration tests, and compatibility evidence. No hosted service or marketplace integration.

+++
```

### NEW: Task 11

Title: `Task 11: Align design and architecture with the delivered model`

- Parent: ACT-6.
- Team: Actalog.
- Project: Actalog — Product.
- Labels: Product only.
- Status: team default; do not set.

Full exact description:

```markdown
First release. Part of Tasks 1–11.

Parent: [ACT-6](https://linear.app/actalog/issue/ACT-6/epic-harness-agnostic-session-interception).

Match the canonical design and architecture to the delivered first release. Review both real integrations and all required evidence. Sign and verify the actual release artifacts. Establish contract v1 only when the release checks pass.

+++ Agent notes

### Objective

Align canonical references and close the first-release evidence gate.

### Relevant Requirements and Context

First release. Depends on Tasks 1 through 10. Task 11 verifies the actual complete release, including checks moved from the old core/install/feedback tasks. Later adapters update their own references; they do not delay this gate. Task 2 has already corrected only the conflicting product decisions.

- Traces to: Docs acceptance; ACT-53 documentation; ACT-54 through ACT-61 documentation portions; PF1, PF2, ARCH-1, SCOPE-1, SEC-1, TC1, TC7, TC8, TC9, TC11, INST-1.

### Dependencies / Prerequisites

- **Hard:** Task 9, Task 10.
- **Soft:** None.
- **Parallel with:** None in this execution group.
- **Gate:** Require all first-release evidence and actual artifact checks; do not accept unresolved required claims.

Dependency rationale: Tasks 9 and 10 supply both real integration evidence sets. Their prerequisite closure includes every earlier first-release task. Review the complete signed release and establish v1 here, not at relay or survey completion.

### Questions to Answer Before Starting

Which claims have actual conformance/native evidence? An unproved required claim blocks release. The explicit PF2 cooperative limit is not an unproved claim of complete coverage.

### Implementation Notes

Update `docs/design.md#interception`, `docs/architecture.md`, and `cli/docs/architecture.md` against delivered paths. Distinguish native Claude coverage from self-reported Grok coverage. Document lazy lifecycle, local-only startup, explicit session/task rules, retirement/retention, bounded feedback, permissions, and same-user tampering limits. Review every row of the completion trace table below. Assemble actual signed binaries/checksums through Task 5 and test installation through Task 7. Freeze the shared contract as v1 only at the first release. Keep command/environment inventories in manifests and schemas. Do not implement deployment, judge transport, desktop software, or future adapters in this task.

### Definition of Done

- [ ] Design and architecture match the delivered core/adapters and no longer prescribe a required alternate launch command. The CLI architecture links real implementation paths and does not label the health HTTP server as the relay.
- [ ] Documentation covers tested setup/removal, doctor, off/on, lazy lock/spool/idle behavior, privacy opt-ins, session-key/bootstrap/task rules, per-Bot limits, retirement/retention, feedback, one-event block limits, fail-open gaps, and all deferred integrations.
- [ ] Grok acceptance and docs explicitly state cooperative self-report and skipped-call invisibility. State the cloud-computer command placement and no hosted Actalog service. Do not relabel unavailable native channels as supported.
- [ ] Review all original-check trace rows. Tasks 1 through 8 have independent completion evidence; Tasks 9 and 10 supply every applicable native check. Require complete Claude Code coverage and the explicit cooperative Grok contract, not blanket full Grok coverage.
- [ ] Build/sign the actual first-release binaries through Task 5. Publish verifiable signatures and checksums, verify offline install and hash pinning through Task 7, and test actual binary/config drift warnings. Keep provenance/SBOM and auto-update claims out of release acceptance.
- [ ] Check every shipped local entry point, including defaults, hook, relay, CLI, MCP, startup, errors, and shutdown, with the telemetry token absent and set. Require no Actalog off-machine send and no exporter construction. Preserve scoped health-service regression evidence.
- [ ] Review actual per-OS setup/removal and no-friction evidence, including no macOS Background Items Added notice and no service files/linger. Review all-command audit, retained records, persistent off after restart, and on/retire behavior.
- [ ] Both PF1 scenarios have safe native/cooperative evidence and local producer feedback reaches the agent. Run the combined conformance suite and affected runtime checks. Establish v1 at release only after all evidence passes; earlier contract changes have matching version/test updates.
- [ ] Task 2's scoped product correction remains consistent. Future identity, recovery, and other unrejected goals remain intact. Document the ACT-8 first-remote-call mTLS/pinned-server/known-release trust gate as future work, not an implemented feature.

### Likely Files / Artifacts Affected

Existing `docs/design.md`, `docs/architecture.md`, `cli/docs/architecture.md`; implementation-owned compatibility, protocol, release, and evidence references. Task 2 owns `docs/product-decisions.md`; Task 11 checks it rather than broadening its edit scope.

+++
```

### NEW: Task 19

Title: `Task 19: Deliver remaining surveyed surfaces after the first release`

- Parent: ACT-6.
- Team: Actalog.
- Project: Actalog — Product.
- Labels: Product only.
- Status: team default; do not set.

Full exact description:

```markdown
After the first release. Gated on the Task 1 survey and completion of Task 11.

Parent: [ACT-6](https://linear.app/actalog/issue/ACT-6/epic-harness-agnostic-session-interception).

Prepare separate proposals for the remaining feasible integrations. Cover T3 Code, Orca, Warp, Claude Cowork, ChatGPT Desktop App, Claude Desktop App, Instinct, and Muse. Give every row an evidence-backed disposition. Do not implement these integrations as one combined task or assume new cooperative exceptions.

+++ Agent notes

### Objective

Prepare separate complete integrations for the remaining feasible ADEs and assistants.

### Relevant Requirements and Context

Deferred beyond first release. Covers T3 Code, Orca, Warp, Claude Cowork, ChatGPT Desktop App, Claude Desktop App, Instinct, and Muse. Depends on Task 1 and completed Task 11. This is a conditional breakdown package, not a combined implementation task.

- Traces to: SURF-1, ARCH-1, PF1, FB-1, CQ3, TC7, SEC-1.

### Dependencies / Prerequisites

- **Hard:** Task 11.
- **Soft:** None.
- **Parallel with:** Task 12, Task 13, Task 14, Task 15, Task 16, Task 17, Task 18.
- **Gate:** Approve separate per-surface scopes before later implementation; no platform creation is authorized.

Dependency rationale: Task 11 supplies the first-release gate and completed survey. This task creates proposed scopes, not adapters. Only a later implementation that actually needs the proxy gains a hard Task 15 dependency.

### Questions to Answer Before Starting

Which rows have feasible complete APIs? Decide unsupported rows explicitly. PF2 does not authorize new cooperative exceptions for other surfaces.

### Implementation Notes

Give each approved feasible integration a separate proposed subtask before implementation. Use Tasks 4 and 8, Task 7, and Task 6 contracts. If a row needs the later proxy, Task 15 becomes a hard gate for that implementation only, not for this breakdown. Do not create speculative implementation subtasks for unknown APIs. No platform mutation is authorized by this plan.

### Definition of Done

- [ ] Every named row has a scheduled, blocked, or excluded disposition with evidence and a reason.
- [ ] Every feasible row has a separate proposed subtask covering native capture, feedback, supported event-bound block, setup/removal, explicit session/task/CLI correlation, retirement, privacy, and complete coverage.
- [ ] Each proposal requires native/common conformance, normal-workflow checks, fail-open gaps, no uncertain-outcome retry, runtime checks, and compatibility updates before its adapter can be called complete.
- [ ] Remote sending remains gated by the separately reviewed ACT-8 boundary. This planning package does not claim that future adapters are already implemented.

### Likely Files / Artifacts Affected

Proposed per-surface specifications and compatibility dispositions. Future approved adapter packages/tests/registrations are outputs of those separate tasks, not of this breakdown.

+++
```

## E. Proposed issues outside ACT-6

- Build provenance and SBOMs. Produce the release evidence deferred by SEC-1.
- Signed auto-updates with rollback protection. Verify update authenticity and prevent rollback to an unapproved release.
- Managed enterprise installation. Address managed settings and installation ownership outside the first release.
- Sandbox isolation. Address the isolation work deferred by SEC-1.
- OCSF export. Add the enterprise event export deferred by CQ6.
- ACT-47 threat-model updates. Extend the existing issue for Actalog's own attack paths and trust limits.
- OTLP export. Add event export after the local-only release.
- Enterprise Action Recording. Investigate the later independent recording path for Grok Bot.
- Local-layer source publication, identity, records, reports, and report verifier. Plan the later publication work without adding identity to ACT-6.
- Optional MCP proxy, if excluded from ACT-6. Keep it as separate proposed work if the survey finds no current need.
- OS service-manager exploration, existing GitHub issue #110. Consider later service-manager options without adding service files or linger now. Reference: https://github.com/b-mendoza/actalog/issues/110.
- Grok Bot marketplace integration. Plan the post-ACT-8 integration and review any hosted-endpoint need separately.
- Desktop setup and configuration app. Provide terminal-free setup through the callable operations built in ACT-6.
- ACT-8 first-remote-call security boundary. Require mTLS, a pinned server identity, and reviewed known-release hash or attestation trust before remote traffic.
- xAI Partner Network application, business action only. Request a pre-action hook with feedback; do not create it as an ACT-6 engineering task.

## F. Local file change

After approval, the Phase 4 skill will update `docs/ACT-6-tasks.md`. It will add the playbook's workflow-level `## Jira Subtasks` table with one row per numbered task. It will add exactly one inline `Jira Subtask:` reference in each numbered task section. Each reference must match that task's table row and the verified Linear child key. The user-approved Linear adaptation keeps this Jira playbook vocabulary.

The table and references will use the mapping in section A. Task 8 will reference its own new child, not ACT-53. The Phase 4 skill must validate the remote links before recording the final handoff. This preview does not change the task plan, create children, update Linear descriptions or titles, or write to GitHub.
