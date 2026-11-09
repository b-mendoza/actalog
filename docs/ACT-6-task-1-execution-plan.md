# Execution Plan - ACT-6 Task 1: Survey all integration surfaces, starting with Grok Bot

## Codebase Summary

The validated input is `docs/ACT-6-task-1-brief.md`. ACT-6 and Task 1 match its path and title. The brief confirms no dependencies and a valid ACT-62 relationship. The user approved the Jira playbook for this Linear sub-issue. This plan makes no platform calls and does not read the raw task plan.

The brief carries Decisions Log iterations 1 and 2. Iteration 2 takes precedence. These decisions override conflicting product and design text until ACT-63 corrects it. Task 1 surveys capture, correlated local records, and feedback. ACT-8 owns judging, evaluation, validation, and semantic task assignment. Do not adopt the stale firewall, mandatory approval, fail-closed, identity-layer, classifier, wrapper-launch, or first-commit open-source intent. Task 11 owns final design and architecture alignment and the v1 contract.

Relevant inspected files and guides:

- `docs/product-decisions.md` and `docs/design.md` still describe conflicting policy, approval, wrapper-launch, and identity behavior. Use the brief's later decisions for this task. Do not edit these files here.
- `docs/architecture.md`, `cli/docs/architecture.md`, `cli/main.go`, and `cli/internal/config/config.go` describe the existing recovery CLI and health HTTP service. The inspected CLI has no integration relay or MCP entry point. Running it without arguments starts TCP HTTP and remote telemetry. Do not use that startup path for survey probes.
- `cli/go.mod` lists Go, UUID, validation, testing, and telemetry dependencies. `frontend/package.json` lists a React application with Vitest and Playwright. Neither manifest supplies an application MCP integration. Tooling dependencies do not prove runtime integration support.
- `cli/Taskfile.yml` defines lint and race-enabled tests. Frontend scripts define lint and tests. Task 1 does not change either service and does not need to start them.
- `docs/agent/workflow.md`, `verification.md`, `testing.md`, and `code-design.md` require narrow scope, verified references, direct behavior tests, and honest gaps. Read a service's `AGENTS.md` and `docs/conventions.md` before any newly approved service edit. No service edit is planned.

Task 1 decisions TC1 and TC2 in `docs/ACT-6-task-1-decisions.md` revise this plan. TC1 permits the narrow xAI routine-webhook check without changing product SEC-1. TC2 limits deep probes C01-C12, where relevant, to Grok Bot first and then Claude Code. The other 11 rows use an official-source desk survey. These task decisions do not replace the plan-wide TC1 contract-version or TC2 fail-open decisions.

The simplest approach is one evidence format, 13 product records, and small disposable probes for the two first-release surfaces. A production adapter, shared application helper, relay implementation, proxy, or permanent installer would exceed this task.

## Recommended Skills

None. Use this survey plan and the downstream test specification and refactoring recommendation once supplied. Do not invoke a production implementation workflow merely to collect evidence.

## Implementation Approach

### 1. Establish local evidence and execution gates

Use `/tmp/actalog-ACT-6-task-1/<run-id>/` as the execution root. Choose a unique run ID at execution and record the resulting absolute path in `evidence/index.md`. Use a private directory with mode 0700. Keep `evidence/` separate from `scratch/`, `configs/`, and `runtime/`. Do not create these directories in this planning run.

Evidence remains on the machine where each probe runs. An approved Bot-computer probe uses the same layout on that computer and records its actual absolute path and host label. Do not upload or automatically copy Bot-computer evidence off that machine. If review needs a transfer, request a separate scope decision for the redacted files and transfer method. A user summary remains self-report unless independent records support it.

No durable repository survey location is approved. If `/tmp` retention is insufficient, request approval for exactly `docs/ACT-6-task-1-survey/`, with `index.md`, `matrix.md`, `sources.jsonl`, `cases.jsonl`, and per-product evidence directories. Explain the retained data before writing there. Until approval, keep the evidence in the local temporary root. Retain `evidence/` for review after removing disposable executable files and configuration. Report that OS cleanup can remove temporary evidence. Do not promise durable storage.

Before execution, record these gates in `evidence/index.md` with approval state, exact approved scope, and pending user actions:

1. Confirm the local scratch root and inspect available runtimes and libraries. Do not run setup scripts that install shared Git hooks. Do not read secret environment files. Use command arguments or explicit local config files for probes. Add no environment variables or new environment readers.
2. Resolve a vendor/product name from official evidence. If that fails, ask the user and continue other rows. Never assign a guessed product to a survey row.
3. Obtain access and user login/account setup where needed. Use isolated test accounts and configuration directories when supported. Buy no plans or Enterprise access.
4. Before changing real harness settings, accounts, or data, show the exact delta, target, duration, scratch actions, cleanup, and restoration steps. Obtain explicit execution-time approval. Record the redacted prior state. Current planning authorization grants none of these approvals.
5. For Grok Bot, obtain explicit approval for the target Bot, its shared cloud computer, temporary local MCP command, temporary skill, harmless routine setup, and cleanup. Ask the user to perform account-only setup and prompts/triggers where necessary. Cross-Bot tests need separately approved test Bots. Do not create or delete real Bots silently.
6. Obtain separate approval for real-account retirement or deletion. Use synthetic lifecycle fixtures by default. Real prompt, command, and file content each need separate opt-in. Synthetic probe content is the default.
7. Apply Task 1 TC1 only to one user-approved test routine on the user's Bot. Obtain separate execution-time approvals for the exact routine, synthetic payload, fixed call count, and cleanup before the call. Record the xAI routine webhook URL as the sole approved destination without exposing its secret token. Issue a synthetic task ID before the Bot runs. Send only synthetic input from the user's machine to that URL. Send nothing to Actalog servers. Bot setup approval does not grant these approvals. Product SEC-1 stays unchanged. The earlier traffic conflict is resolved; pending approvals are execution gates.

Only public source reading and local disposable work within TC2 scope can proceed without those dependent approvals. Make no purchases, emails, destructive real-project commands, or other real-world actions. Permit no off-machine Actalog traffic except the approved TC1 call to the xAI routine webhook URL. Add no telemetry, exporters, remote Actalog MCP, judge calls, other webhook probes, TCP/UDP listeners, or OS services. Normal Bot vendor traffic is distinct from Actalog export. Local Actalog probes on the Bot computer are permitted only within approved Bot setup.

### 2. Define exact evidence and test records

Use one matrix row per product and one case record per behavior. Use separate source, procedure, observation, and conclusion fields. A model's account of its own calls is not independent evidence.

`evidence/matrix.md` has these columns in this order:

`row_id | vendor/product/edition | OS/runtime/product_version | source_ids | tool | shell | file | MCP | prompt/reply | multi_step_session | next_hook_feedback | synchronous_feedback | MCP_feedback | one_event_block | escalation | setup_removal | unchanged_launch | correlation_attribution | privacy | complete_coverage | ACT-61_need | case_ids | gaps`

Each capability cell contains `supported`, `unsupported`, `unverified`, or `inapplicable`, plus case/source IDs and a short reason. Explain every inapplicable path. No API found or no access means unverified unless authoritative evidence proves absence. Record documentation support separately from observed supported-version behavior. Mark every unobserved behavior "not observed". The other 11 rows must record product identity, documented events and exact fields, local integration, feedback, coverage, privacy, and proxy need. Link source URLs, retrieval dates, documented versions, and gaps through source records and row findings. Use the matrix capability status separately from the observation label. A documented supported path can still be "not observed". A row cannot imply complete coverage from cooperative reports alone.

`evidence/sources.jsonl` contains one record per retrieved source:

`source_id, row_id, exact_url, retrieved_at_utc, vendor_product, edition, documented_version, local_snapshot_path, claim, quoted_excerpt_or_null, evidence_limit, seed_reverified`

Keep quotations within source limits and copy them only from retrieved content. Record failed retrievals and unavailable Enterprise evidence. Seeds are not retrievals. Do not infer current facts from a seed.

`evidence/cases.jsonl` contains one record per attempted or pending case within the approved probe scope. Do not create a deep case suite for each desk-survey row:

`case_id, row_id, requirement_ids, evidence_kind, host_label, OS_version, product_version, runtime_version, source_ids, approval_reference_or_null, preconditions, procedure_path, exact_command_or_user_steps, typed_request_fixture_path_or_null, native_input_schema_path_or_null, observed_input_path_or_null, typed_expected_response_path_or_null, native_output_schema_path_or_null, observed_output_path_or_null, expected_behavior, observed_behavior, status, conclusion, evidence_paths, exit_code_or_null, started_at_utc_or_null, ended_at_utc_or_null, gap, cleanup_reference`

Use `evidence_kind` values `official-documentation`, `independent-observation`, `model-self-report`, or `local-simulation`. Use case status `pass`, `fail`, `blocked`, `not-run`, or `inapplicable`. These differ from capability status. A simulation pass applies only to the local mechanism. It never proves a vendor capability. Use null for unavailable observations, never invented payloads.

Each `evidence/rows/<row-id>/` contains `findings.md`, source snapshots, and `cases/<case-id>/` with `procedure.md`, input/output schemas, concrete typed fixtures, redacted observations, stdout/stderr, and results as applicable. Record exact vendor event/tool names, field paths, types, optionality, response fields, and error behavior after inspection. Preserve native and proposed Actalog fields separately. For an unknown field, record `unknown` and the missing evidence. Do not turn a proposed field into an observed API fact.

Build test payloads from concrete typed contracts at each call site. Serialize there and check errors. Reserve raw wire literals for dedicated wire-contract cases. Call the code under test explicitly in each test. Keep reusable machinery limited to transport and file handling. Do not build a generalized adapter framework.

### 3. Investigate Grok Bot first

Start with row 01. Re-verify its seed sources before using claims as current evidence. Resolve the actual OS, available local command runtime, MCP transport, and account plan. Record whether Cursor operates the computer and whether Bots share it. Check local command launch and isolation without changing the user's normal launch command.

After approval, install a temporary cooperative skill and local MCP command only in the agreed scope. Check installed libraries first. Use a compatible maintained MCP library if available and its integration is smaller than a custom protocol. If none qualifies, record the reason before making the smallest disposable protocol fixture. Do not add repo dependencies. Use standard runtime facilities for simple Unix socket and file probes rather than adding a service framework.

Run a harmless scratch action with explicit before/after MCP calls. Capture the independent local call log, action result, task ID, session key, feedback return, and the Bot's same-turn response. Run a deliberately skipped-call action in the scratch area. Keep an independent scratch action trace so its occurrence can be checked. Assert that Actalog receives no report for that skipped action. State that skipped calls are invisible. Do not describe cooperation as automatic or complete interception.

Test two approved Bots on the shared computer with separate explicit bindings. Inspect whether tool requests expose a native Bot ID and native chat/run ID. If not visible, test permanent bootstrap binding by Bot name as a proposed setup path. State that the tool cannot prove the claimed Bot identity. The Bot's agent and session are the same. A shared account, shared computer, current directory, or most recent session cannot identify that session. Use synthetic fixtures until real-account binding changes are approved.

Test same-turn MCP feedback separately from native next-hook or synchronous feedback. Do not claim individual-plan pre/post-action hooks or automatic next-turn injection without evidence. Keep Enterprise inference hooks, post-execution visibility, and Action Recording/OTel evidence separate from individual-plan findings. Do not acquire Enterprise access or implement export.

Run the narrow TC1 routine-webhook check only after its separate execution-time approvals. Use the exact approved test routine on the user's Bot. The routine must use synthetic scratch work only. Record the payload, fixed approved call count, cleanup steps, and approval references before sending. Keep the webhook secret out of evidence. Check that the destination is the approved xAI routine webhook URL. Send only from the user's machine. Do not follow a redirect to another destination or retry beyond the approved count.

Use a disposable Actalog trigger fixture to issue a random synthetic task ID before the Bot runs. Retain the redacted issuance time, exact synthetic input, send time, actual call count, response, independent vendor delivery evidence, matching native chat/run ID if visible, and bound local start record. A successful HTTP response alone does not prove Bot delivery. Keep any action trace separate. A local fake can test ordering and schema only. Self-report, a user-started routine, and a simulated webhook cannot satisfy the independent trigger check.

Stop after the fixed approved count. Stop earlier if the destination, payload, routine, or scope differs, or if a real action would occur. Report missing evidence instead of adding calls. Remove the temporary routine setup and other approved changes. Retain redacted cleanup and restoration evidence. The permitted evidence proves trigger delivery only. It proves no coverage of later actions. Product SEC-1 stays unchanged. Task 1 can complete once this and the other required evidence checks pass.

### 4. Survey the remaining rows in order

Keep all 13 rows and every matrix column. Run deep probes C01-C12, where relevant, only on row 01 Grok Bot and then row 02 Claude Code. For rows 03-13, use an official-source desk survey only. Record product identity, documented events and fields, local integration, feedback, coverage, privacy, proxy need, source URLs, retrieval dates, documented versions, and gaps. Mark unobserved behavior "not observed". Do not substitute a similarly named product.

Before any extra probe on rows 03-13, record a named shared-contract risk, an evidence goal, and a stop condition. This gate permits only a focused probe for that risk, not a full C01-C12 suite. Apply all other approval and traffic limits. Tasks 12-19 must collect fresh native evidence. Desk-survey evidence does not satisfy their execution checks.

| Order / row ID       | Surface             | Deep-probe or official-source desk-survey focus                                                                                                                      |
| -------------------- | ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 01 / grok-bot        | Grok Bot            | Cooperative skill, local MCP command, shared computer, explicit Bot binding, skipped-call blind spot, same-turn feedback, narrowly approved real routine trigger.    |
| 02 / claude-code     | Claude Code         | Re-verify hook types, event-specific response fields, session/subagent IDs, compact bootstrap, fail-open defaults, and complete path feasibility.                    |
| 03 / cursor          | Cursor              | Identify edition and runtime. Inspect documented hooks and local MCP, event timing, IDs, and uncovered actions. Do not infer full coverage from MCP alone.           |
| 04 / codex           | Codex               | Identify the exact product and runtime. Inspect supported extension events, local MCP, lifecycle IDs, feedback, and coverage without assuming Claude hook semantics. |
| 05 / opencode        | OpenCode            | Resolve vendor/version. Inspect documented event/plugin and MCP paths, IDs, feedback, and install/removal limits.                                                    |
| 06 / t3-code         | T3 Code             | Identify version and provider arrangement. Distinguish T3 events from underlying provider events. Check main/child session correlation and tool coverage.            |
| 07 / orca            | Orca                | Resolve vendor/product first. Inspect supported local integration and lifecycle evidence. Ask the user if official evidence leaves the name ambiguous.               |
| 08 / warp            | Warp                | Identify product/edition. Inspect agent, terminal, command, file, and MCP observation limits and session binding.                                                    |
| 09 / claude-cowork   | Claude Cowork       | Verify exact runtime and computer boundary. Inspect supported local capture/MCP and setup constraints. Do not assume Claude Code hooks apply.                        |
| 10 / chatgpt-desktop | ChatGPT Desktop App | Identify OS/build. Inspect supported local integrations and IDs. Separate desktop capabilities from API or hosted connector capabilities.                            |
| 11 / claude-desktop  | Claude Desktop App  | Identify OS/build. Inspect documented local MCP and other extension paths. Separate desktop behavior from Claude Code and Cowork.                                    |
| 12 / instinct        | Instinct            | Resolve vendor/product and runtime. Inspect supported observations, feedback, and setup. Keep unresolved identity as a gap.                                          |
| 13 / muse            | Muse                | Resolve vendor/product and runtime. Inspect supported observations, feedback, and setup. Keep unresolved identity as a gap.                                          |

Start Grok Bot first. Run Claude Code deep probes after the Grok Bot deep probes. If an approval or access gate pauses Grok Bot probes, record the pause and continue permitted source reading. Do not reverse the deep-probe order. Keep the matrix in the stated order.

### 5. Run common behavior cases and TC7 checks

For Grok Bot and then Claude Code only, use case IDs `<row-id>-C01` through `<row-id>-C12`. Apply each case where relevant. For each applicable case, save the exact procedure, expected behavior, native fields, actual result, and evidence paths. Split subcases when outcomes differ. Unsupported or inapplicable cases still need a source and reason; blocked or not-run cases need the unmet precondition.

| Case | Test and required evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| C01  | Tool, shell, file, MCP, prompt/reply, and multi-step session capture. Run distinct synthetic actions and compare independent action traces with received records. Record missing and duplicate events. Capture no private chain of thought. Visible reasoning/session metadata does not imply private thought access.                                                                                                                                                            |
| C02  | Next-hook, bounded synchronous, and MCP feedback as separate subcases. Record exact response fields, delivery event, selected probe timeout, measured latency, and proof of live target binding. Report stale/late feedback. Escalation is a signal, not an approval UI.                                                                                                                                                                                                         |
| C03  | One pending-event block only, where supported. Block one harmless action, then show that an unrelated next action can proceed. Test Actalog error, timeout, relay loss, and record-write failure separately. Each failure must allow progress and report a capture gap. No hold/resume, rewrite, evaluation engine, or human approval flow.                                                                                                                                      |
| C04  | Install into isolated settings, start through the unchanged normal launch command, then remove. Save redacted before/after settings and prove restoration. Do not use `actalog run` wrappers. Any real config change needs prior exact-scope approval.                                                                                                                                                                                                                           |
| C05  | Bootstrap with native IDs where available. Test main/subagent IDs and explicit binding. All proposed Actalog MCP tools except `actalog_session_start` require its returned session key. Test missing, unknown, stale, and other-session keys. Expect bootstrap-and-retry guidance and no guessed attribution. The key correlates records; it does not authenticate a caller.                                                                                                     |
| C06  | Test `actalog_task_start` with random, unguessable Actalog-issued IDs. Define chat, routine, webhook, X tag, and email as synthetic trigger schema inputs only. Record visible native chat/run IDs. An action needs an open task ID. Missing, unknown, and closed task IDs need repair guidance and no false task association. Generate no live X or email action. Only the narrow TC1 routine-webhook check in C11 may send a remote webhook call after its separate approvals. |
| C07  | Compact, clear, resume, and fork as separate transitions. Record old/new native IDs and explicit parent/continuation links. Mark late events without rebinding them. Retire keys while preserving records. Test retention and explicit deletion only on synthetic data unless separately approved. Confirm feedback remains bound to the live target.                                                                                                                            |
| C08  | Two simultaneous sessions/Bots, including approved shared-computer Bots where available. Send crossed keys and feedback. Record rejection/repair and evidence of separate records. Test CLI linkage independently. If native linkage cannot be proved, mark CLI unbound.                                                                                                                                                                                                         |
| C09  | Metadata-only default. Use separate synthetic prompt, command, and file sentinels. Verify opt-ins independently. Check redaction before any queue, startup spool, record, or send. Inspect all probe outputs for sentinel leaks. Produce a readable capture/feedback record.                                                                                                                                                                                                     |
| C10  | Local transport and startup feasibility. Use the OS cases in step 7. Label disposable transport observations separately from vendor integration results.                                                                                                                                                                                                                                                                                                                         |
| C11  | Trigger ordering and independent origin evidence. For Grok Bot, run the narrowly permitted TC1 vendor routine-webhook check from step 3 after its separate approvals. Keep independent delivery evidence separate from local fixtures and later action traces. For Claude Code, use only applicable paths within the approved local scope. Other rows remain desk surveys unless the extra-probe gate is met.                                                                    |
| C12  | Remove temporary settings, skills, commands, sockets, spools, locks, and processes. Compare settings to the baseline. Retain only approved redacted evidence and record leftovers, ownership, and user steps.                                                                                                                                                                                                                                                                    |

These proposed Actalog tool names and fields are survey inputs, not existing APIs or a frozen contract. Capture resulting contract questions for the owning implementation tasks. A later pre-release contract change must update its version field and conformance suite together.

### 6. Establish Claude Code feasibility with event-specific evidence

For row 02, retrieve the official hook reference and verify each supplied seed against the supported tested version. Build a table with one row per documented hook event. Record input schema, native session ID, distinct agent ID if present, accepted response fields, session-key delivery path, feedback timing, and coverage gaps. Include `SessionStart` with `source: compact`. Verify delivery of the explicit session key on every hook event used by the proposed path. Do not assume that all events accept `additionalContext`.

Inspect the seed handler types `command`, `http`, `mcp_tool`, `prompt`, and `agent`; context on `SessionStart`, `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `PostToolUseFailure`, `PostToolBatch`, `Stop`, and `SubagentStop`; command `async`/`asyncRewake`; and `PreToolUse.permissionDecision` values `allow`, `deny`, `ask`, and `defer`. Inspect the seed HTTP failure default and `onFailure: block`. Survey documentation for HTTP without opening an Actalog HTTP listener. Execute only paths compatible with the local traffic boundary. Do not select fail-closed behavior.

Prove the native session is shared by main/subagents and distinct agent IDs preserve attribution. Exercise compact, clear/resume/fork, late events, feedback binding, and CLI linkage with real harness observations when approved. Report an explicit release blocker if a feasible complete Claude Code path cannot be established. A local fixture cannot close a native event or context-delivery gap.

### 7. Measure disposable local relay and per-OS feasibility

Use standalone scratch clients and a scratch relay fixture. Do not start the current application HTTP server or telemetry runtime. Use explicit config paths and arguments. No TCP/UDP listener, daemon installation, login item, launch agent, or system service is allowed.

For macOS and Linux, record OS version, runtime, commands, and separate results for:

- Per-user Unix socket with mode 0600 under a mode 0700 directory. Check peer UID at both ends using OS-supported credentials. Verify with actual permitted clients. If testing another UID needs privilege or a real account change, request approval or record the untested negative case. A forged UID field is not peer-credential evidence.
- Lazy start without waiting, private redacted startup spool, concurrent-start lock, and idle shutdown. Start concurrent scratch clients and count relay processes. Test slow startup, relay crash, unwritable records, and bounded spool behavior. Record chosen probe bounds as probe parameters, not product defaults. Confirm fail-open progress and explicit loss reports.
- Synthetic `actalog off` behavior that records the transition before stopping capture, plus state read by a fresh process to test persistence until `actalog on`. This fixture does not prove the nonexistent production command or actual reboot behavior. Use an approved disposable OS environment for reboot evidence, or mark that check unverified.
- Unchanged harness launch, setup/removal feasibility without OS services, and no added macOS Background Items entry/notice during observed setup. Record before/after evidence where observable. Missing OS access remains a gap; one OS result does not prove the other.

Measure hook-to-socket latency with monotonic timing, a recorded payload size, explicit timing boundaries, and recorded warmup/sample counts. Use 20 warmup and 200 measured samples as initial probe parameters. Preserve redacted raw timings and compute p50 and p95. Separate cold startup from warm runs. Record hardware/load context and errors. The supplied p50 values, 5.7 ms local and 203.6 ms direct HTTPS, are historical leads. Re-measure only the local path. Do not generate HTTPS Actalog traffic or treat this historical comparison as a current benchmark.

### 8. Reconcile evidence, release conclusions, and cleanup

Check that all 13 rows and all capability columns have evidence or explicit gaps. Check C01-C12 results, where relevant, only for Grok Bot and Claude Code. For the other 11 rows, check official-source desk-survey fields and "not observed" labels. Verify any extra probe has a named shared-contract risk, evidence goal, stop condition, and the required approvals. Keep documentation, independent observations, model self-report, and local simulations distinct. Produce separate capture, next-hook feedback, synchronous feedback, MCP feedback, one-event block, escalation, setup/removal, unchanged launch, and complete-coverage conclusions.

State whether complete Claude Code and approved cooperative Grok Bot paths are feasible. PF2 already accepts cooperative Grok Bot coverage. Do not reopen that choice or rename it complete coverage. Missing proof for either required path is an explicit release blocker. The earlier webhook traffic conflict is resolved by Task 1 TC1. Task 1 can complete when the narrow real webhook check and all other required evidence checks pass. Missing real webhook acceptance evidence remains an incomplete Task 1 check even when local fixture tests pass. Do not declare Task 1 complete while a required acceptance check remains blocked.

Record potential later ACT-61 proxy needs and provisional contract inputs without building them or freezing v1. Exclude LangGraph/LangChain, DeepAgents, Python/TypeScript wrappers, Windows, hosted multi-tenant Actalog, Enterprise recording/export, and permanent installation work.

Run the focused scratch behavior checks after probe changes. Retain invocation, exit code, output, and limits. No service lint/test run is required for an evidence-only task. If service edits become necessary, stop that portion, resolve scope, read its guides, and run the affected service lint after substantive changes. A later requested commit requires its suite first. This task grants no staging or commit authority.

Before cleanup, verify retained evidence contains no secrets or unintended content. Remove only run-owned scratch artifacts and approved temporary settings. Record the final process/config state and any failed cleanup. Leave the workflow planning artifacts on disk, unstaged and uncommitted.

## File-Level Strategy

Only `docs/ACT-6-task-1-execution-plan.md` is written by this planning run.

| Execution path                                              | Planned use and boundary                                                                                                                                    |
| ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/tmp/actalog-ACT-6-task-1/<run-id>/evidence/index.md`      | Record actual root, host, scope, approvals, inventory, completion status, release blockers, and cleanup. Retain for review.                                 |
| `evidence/matrix.md`                                        | Store exactly 13 ordered rows with separate capability conclusions and evidence links.                                                                      |
| `evidence/sources.jsonl`                                    | Store retrieved source records and seed reverification results.                                                                                             |
| `evidence/cases.jsonl`                                      | Store common and product-specific case records, including blocked and unexecuted cases.                                                                     |
| `evidence/rows/<row-id>/`                                   | Store source snapshots, exact schemas, typed fixtures, procedures, observations, and findings for that product.                                             |
| `evidence/relay/macos/`, `evidence/relay/linux/`            | Store OS-specific transport, security, timing, startup, and cleanup results. Do not copy one OS's result to the other.                                      |
| `scratch/`, `configs/`, `runtime/` under the execution root | Hold disposable probe code/tests, isolated settings, synthetic files, sockets, locks, and redacted spools. Remove after evidence review and cleanup checks. |
| `docs/ACT-6-task-1-survey/`                                 | Optional durable evidence destination only after an explicit execution-time scope approval. Not authorized by this plan.                                    |

These execution paths are proposed outputs, not files claimed to exist now. Do not change `cli/`, `frontend/`, root MCP settings, environment schemas, service manifests, skills, product/design guides, tracker state, or other task artifacts.

## Risks and Considerations

Seed references must be re-verified during execution. None was fetched in this planning run:

- https://code.claude.com/docs/en/hooks
- https://docs.x.ai/grok-bot
- https://docs.x.ai/grok-bot/computer-and-apps
- https://docs.x.ai/grok-bot/skills-routines-and-automations
- https://docs.x.ai/grok-bot/inference-hooks
- https://docs.x.ai/grok-bot/teams-and-enterprises
- https://docs.x.ai/grok-bot/approvals-security-and-privacy

Preserve all seed claims in steps 3, 6, and 7 as leads until retrieved evidence and supported-version probes confirm them. OTel GenAI mapping is also a lead, not a stable external schema. Do not perform fresh external research during this planning run. References fetched: none.

During execution, follow the brief's blocked-source route. After the first blocked fetch, delegate that read to `codex` rather than trying alternate URLs, user agents, or scrapers. X posts require `grok` with `grok-4.6`. This planning run delegates nothing. If execution cannot use the required delegated route, record the evidence gap rather than bypassing it. Quotes require retrieved content.

Shared Bot computers can mix session records and temporary settings. Use explicit per-Bot binding and approved test targets. Session keys provide correlation only. Do not describe unguessable task IDs as an authentication layer. Do not silently change the account-wide computer configuration.

Local simulations can conceal missing native hooks, attribution, or feedback delivery. Keep their status separate from vendor evidence. Redaction must precede all storage and transport. Probe cleanup must not delete retained records merely because a key retires. Destruction of retained evidence or real-account data requires explicit choice.

The source set, installed products, access, and OS availability are survey unknowns. They can limit conclusions. They do not justify broadening the release scope or replacing required targets.

## User Impact Assessment

| Choice                                                         | Concrete effect on the user                                                                                                                            |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Inspect supported paths before adapters                        | The user can see which actions Actalog can observe before relying on an integration.                                                                   |
| Accept cooperative Grok Bot with explicit limits               | The user gets the approved cooperative path and can see that skipped calls leave no Actalog record.                                                    |
| Require independent evidence for native coverage               | The user does not mistake a Bot's self-report or a local fake for complete coverage.                                                                   |
| Preserve unchanged launch and disposable settings              | The user can keep normal harness commands. Temporary settings have a defined removal path.                                                             |
| Keep capture and feedback local, with separate content opt-ins | The user's real prompts, commands, and files do not enter probe records by default. Only approved synthetic TC1 input goes to the xAI routine webhook. |
| Fail open and report gaps                                      | An Actalog failure does not stop the user's work. The record states where capture or feedback failed.                                                  |
| Use explicit session/task binding                              | Concurrent Bots and sessions avoid guessed record attribution. Unknown CLI linkage stays visible as unbound.                                           |
| Ask before real account/computer changes                       | The user controls which Bots, settings, routines, and lifecycle actions the executor can touch.                                                        |
| Run the narrow approved webhook check                          | The user can verify real trigger delivery. The evidence makes no claim about coverage of later actions.                                                |
| Limit deep probes to Grok Bot and Claude Code                  | The user gets first-release evidence sooner. All 13 rows remain visible, with documented support and observation gaps kept separate.                   |
| Retain only local temporary evidence by default                | The user can review local results. Durable retention needs a concrete approved destination.                                                            |
| Survey local transport separately on each OS                   | The user sees OS-specific setup and timing limits. Actual performance impact remains TBD until measurement.                                            |

## Blockers / Ambiguities

No blocker prevents this execution plan. The brief validates identity, task readiness, and dependency state. Unknown APIs and ambiguous names are planned survey questions, not unresolved prerequisites to planning.

Execution has these explicit gates and possible completion blockers:

- The narrow TC1 real routine-webhook check awaits separate execution-time approvals for the exact test routine, synthetic payload, fixed call count, and cleanup. The earlier traffic conflict is resolved. Product SEC-1 stays unchanged. No fake evidence can make the independent delivery check pass.
- Real Grok Bot account/computer probes await the stated approvals and user setup/actions. Claude Code and other real harness changes have their own exact-change approval gates. No such approvals are supplied by this plan.
- Unresolved vendor names require user identification if official evidence cannot settle them. Continue other rows while waiting. Unavailable plans, Enterprise sources, OS environments, or native fields remain explicit gaps.
- Failure to establish a complete Claude Code path or the approved cooperative Grok Bot path is a release blocker. Do not replace either target or add hosted Actalog traffic.
- Local evidence has a concrete temporary location. A repository copy or off-machine transfer needs the separate scope approval described above. Preserve local evidence while that decision remains pending.
