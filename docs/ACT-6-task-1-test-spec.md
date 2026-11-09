# Test Specification - ACT-6 Task 1: Survey all integration surfaces, starting with Grok Bot

## Test Framework and Conventions

This specification covers a survey and disposable probes. It adds no permanent tests, dependencies, production code, or configuration. No probe or vendor check ran during specification assembly. References fetched: none. The brief and execution plan have matching ACT-6 Task 1 identities. Their later decisions override conflicting product and design text.

Decisions Log iteration 2 takes precedence over iteration 1 and conflicting product docs. Task 1 TC1 and TC2 in `docs/ACT-6-task-1-decisions.md` revise this specification. They are distinct from the plan-wide TC1 contract-version and TC2 fail-open decisions. The user approved the Jira playbook for Linear. This run makes no platform calls.

Observed repository conventions:

- `docs/agent/testing.md` requires behavior checks that reach the relevant branch and detect a distinct regression. Test the runtime that runs the code. Assert observable decisions and error paths. Do not copy dependency internals into tests.
- `docs/agent/verification.md` requires checks against current files, honest failure reports, and explicit limits. Passing local checks cannot prove unavailable vendor behavior.
- `cli/internal/config/config_test.go` uses Go `testing`, external test packages, named table subtests, `t.TempDir`, and Testify `require` for setup and results. It includes invalid-input and secret-disclosure cases.
- `cli/internal/httpx/cors_test.go` calls the tested handler directly. It checks both output and whether delegation occurred. It uses `require` and callback assertions with `assert`. Its HTTP test transport is an existing service convention, not permission to open a probe HTTP listener.
- `frontend/src/shared/libs/ky/http-client.mod.server.test.ts` uses Vitest `test`, `expect`, typed `vi.fn`, fake timers, and timer restoration. `frontend/src/shared/middlewares/app-bindings/app-bindings.mod.server.test.ts` uses MSW, an unhandled-request error policy, and handler reset/close. These mocks prove local decisions only.
- `frontend/vitest.config.ts` separates Node server/tooling tests from happy-dom client tests. It restores mocks and unstubs globals. `frontend/src/tests/setup-test-environment.ts` performs React cleanup. `frontend/e2e/home.test.ts` uses Playwright user-visible assertions. Browser UI tests are not needed for this survey.
- `cli/Taskfile.yml` configures lint and `go test -race -cover ./...`. `frontend/package.json` configures Vitest, Playwright, and lint. These suites do not validate a new vendor integration. Neither service needs to run for this evidence-only task.

Use the available runtime on each probe host. Prefer its installed test tools and standard Unix socket/file facilities. If Go probes are selected, follow the observed direct-call and explicit-error style. If TypeScript probes use an already available Vitest installation, restore timers and mocks after each case. Do not install a framework or force a browser runtime onto command probes. Inspect installed dependencies before custom protocol work. Record why no suitable maintained, tested, documented, license-compatible library meets the runtime limits before writing a minimal disposable fixture. Do not add repository dependencies.

Keep tests and fixtures under the execution root's `scratch/`. Keep only transport and file mechanics reusable. Each test must call the behavior under test explicitly. Build each request and expected response from a concrete typed contract at its call site. Serialize there and check errors. Use raw payload literals only for dedicated wire-contract cases. Do not invent native schemas or claim proposed Actalog fields already exist.

## Test Groups

P0 covers required release evidence, traffic/privacy limits, attribution, fail-open behavior, and cleanup. P1 covers the other survey rows and local feasibility details. All definition-of-done items remain required regardless of priority. Use the plan's `<row-id>-C01` through `C12` identifiers for deep probes, where relevant, only on Grok Bot and then Claude Code. Split subcases for different results. The other 11 rows use an official-source desk survey. The groups below describe behavior, not implementation files.

### G1. Evidence supports each capability conclusion, P0/P1

Start Grok Bot first. Keep exactly this matrix order: Grok Bot, Claude Code, Cursor, Codex, OpenCode, T3 Code, Orca, Warp, Claude Cowork, ChatGPT Desktop App, Claude Desktop App, Instinct, Muse. If an approval or access gate pauses Grok Bot probes, record the pause and continue permitted source reading. Do not reverse the deep-probe order.

For each product, inspect tool, shell, file, MCP, prompt/reply, and multi-step session capabilities. Apply deep probes C01-C12, where relevant, only to Grok Bot and then Claude Code. Resolve the vendor, product, edition, OS, and runtime from official evidence. Ask the user if official sources cannot resolve a name. Keep unresolved identity as a gap. Do not substitute a similarly named product, API product, or underlying provider.

For the other 11 rows, require an official-source desk survey with product identity, documented events and exact fields, local integration, feedback, coverage, privacy, and proxy need. Require source URLs, retrieval dates, documented versions, and gaps. Mark each unobserved behavior "not observed". Keep documented support separate from that observation label. Record unknown fields without inventing a native schema.

Before an extra probe on a later surface, require a named shared-contract risk, an evidence goal, and a stop condition. Test the gate with each item missing. Expect rejection of the probe until all three exist and its other approvals and traffic limits are met. A focused exception must not become a full C01-C12 suite. Tasks 12-19 require fresh native evidence. Reject any claim that this desk survey satisfies their execution checks.

Automate local checks of the matrix and evidence records during execution:

- Require the plan's exact matrix columns, source-record fields, and case-record fields. Require stable source/case links, existing retained evidence paths, versions, host labels, procedures, dates, and cleanup references. Use explicit null values for unavailable observations.
- Require exactly 13 unique rows in the stated order. Require both deep-probe rows and all 11 desk-survey rows. Check the desk-survey fields above. Reject a missing field or row. Do not require a deep case suite for a desk-survey row.
- Capability values are `supported`, `unsupported`, `unverified`, or `inapplicable`. Require evidence and a reason for every conclusion. Explain each inapplicable path. No API found or no access means unverified unless authoritative evidence proves absence.
- Case status is `pass`, `fail`, `blocked`, `not-run`, or `inapplicable`. Evidence kind is `official-documentation`, `independent-observation`, `model-self-report`, or `local-simulation`. Preserve the distinction between these fields.
- Include pending and blocked cases. Missing observations cannot become a pass. A simulation pass cannot supply a vendor observation. A documentation claim cannot become an observed result.
- Check synthetic evidence records with a behavior claim absent from the cited official source, a proposed field presented as native, a seed presented as retrieved evidence, and an unobserved behavior presented as observed. Reject each claim. Keep it unverified or "not observed" as applicable. A supported documentary claim still needs its observation label. Review retrieved content to confirm that it supports the claim.
- Review support conclusions against retrieved content and actual probe output. Automated record validation alone cannot decide whether a source proves a claim.

For C01, compare distinct synthetic actions against an independent action trace and received records. Check event fields, ordering, missing records, and duplicates. Record exact vendor event names, paths, types, optional fields, response fields, and errors. Keep native fields separate from proposed Actalog fields. Capture no private chain of thought. Visible session metadata does not prove private reasoning access.

### G2. Cooperative Grok Bot calls expose their limits, P0

Run only after target Bot, shared-computer scope, temporary skill, local MCP command, scratch actions, and cleanup receive explicit execution-time approval. Confirm actual OS, runtime, plan, local launch support, and shared-computer behavior. Approval for one Bot does not cover another Bot.

- Given an approved scratch action and an open task, when the cooperative skill reports before and after it through local MCP, compare the independent local MCP log, action trace, session/task binding, and response. Expect the reported records and same-turn feedback to match the live target. A Bot statement alone is insufficient evidence.
- Given a distinct harmless action that deliberately skips both reports, confirm its execution through an independent scratch trace. Expect no corresponding Actalog call in the complete local call log. State that skipped calls are invisible. This case must prevent a complete-interception conclusion.
- Inspect native Bot ID and native chat/run ID visibility in actual tool inputs. If unavailable, survey explicit bootstrap by Bot name. Label that identity claim unprovable by the tool. A shared computer/account is not a session. For Grok Bot, its agent and session are the same.
- Keep individual-plan feedback evidence separate from Enterprise inference-hook and recording/export leads. Do not infer individual pre/post-action hooks or automatic next-turn injection. Same-turn MCP feedback does not prove either path.

These cases cover C01, C02, C05, C08, and C12. Synthetic Bot fixtures can test proposed binding rules only. They cannot close a blocked real Bot probe.

### G3. The narrow routine webhook proves independent trigger delivery, P0

Use two distinct C11 cases with separate evidence kinds and outcomes.

1. A local simulation may check that `actalog_task_start` issues a task ID before a simulated run, preserves trigger fields, and associates later synthetic records. Mark it `local-simulation`. It proves ordering and schema only.
2. The real Grok Bot case uses one user-approved test routine on the user's Bot. A disposable Actalog trigger fixture issues a random synthetic task ID before the Bot runs. Send the exact approved synthetic input from the user's machine only to the approved xAI routine webhook URL. Use the fixed approved call count. Record task-ID issuance time, payload, send time, actual count, response, independent vendor delivery evidence, a matching native chat/run ID if visible, and a bound local start record. A successful HTTP response alone does not prove delivery. A fake delivery, model self-report, or user-started routine cannot meet the requirement. Keep later action traces separate.

Task 1 TC1 resolves the earlier traffic blocker. Product SEC-1 stays unchanged. Obtain separate execution-time approvals for the exact routine, synthetic payload and task ID, fixed call count, and cleanup before sending. Bot setup approval alone is insufficient. Keep the webhook token out of retained evidence. Send nothing to Actalog servers. Allow no other off-machine Actalog traffic.

Check the send gate with local fixtures before the real call. Omit each approval in turn. Change the routine, payload, destination, or count separately. Expect no send. Reject redirects to another destination and retries beyond the approved count. Stop at the approved count, or earlier on a scope mismatch or possible real action. These local checks must make no remote calls. Missing delivery evidence must not cause extra calls.

Remove the temporary routine setup and approved changes. Compare the final state with the approved baseline. Retain redacted cleanup evidence and record leftovers or failed restoration. Missing independent delivery or cleanup evidence keeps the acceptance check incomplete. Pending approvals are execution gates, not an unresolved scope conflict. Keep unavailable observations null. Task 1 can complete after this and all other required evidence checks pass. A simulation, documentation, self-report, or passing trigger check cannot prove coverage of later actions.

### G4. Native Claude Code events support the required path, P0

Re-verify the supplied hook seeds against current official content and the tested version. Create an event table with native input schema, session/agent IDs, accepted response fields, key-delivery path, feedback timing, and coverage gaps. Include each documented hook event and explicit `SessionStart` with `source: compact`.

- Inspect handler types `command`, `http`, `mcp_tool`, `prompt`, and `agent`; command `async` and `asyncRewake`; and `PreToolUse.permissionDecision` values `allow`, `deny`, `ask`, and `defer`. These are seed claims until verified.
- Recheck `additionalContext` support separately for `SessionStart`, `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `PostToolUseFailure`, `PostToolBatch`, `Stop`, and `SubagentStop`. Do not copy one event's response schema to another. Prove explicit session-key delivery for every event used by the proposed path.
- Use approved real harness observations to check the shared main/subagent session ID and distinct agent IDs. Check compact, clear/resume/fork, late events, feedback binding, and CLI linkage separately.
- Inspect HTTP failure defaults and `onFailure: block` through documentation only. Open no Actalog HTTP listener and select no fail-closed configuration. Probe only local permitted paths.

C01-C08 need real event evidence where they establish native coverage. A fixture cannot close a native event or context-delivery gap. Failure to establish a feasible complete Claude Code path is an explicit release blocker.

### G5. Feedback and failure handling preserve progress, P0

For C02, split next-hook, bounded synchronous, and MCP feedback. Given a supported delivery path and live target, deliver distinct synthetic feedback. Check the exact accepted response field, destination session/task/agent, observable receipt, delivery event, timeout parameter, and measured latency. Inject stale or late feedback and confirm it cannot become feedback for another live target. Record unknown delivery evidence as a gap. Escalation is a signal only.

For C03, where one-event blocking is supported, block one harmless pending action and verify that it does not execute. Then run a distinct unrelated action and verify progress. Do not implement hold/resume, rewrite, judging, or an approval UI.

Separately inject Actalog error, selected timeout expiry, relay loss/crash, and record-write failure. Keep other guards valid so that each fault reaches the branch under test. Expect the action to proceed and a visible capture/loss gap through an available channel. Do not require a failed record sink to record its own failure. Save independent progress and loss evidence. Choose and record finite probe bounds before the run. These bounds are probe parameters, not product defaults. A local fault fixture proves the proposed mechanism only; native fail-open conclusions need native evidence.

### G6. Explicit correlation survives concurrent sessions and lifecycle changes, P0

Cover C05-C08 with typed synthetic fixtures, then separately collect approved native evidence.

- Bootstrap through proposed `actalog_session_start`. All other proposed Actalog MCP tools require its returned key. For each proposed tool, test missing, unknown, stale, and other-session keys with otherwise valid inputs. Expect bootstrap-and-retry guidance and no guessed attribution. Never fall back to directory, latest session, computer, or account. Keys correlate records; they do not authenticate callers.
- Survey `actalog_task_start` with Actalog-issued random, unguessable IDs. Inspect the ID-generation method and sample uniqueness. A finite uniqueness sample alone does not prove unpredictability. Treat chat, routine, webhook, X tag, and email as synthetic schema inputs. Only G3's narrow TC1 routine-webhook check may send a real trigger after its separate approvals. Send no other live channel actions.
- An action with an open task ID associates with that task. Missing, unknown, and closed task IDs require fix guidance without a false association. In each case, keep the session binding valid to isolate task-state behavior. Record any visible native chat/run ID.
- Run compact, clear, resume, and fork as separate transitions. Record old/new native IDs and explicit continuation/parent linkage. Check late events remain marked and linked to their original context. Do not reassign them to a fresh session.
- Retire a key and verify later use fails with fix guidance while existing records remain readable. Test retention and explicit deletion separately on synthetic records. A real-account lifecycle change needs its own approval.
- Interleave two sessions, crossed keys, and feedback. Confirm repair/rejection instead of cross-session records or feedback. Test two real Bots only after both targets and shared-computer changes receive approval. Mark unproved native identity as a limit even when fixtures pass.
- Test CLI linkage independently. Require native evidence for a binding. Otherwise keep CLI unbound. Check feedback targets a confirmed live binding after each supported lifecycle transition.

These tool names and fields remain proposed survey inputs. This task does not implement or freeze the contract.

### G7. Metadata defaults and redaction protect every output, P0

For C09, use distinct synthetic prompt, command, and file-content sentinels. With no opt-in, expect metadata only. Enable each content category separately and verify that the other two stay excluded. Real content requires a separate opt-in for each category.

Inspect redaction before each queue, startup spool, record, and send. Include error output, stdout/stderr, and retained evidence in leak checks. Retain safe metadata needed to interpret the check. A final redacted file alone cannot prove earlier buffers or transport were safe. Record each inspected stage or its evidence gap. Produce a readable local record of captured data and feedback. Do not collect secrets, read secret environment files, or promise private chain-of-thought capture.

### G8. Local transport and startup are feasible on each OS, P0/P1

For C10, use standalone disposable clients and a relay fixture. Do not run the existing CLI startup path, HTTP server, or telemetry runtime. Use explicit arguments/config files, with no new environment readers or variables.

- Check a per-user Unix socket mode 0600 under directory mode 0700. Verify actual peer UID at both ends with OS credentials and permitted clients. A forged payload UID cannot prove credential checks. If a different-UID negative case needs privilege/account changes, request approval or mark it untested.
- Start concurrent clients with a coordinated local start. Count relay processes and inspect the single-start lock. Check lazy start returns without waiting for relay readiness. Inspect the private redacted startup spool. Separate slow startup, concurrent start, relay crash, unwritable records, and full-spool cases. Record finite spool bounds and loss behavior. Expect fail-open progress and explicit losses.
- Check idle shutdown and later lazy restart. Record process/socket ownership and leftovers. Start no TCP/UDP listener, OS service, daemon installation, launch agent, login item, or hosted service.
- Simulate `actalog off` recording its transition before stopping capture. A fresh process must read off-state until synthetic `actalog on`. This proves fixture persistence only. Actual reboot persistence needs an approved disposable OS environment; otherwise mark it unverified. Do not claim a production command exists.
- Run separate macOS and Linux cases with actual OS/runtime versions. Verify permitted setup/removal with unchanged harness launch and no OS service. On macOS, record available before/after evidence for Background Items entries/notices. Missing visibility is a gap. A result on one OS cannot pass the other OS.
- Measure the local hook-to-socket path with monotonic timing, payload size, explicit start/end boundaries, hardware/load context, 20 warmups, and 200 measured samples as initial probe parameters. Preserve redacted raw timings, errors, and the p50/p95 calculation method. Separate cold startup from warm measurements. Set no invented performance threshold.

The supplied local p50 5.7 ms and direct HTTPS p50 203.6 ms are historical leads. Re-measure the local path only. Generate no new HTTPS Actalog traffic for this measurement. G3's narrow trigger exception does not permit a remote benchmark. Make no current performance comparison from the historical values.

### G9. Setup restores the approved state and conclusions retain gaps, P0

For C04/C12, snapshot the approved redacted baseline. Apply only the approved isolated temporary setup. Launch with the same normal command and arguments. Remove temporary skills, MCP commands, settings, processes, sockets, locks, and spools. Compare final settings and processes with the baseline. Remove only run-owned artifacts. Record failed cleanup, owners, and required user steps. Do not silently delete real Bots or retained evidence.

Check the final report has separate conclusions for capture, next-hook/synchronous/MCP feedback, one-event block, escalation, setup/removal, unchanged launch, and complete coverage. Report approved cooperative Grok Bot feasibility without calling it complete interception. Report any missing required Claude Code/Grok Bot proof as a release blocker. Check real webhook acceptance independently. Reject Task 1 completion if its required delivery or cleanup evidence is missing. The TC1 exception permits completion after all required checks pass. It does not permit later-action coverage claims.

Record potential later ACT-61 proxy needs and provisional contract inputs. Do not build a proxy or adapter. Note that a later pre-release contract change needs a version-field and conformance-suite update together in its owning implementation task. Final v1 belongs to Task 11. Judging, evaluation, validation, and semantic task assignment belong to ACT-8.

## Definition of Done Coverage

| Brief definition-of-done item                                                                      | Planned checks and evidence                                                                                               | Execution limits and gates                                                                                                                                                                                  |
| -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Keep all 13 ordered rows; deep probes C01-C12 where relevant only on Grok Bot, then Claude Code    | G1 row-count/order checks and G2-G9 deep evidence; URLs, versions, exact fields, procedures, results, and gaps            | Do not reverse the deep-probe order. Unavailable access/identity/OS remains an explicit gap.                                                                                                                |
| Official-source desk survey for the other 11 rows with all listed fields and "not observed" labels | G1 field/source checks and rejection of undocumented or false observation claims; review any extra-probe gate             | Extra probes need a named shared-contract risk, evidence goal, stop condition, and other approvals. Tasks 12-19 need fresh native evidence.                                                                 |
| Separate conclusions for all required capabilities and inapplicable paths                          | G1 record checks and G5/G9 conclusion review                                                                              | Schema completeness does not prove source accuracy or vendor behavior.                                                                                                                                      |
| Verify cooperative skill/local MCP, reported/skipped actions, and skipped-call invisibility        | G2 independent traces and same-turn response evidence                                                                     | Real Bot/computer setup and user actions need approval. Fixture success cannot close this item.                                                                                                             |
| Independent routine-trigger delivery under the narrow TC1 exception, with cleanup evidence         | G3 separate simulation and real vendor C11 records; approval/send-gate cases; independent delivery and restoration checks | One approved routine, synthetic task ID/input, fixed approved count, xAI routine webhook URL only. Separate execution-time approvals remain pending. SEC-1 stays unchanged. No later-action coverage claim. |
| TC7 native/session/subagent IDs, lifecycle, late events, CLI binding, cross-Bot separation         | G4/G6 fixtures and native observations only for the two deep-probe rows; G1 official-source findings for the other 11     | Unknown linkage stays unbound; unobserved behavior is "not observed". Real lifecycle and cross-Bot changes need approval.                                                                                   |
| Complete Claude Code and approved cooperative Grok Bot paths, or explicit release blocker          | G2/G4/G9 evidence review                                                                                                  | Missing required path proof is a release blocker. PF2's cooperative exception remains approved. No target substitution or hosted traffic.                                                                   |
| ACT-61 needs, provisional inputs, no production adapter/permanent config, cleanup evidence         | G9 report review, approved baseline comparison, run-owned process/file inspection                                         | Retain redacted evidence locally. Durable repo retention or off-machine transfer needs separate scope approval.                                                                                             |

A reliable specification can describe these gates now. It cannot clear them. TC1 resolves the earlier traffic conflict and permits Task 1 completion after all required evidence checks pass. A pending or blocked acceptance check still prevents completion, even when all permitted scratch cases pass.

## Notes for Task Executor

Use `/tmp/actalog-ACT-6-task-1/<run-id>/` with a unique run ID and mode 0700 during execution. Record its actual absolute path and host label in `evidence/index.md`. Keep `evidence/`, `scratch/`, `configs/`, and `runtime/` separate. No such probe directories are created by this specification run.

Use the plan's exact matrix and JSONL layouts in `evidence/matrix.md`, `evidence/sources.jsonl`, and `evidence/cases.jsonl`. Keep per-product findings and sources under `evidence/rows/<row-id>/`. Add schemas, typed fixtures, procedures, observations, and output only for permitted probes. Do not create a deep case suite for each desk-survey row. Keep OS results under `evidence/relay/macos/` and `evidence/relay/linux/`. Save invocation/user steps, exit code, output, timing, limitations, approval reference, and cleanup reference for every case. Pending cases need their unmet preconditions.

Before any real harness/account/data change, present the exact delta, targets, duration, harmless actions, cleanup, and restoration steps. Obtain explicit execution-time approval and record its scope. Prefer isolated accounts/configs and synthetic lifecycle fixtures. Ask the user to perform login, account-only setup, prompts, or triggers when required. Do not buy access, silently create/delete Bots, send emails, perform real-world actions, or run destructive real-project commands. Normal Bot vendor traffic does not permit Actalog export.

Permit off-machine Actalog traffic only for G3's narrow TC1 check from the user's machine to the approved xAI routine webhook URL. Require separate execution-time approvals for the exact routine, synthetic payload and task ID, fixed call count, and cleanup. Product SEC-1 stays unchanged. Send no telemetry, remote MCP, judge calls, exporters, other webhook calls, or traffic to Actalog servers. Keep Bot-computer evidence on that computer. Transfer of redacted evidence needs a separate approved scope and method. Repository retention at `docs/ACT-6-task-1-survey/` also needs separate explicit execution-time approval. Until then, retain local temporary evidence for review and disclose that OS cleanup may remove it.

Re-verify every supplied seed during execution before using it as current evidence:

- `https://code.claude.com/docs/en/hooks`
- `https://docs.x.ai/grok-bot`
- `https://docs.x.ai/grok-bot/computer-and-apps`
- `https://docs.x.ai/grok-bot/skills-routines-and-automations`
- `https://docs.x.ai/grok-bot/inference-hooks`
- `https://docs.x.ai/grok-bot/teams-and-enterprises`
- `https://docs.x.ai/grok-bot/approvals-security-and-privacy`

Record exact URLs, retrieval dates, snapshots, editions/versions, and reverification results. Treat OTel GenAI mapping as a lead, not a stable external schema. Distinguish unavailable Enterprise evidence and model self-report from independent observations. After the first blocked fetch during execution, use the brief's delegated `codex` read route. Do not try alternate URLs, user agents, or scrapers to bypass the block. X posts require `grok` with `grok-4.6`. If that route is unavailable, record the gap. Quotes require retrieved content. This specification run makes no fetches and delegates nothing.

Rerun focused scratch behavior checks after probe changes. Record the actual runtime invocation selected from installed tools. Do not invent a repository probe runner or report unrun tests as passing. No service lint/test run is needed for this Markdown-only survey specification. If service edits become necessary, stop that portion, resolve scope, and read that service's `AGENTS.md` and `docs/conventions.md`. Run affected-service lint after substantive changes and its suite before any later requested commit. No service edit, staging, commit, platform call, or skill change is authorized here.

Before cleanup, inspect retained evidence for leaks. Remove disposable executables/configuration and only run-owned scratch state after review. Keep planning artifacts and retained redacted evidence. Key retirement must preserve records; deletion requires explicit choice. Exclude production adapters, permanent setup, wrappers, OS services, Windows, hosted multi-tenant Actalog, LangGraph/LangChain, DeepAgents, Enterprise recording/export, and work on other tasks.

## Blockers / Ambiguities

None for producing this reliable specification. Future execution gates and possible release/completion blockers appear in the coverage table and executor notes. TC1 resolves the earlier webhook traffic blocker. The narrow real check awaits separate execution-time approvals for the exact routine, synthetic payload and task ID, fixed call count, and cleanup. Bot setup, real config/account/data changes, access, and other stated gates remain pending where required. This specification grants no execution approval and reports no vendor test as passed.
