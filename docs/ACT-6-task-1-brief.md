# Execution Brief - ACT-6 Task 1: Survey all integration surfaces, starting with Grok Bot

## Objective

Establish supported integration paths and their limits before production implementation. Survey all 13 surfaces, starting with Grok Bot. Run deep probes C01-C12, where relevant, only on Grok Bot and then Claude Code. Use an official-source desk survey for the other 11 surfaces. Produce evidence and disposable probes. Do not build production adapters.

## Relevant Requirements and Context

The user approved use of Jira playbooks for Linear. The `Jira Subtask: ACT-62` field and the `## Jira Subtasks` table identify Linear sub-issue ACT-62. They satisfy the orchestrated Phase 4 mapping requirement. They do not authorize platform calls. Task 1 has no hard or soft dependencies and no parallel task in this execution group. Priority is Risk=5, Complexity=4, Value-unlock=5, Dependency=5, Total=19/20.

Decisions Log iterations 1 and 2 in `docs/ACT-6-tasks.md` override conflicting text in both `docs/product-decisions.md` and `docs/design.md`. Iteration 2 takes precedence over iteration 1. Apply this override during Task 1 until Task 2, ACT-63, fixes the conflicting guidance. Do not apply stale firewall, mandatory approval, fail-closed, identity-layer, classifier, wrapper-launch, or first-commit open-source intent. Task 2 owns the narrow product correction. Task 11 retains alignment of design and architecture with the delivered result.

ACT-6 supplies capture, correlated local records, and feedback delivery. ACT-8 owns judging, evaluation, validation, and semantic task assignment. A supported block capability applies to one pending event only. Blocking, escalation, and human requests are least desirable outcomes. Actalog errors, timeouts, relay failure, and record-write failure must fail open and report gaps. There is no hold/resume, rewrite, or approval UI in this task.

The first release includes the shared integration layer, relay, installation/removal, CLI audit, Claude Code, and Grok Bot. PF2 approves cooperative Grok Bot coverage as an exception to complete integration. Verify this path without reopening that decision. The contract stays provisional until Task 11 establishes v1. Contract changes before release require a version-field and conformance-suite update together in the owning implementation task. This survey supplies inputs, not freeze approval.

Task 1 critique decisions TC1 and TC2 in `docs/ACT-6-task-1-decisions.md` revise this survey scope. Task 1 TC1 permits only the narrow xAI routine-webhook probe described below. Product SEC-1 stays unchanged. Task 1 TC2 limits deep probes to the two first-release surfaces. These task decisions are distinct from the plan-wide TC1 contract-version decision and TC2 fail-open decision.

Use this survey order:

1. Grok Bot
2. Claude Code
3. Cursor
4. Codex
5. OpenCode
6. T3 Code
7. Orca
8. Warp
9. Claude Cowork
10. ChatGPT Desktop App
11. Claude Desktop App
12. Instinct
13. Muse

Identify the exact vendor and product for ambiguous names during execution. An unknown API or inaccessible source is an evidence gap. The upstream snapshot matrix is a lead, not proof of support. LangGraph/LangChain, DeepAgents, and Python/TypeScript wrappers are outside the first release.

## Implementation Notes

Use current official sources during execution. Run supported-version deep probes C01-C12, where relevant, only on Grok Bot first and then Claude Code. For these two rows, record source URLs, retrieval date, product/runtime versions, exact input/output fields, probe procedure and result, and gaps. Keep independent observations separate from model self-report and unavailable Enterprise evidence.

For the other 11 rows, use an official-source desk survey. Record product identity, documented events and fields, local integration, feedback, coverage, privacy, and proxy need. Include source URLs, retrieval dates, documented versions, and gaps. Mark unobserved behavior "not observed". Documented support does not prove observed behavior. Distinguish supported, unsupported, unverified, and inapplicable. Give reasons for inapplicable paths. Keep all 13 rows.

An extra probe on a later surface requires a named shared-contract risk, an evidence goal, and a stop condition. Record these before the probe. Tasks 12-19 must collect fresh native evidence. This desk survey does not satisfy their execution checks.

For each surface, examine tool, shell, file, MCP, prompt/reply, and multi-step reasoning-session observations where applicable. Do not promise private chain-of-thought capture. Record capture events; next-hook, synchronous, and MCP feedback; one-event block; escalation signaling; installation/removal; normal launch; correlation; attribution limits; privacy; and coverage. Launch commands must remain unchanged. Check whether a later ACT-61 proxy is needed, without building it.

For Grok Bot, verify a cooperative skill that calls local MCP tools before and after high-impact actions. Use harmless scratch actions to test reported calls and deliberately skipped calls. Skipped calls are invisible to Actalog. Verify feedback returned in the same turn. Do not claim individual-plan pre/post-action hooks or automatic next-turn injection without evidence. Check the actual OS, local command launch, shared-computer isolation, and separate bindings for different Bots.

TC7 requires native IDs and explicit binding. The session key provides correlation, not authentication. All proposed Actalog MCP tools require it except `actalog_session_start`, which returns it. Missing, unknown, stale, or other-session keys must return fix guidance that points to bootstrap and asks for retry. Do not guess from the current directory or most recent session.

Claude Code uses its native session ID, shared by its main agent and subagents, with distinct agent IDs. Check session-key delivery on every hook event, including `SessionStart` with `source: compact`. Record gaps in event-specific context delivery instead of assuming every event accepts the same field. For Grok Bot, check whether a native Bot ID is visible to a tool call. Otherwise, survey permanent bootstrap binding by Bot name and state that this claim cannot be proved. A Bot's agent and session are the same; the shared computer or account is not its session.

Survey `actalog_task_start` with Actalog-issued random, unguessable task IDs. Record trigger types chat, routine, webhook, X tag, and email as schema inputs; this does not authorize live actions through those channels. Include any visible native chat/run ID. An action requires an open task ID. Missing, unknown, or closed IDs need fix guidance. Survey compact, clear/resume/fork linkage, late-event marking, live confirmed feedback binding, key retirement, and user-controlled retention. Retirement preserves records; deletion requires explicit choice. CLI linkage needs real evidence; otherwise mark it unbound.

The task requires independent trigger evidence from an Actalog-started routine webhook, with a task ID issued before the Bot runs. Task 1 TC1 permits a narrow probe exception for one user-approved test routine on the user's Bot. Use a synthetic task ID and synthetic input. Use a fixed call count approved at execution time. Send only from the user's machine to the xAI routine webhook URL. Send nothing to Actalog servers. Obtain separate execution-time approvals for the exact routine, payload, call count, and cleanup before the call. Remove the temporary setup and retain cleanup evidence.

This exception resolves the earlier traffic conflict and lets Task 1 complete after the required evidence checks pass. Product SEC-1 stays unchanged. A local fake cannot prove real vendor delivery. The permitted evidence proves trigger delivery only. It does not prove coverage of later actions. Keep self-report, simulation results, and independent vendor evidence separate.

For Grok Bot and Claude Code, probe local command launch, a private Unix socket, startup spool, concurrent-start lock, idle stop, and per-OS setup without OS services where relevant. The planned relay runs per user, with a 0600 socket, 0700 directory, and peer UID checks at both ends. Open no TCP/UDP listener. TC9 selects lazy start without waiting, a redacted private startup spool, a single-start lock, and idle shutdown. `actalog off` records first, stops capture, and persists across reboot until `actalog on`. Survey these capabilities with disposable test clients. Do not implement their production behavior. macOS and Linux are in scope; Windows and hosted multi-tenant Actalog are excluded. Avoid the macOS Background Items Added notice. OS-specific setup may differ.

Metadata is the default. Prompt, command, and file content each require separate opt-in. Redact before queues, spools, records, or sends. Use synthetic content in probes. Keep a user-readable record of captured data and feedback. OTel GenAI field mapping is a lead, not a stable external schema. Enterprise Action Recording and OTel export remain later work.

The following are user-supplied verified seeds. No linked page was fetched during this prep run. Re-verify all seeds during execution before using them as current evidence.

- [Claude Code hooks](https://code.claude.com/docs/en/hooks): handler types `command`, `http`, `mcp_tool`, `prompt`, and `agent`; `additionalContext` on `SessionStart`, `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `PostToolUseFailure`, `PostToolBatch`, `Stop`, and `SubagentStop`; command `async`/`asyncRewake`; `PreToolUse.permissionDecision` values `allow`, `deny`, `ask`, and `defer`; HTTP continues on failure unless `onFailure: block`; `SessionStart` after compaction has source `compact`; subagents share the session ID and have separate agent IDs.
- [Grok Bot](https://docs.x.ai/grok-bot) and [computer and apps](https://docs.x.ai/grok-bot/computer-and-apps): Cursor operates the cloud computer. All Bots on an account share it. Custom MCP can use a URL or a command on that computer.
- [Skills, routines, and automations](https://docs.x.ai/grok-bot/skills-routines-and-automations): skills and inbound routine webhooks are documented leads.
- [Inference hooks](https://docs.x.ai/grok-bot/inference-hooks), [teams and enterprises](https://docs.x.ai/grok-bot/teams-and-enterprises), and [approvals, security, and privacy](https://docs.x.ai/grok-bot/approvals-security-and-privacy): inference hooks are Enterprise-only and allow/deny before model calls. Tool calls are visible only after execution. Enterprise Action Recording/OTel export exists. No individual-plan pre/post-action hook was found in the seed verification. Native Bot ID and native chat/run ID visibility to tool calls remain unknown.
- The supplied local relay measurement was hook-to-Unix-socket p50 5.7 ms versus direct HTTPS p50 203.6 ms. Scratch code in `/tmp` may be gone. Re-measure the local path with a documented method. Keep the HTTPS value as historical evidence only; do not generate new off-machine Actalog traffic to reproduce it.

Execution-time user actions and approvals are required as follows. These are future probe gates, not approvals granted by this planning run.

- Ask the user to identify a vendor/product when official evidence cannot resolve an ambiguous name. Continue other survey rows while waiting.
- Ask the user to provide access or perform login and account setup for a probe that requires it. Prefer isolated test accounts and config directories. Do not purchase plans or Enterprise access. Record unavailable access as a gap.
- Before a probe changes real harness configuration, accounts, or data, show the exact change, scope, cleanup, and restoration steps. Obtain explicit approval at execution time. Use `/tmp` scratch projects and isolated configuration by default.
- Grok Bot probes on the user's real Bot account and cloud computer require explicit approval and user actions. The user must approve the target Bot, shared-computer scope, temporary MCP command and skill, harmless routine setup, and cleanup. The user must perform account-only setup and run prompts or triggers when tool access cannot do so. A cross-Bot test needs approved test Bots; do not create or delete real Bots silently.
- The user must approve any real-account lifecycle change, including retirement or deletion. Prefer synthetic lifecycle fixtures. Separate prompt, command, and file-content opt-ins remain necessary if real content is required.
- The narrow xAI routine-webhook probe requires separate execution-time approvals for the exact routine, synthetic payload and task ID, fixed call count, and cleanup. Approval of Bot setup alone does not approve that call. TC1 resolves the scope decision; this planning run grants no execution approval.

## Definition of Done

- Keep all 13 survey rows in the stated order. Run deep probes C01-C12, where relevant, only on Grok Bot first and then Claude Code. Supply URLs, versions, exact fields, probe evidence, and gaps for these two rows.
- Complete an official-source desk survey for the other 11 surfaces. Include product identity, documented events and fields, local integration, feedback, coverage, privacy, and proxy need. Record source URLs, retrieval dates, documented versions, and gaps. Mark unobserved behavior "not observed". Any extra later-surface probe needs a named shared-contract risk, an evidence goal, and a stop condition. Tasks 12-19 must collect fresh native evidence.
- Give separate conclusions for capture, next-hook/synchronous/MCP feedback, one-event block, escalation, setup/removal, unchanged launch, and complete coverage. Explain each inapplicable path.
- Verify the cooperative skill plus local MCP command on the Bot computer. Test reported and deliberately skipped harmless actions. State that skipped calls are invisible.
- Test independent routine-trigger delivery under the narrow TC1 exception. Use the user-approved test routine, synthetic task ID and input, fixed approved call count, and xAI routine webhook URL only. Obtain separate execution-time approvals and record cleanup evidence. This proves trigger delivery only. Do not substitute self-report or a fake for independent vendor evidence.
- Supply TC7 deep-probe evidence, where relevant, for Grok Bot and Claude Code native/session/subagent IDs, compact, clear/resume/fork, late events, CLI binding, and cross-Bot separation. For the other 11 rows, record official-source findings and mark unobserved behavior "not observed". Leave unknown linkage unbound.
- Establish a feasible complete Claude Code path and the approved cooperative Grok Bot path, or report an explicit release blocker. Do not silently replace either target or add hosted Actalog traffic.
- Record any later ACT-61 need and provisional contract inputs. Add no production adapter or permanent user configuration. Remove disposable probe configuration and report cleanup evidence.

## Likely Files / Artifacts Affected

This prep run writes only `docs/ACT-6-task-1-brief.md`. It leaves the file unstaged and uncommitted.

Execution may produce a compatibility matrix and evidence at an implementation-approved documentation/test location. No exact output location is approved by this brief. Disposable probes belong in `/tmp` scratch projects with isolated config directories. Keep evidence needed for review before cleanup. No product service, production adapter, or permanent user config change is part of Task 1.

Relevant guides read for preparation are `docs/product-decisions.md`, `docs/design.md`, `docs/architecture.md`, and `docs/agent/workflow.md`, `verification.md`, `testing.md`, and `code-design.md`. Before any service edit becomes necessary, read that service's `AGENTS.md` and `docs/conventions.md` and resolve scope first.

## Resolved Questions and Decisions

Readiness passes for ACT-6 Task 1 in orchestrated mode. All required task fields exist. Dependencies are satisfied because none are listed. The concrete ACT-62 relationship appears in both required upstream locations. No tracker verification or mutation was performed.

The task's product-identification questions are conscious survey work during execution. Unknown APIs are recorded gaps. They are not automatic planning blockers. CQ3 belongs to this survey. CQ5/TC7, TC1, CQ8/TC8, and TC9 are resolved decisions; historical numbering does not reopen them. TQ-1-1 is irrelevant because ACT-6 has no classifier. CQ4 belongs before Tasks 16/17/18. Removal-command and numeric-feedback questions belong to Tasks 7 and 8.

PF1/SURF-1 require the survey before production work. PF2 selects cooperative Grok Bot coverage. SCOPE-1/CQ2 reserve judging for ACT-8. BLOCK-1/TC2 require fail-open behavior. ARCH-1 selects a shared integration path and unchanged launch. FB-1 selects next-hook, bounded synchronous, or MCP feedback. SEC-1 prohibits product off-machine Actalog traffic. Task 1 TC1 permits only the narrow xAI routine-webhook probe, subject to separate execution-time approvals. It resolves the earlier traffic blocker without changing SEC-1. Task 1 TC2 limits deep probes C01-C12 to Grok Bot and Claude Code where relevant. The other 11 rows use an official-source desk survey. TC7 selects explicit correlation. TC9 selects lazy start. INST-1 permits OS-specific setup. The supplied probe restrictions govern execution approval. Required evidence may remain unavailable; report that limit without claiming task completion.

No external methodology fetch was needed to decide readiness. References fetched in this prep run: none. Seed URLs above are execution leads only.

## Constraints

- Execute only Task 1's agreed evidence survey and disposable probes. Apply the TC2 deep-probe limit and extra-probe gates. Do not advance to Task 2 or another task. Avoid unrelated files. Surface ambiguity instead of guessing. Treat downstream test and refactoring artifacts as authorities once produced.
- Make no purchases, send no emails, and perform no other real-world actions in probes. Use synthetic scratch actions for high-impact examples. Do not run destructive commands against real projects or accounts.
- Send no off-machine Actalog traffic except the narrow Task 1 TC1 xAI routine-webhook probe after separate execution-time approvals. Use only the approved routine, synthetic task ID and input, fixed approved call count, xAI webhook URL, and cleanup. Telemetry, remote MCP, judge calls, exporters, and other webhook probes remain prohibited. Product SEC-1 stays unchanged. Local Actalog on the Bot computer is allowed. The Bot's own normal service traffic is distinct from Actalog export.
- Do not change real harness configuration, accounts, or data without explicit execution-time approval. Do not treat current planning authorization as probe approval.
- Build first and open-source later. Do not add secrets, evaluation logic, production adapters, OS services, or permanent configuration. Check installed dependencies before any probe capability needs new code; prefer suitable maintained libraries only when integration is smaller than the code replaced.
- After the first blocked web fetch during execution, delegate the read to `codex`. Do not try alternate URLs, user agents, or scrapers to bypass the block. X posts require `grok` with `grok-4.6`. Quotes must come from retrieved content. This prep invocation permits no further delegation; it performed no web fetch.
- Run no probes and make no network or platform writes, commits, staging changes, or skill changes in this prep run. Write only this brief. Keep it on disk for downstream planning.
