# ACT-6 Task 1 draft integration survey

## Status and limits

Status: `COMPLETE` under amended scope; ACT-62 tracker completion pending user approval. T1-GAPS moves gaps 1, 2, 3, 4, 5, 7 to their owner tasks and accepts gaps 6, 8, 9 with their current provenance. Four OS checks remain user-deferred. No missing behavior was retested or proved. Requirements PASS; clean code PASS; architecture PASS WITH SUGGESTIONS, suggestion addressed without rereview; security PASS. All four fix counters are 0. ACT-62 last recorded In Progress. Done was not attempted because the user withheld approval. No tracker call ran. This is not a product-wide coverage guarantee.

Public sources and native results were collected on 2026-11-09 UTC. Grok Bot has verified, partial cooperative coverage from the coordinator's probes. Four isolated `claude -p` launches exercised Claude Code 2.1.319. Nine context-delivery events, one-event denial, combined failure handling and compact key re-injection have native evidence. Neither result proves complete coverage. The other 11 named surfaces remain not observed.

The user approved evidence retention and the completed bounded probes. This update inspects retained files only. It runs no probe, network request, CLI integration, account change or tracker/git action. Earlier Claude tests used normal configured authentication without credential copying and temporary project settings. The coordinator and user performed the Grok setup, webhook and cleanup. Their reports are not this worker's direct observations.

Original run root: `/tmp/actalog-ACT-6-task-1/20261109T034304Z/`. Native run root: `/tmp/actalog-ACT-6-task-1/20261109T045144Z/`.

Durable evidence is approved and retained under `docs/ACT-6-task-1-survey/evidence-20261109T034304Z/` and `docs/ACT-6-task-1-survey/evidence-20261109T045144Z/`. The standalone `grok-bot-*` files under the survey directory retain the coordinator's later evidence. This update performs no staging or git action. Original execution paths in source records are historical provenance, not a requirement to keep `/tmp`.

## Thirteen-row summary

Status labels describe the evidence, not whole-product certification. `verified, partial` means the listed native checks ran but other coverage is open. `doc-only` means official evidence supports a limited path. `blocked` means an integration contract or required evidence is missing. There are still 13 named surfaces. Muse has two product sub-rows, so the display has 14 product rows.

| Surface             | Product identified                                               | Capture events                                                                               | Feedback path                                                                      | Single-event block                                                                                            | Install/remove path                                                         | Status                           |
| ------------------- | ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- | -------------------------------- |
| Grok Bot            | xAI Grok Bot; individual and Enterprise differ                   | Before/after MCP reports observed; skipped reports absent; independent webhook task delivery | Same-turn MCP feedback observed; automatic next-hook injection unverified          | No individual pre-action enforcement; Enterprise deny concerns a model request                                | Account-wide command MCP and skill; removal reported by user/coordinator    | verified, partial cooperative    |
| Claude Code         | Anthropic Claude Code 2.1.319                                    | Nine core hook kinds observed; session/subagent fields and compact source recorded           | Model acknowledged nine event markers and rotated key; async output acknowledged   | One denied write absent; unrelated write succeeded; Read proceeded after combined missing/crash/timeout hooks | Scratch project settings only; normal claude command; probe setup removed   | verified, partial                |
| Cursor              | Cursor editor/agent; desktop and cloud differ                    | 21 documented tool, shell, file, prompt, session, subagent and workspace events              | Post-tool additional_context; permission messages; stop followup starts a new turn | Documented per-call deny; malformed permission output can fail closed                                         | User/project hooks and local stdio MCP; remove owned entries                | doc-only                         |
| Codex               | OpenAI Codex; local execution                                    | 14 documented lifecycle/tool/model events; explicit uncovered paths                          | Sync context, async next request, MCP hook result                                  | Documented pending-tool deny; not a complete enforcement boundary                                             | Trusted user/project hooks and MCP config; unchanged codex launch           | doc-only                         |
| OpenCode            | OpenCode V2 documentation                                        | Tool, shell, permission, prompt, context, model and HTTP hooks                               | Tool-result/context edits; session synthetic messages                              | Permission evaluate supports deny; configured deny is already final                                           | Persistent plugin and local MCP; remove owned entries                       | doc-only                         |
| T3 Code             | pingdotgg/T3 Tools T3 Code                                       | Provider actions shown by app; public capture subscription unverified                        | Outside-agent message queues next turn                                             | No public per-action block established                                                                        | Provider CLI plus outside-agent OAuth MCP; not a capture adapter            | doc-only                         |
| Orca                | Stably AI Orca at onorca.dev, confirmed by user                  | Chat displays tools, permissions and child tasks; native event schema unknown                | Provider MCP; exact callback unknown                                               | Not established                                                                                               | App-managed MCP/skills; no native installation test                         | doc-only                         |
| Warp                | Warp terminal/agent                                              | Cooperative MCP and terminal notifications; full capture unknown                             | MCP result; OSC display signal                                                     | Not established                                                                                               | Global/project stdio MCP and UI; session enablement may apply               | doc-only                         |
| Claude Cowork       | Anthropic Cowork; cloud/local deployment matters                 | Plugin hooks; six Team/Enterprise OTel event types                                           | Plugin/MCP path needs current runtime proof; OTel is not feedback                  | First-party current hook semantics not established                                                            | Desktop bridge/plugins; cloud connector is not a local listener             | doc-only                         |
| ChatGPT Desktop App | OpenAI ChatGPT with Chat, Work and Codex modes                   | Codex local hooks only where documented; all-mode capture unknown                            | Codex-local path only; cross-mode injection unknown                                | Codex-local gate cannot imply Chat/Work gate                                                                  | Local config applies to Codex environment; cloud orchestration differs      | doc-only                         |
| Claude Desktop App  | Anthropic Claude Desktop; standard and third-party builds differ | Local MCP extensions; standard Chat hook coverage not established                            | MCP results; third-party hook claims are deployment-specific                       | Standard Chat per-action gate unverified                                                                      | Local MCPB extension; remove only owned entry; plugin limits differ by mode | doc-only                         |
| Instinct            | Spear Street Technology assistant at instinct.com, confirmed     | No developer event contract found in retrieved pages                                         | Unknown                                                                            | Unknown                                                                                                       | No integration install contract established                                 | doc-only, integration unverified |
| Muse (Muse Code)    | Meta Muse Code at dev.meta.ai/products/muse-code, confirmed      | 17 documented lifecycle names; exact schemas incomplete                                      | Local MCP; batch/context facilities have limits                                    | Batch block does not prove one-event scope                                                                    | Local hook/MCP setup; required-server failure aborts run                    | doc-only                         |
| Muse (Meta Muse)    | Meta personal AI agent at ai.meta.com/muse, confirmed            | Consumer actions/Connectors described; no external capture contract                          | No external feedback schema established                                            | Consumer allow-once/deny is not a programmatic gate                                                           | External integration install/remove path unknown                            | doc-only, integration unverified |

Only the listed Grok Bot and Claude Code checks have native evidence. Other products remain **not observed**. `Unknown` is not proof that a capability is unsupported. Do not transfer Muse Code integration claims to consumer Meta Muse.

## Detailed records and fields

The full matrix uses the approved columns in this order:

`row_id | vendor/product/edition | OS/runtime/product_version | source_ids | tool | shell | file | MCP | prompt/reply | multi_step_session | next_hook_feedback | synchronous_feedback | MCP_feedback | one_event_block | escalation | setup_removal | unchanged_launch | correlation_attribution | privacy | complete_coverage | ACT-61_need | case_ids | gaps`

Read `docs/ACT-6-task-1-survey/current-matrix.json` for the current 13 named surfaces and two Muse product records. `current-sources.jsonl` and `current-cases.jsonl` link the retained evidence. The copied `evidence-20261109T034304Z/matrix.*` and original cases describe the first checkpoint; their blocked Claude cases are historical, not the current verdict. Current native Claude checks are in `evidence-20261109T045144Z/native-validation.json` and `hooks.jsonl`. Each capability keeps its status, reason and observation limit. Do not turn proposed Actalog fields into native APIs.

### 01. Grok Bot

Sources:

- https://docs.x.ai/grok-bot
- https://docs.x.ai/grok-bot/computer-and-apps
- https://docs.x.ai/grok-bot/skills-routines-and-automations
- https://docs.x.ai/grok-bot/inference-hooks
- https://docs.x.ai/grok-bot/teams-and-enterprises
- https://docs.x.ai/grok-bot/approvals-security-and-privacy

All six pages were retrieved and archived. They document a persistent shared cloud computer and command-launched custom MCP. The coordinator then collected the retained step 1-3, setup, P1-P5, webhook and CLI-assessment files. The raw log tails were inspected for this update, not accepted from their summaries alone.

The Bot reported Debian GNU/Linux 13.7, kernel 6.12.113+, Python 3.13.5 and Node v24.22.1. These are user-transmitted Bot shell results, not direct host inspection by this worker. The installed Grok Bot app version remains unknown. Setup evidence records an account-wide command MCP server with seven tools and a shared skill. The setup record says there is no per-Bot skill enablement in the tested UI. This differs from the earlier desk-survey inference; do not treat skill availability as a Bot isolation boundary.

| Probe              | Retained evidence                                                                | Conclusion and limit                                                                                                                                                                                                                                                                                                       |
| ------------------ | -------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P1/P2/P4 reports   | `grok-bot-probe-log-tail-p1-p5.jsonl.txt`; `grok-bot-probes-p1-p5-2026-11-09.md` | Requests and responses record before/after calls and unique feedback. The user-transmitted Bot replies report the same feedback in the same turn. This verifies the cooperative MCP path, not automatic capture.                                                                                                           |
| P3 skipped reports | Same files; complete P3 task-start/task-close interval in the tail               | No action-before/action-after rows appear for P3. The coordinator records that the skipped marker exists. Its raw file trace is not retained here. The action is invisible to Actalog; a task with no reports is not proof that no action occurred.                                                                        |
| P4/P5 separation   | Same files                                                                       | Test 1 used PID 271888 and Test 2 used PID 277940. A Test 1 key sent to Test 2's process returned bootstrap-and-retry guidance. This tests process isolation, not a shared-store in-process mismatch rule.                                                                                                                 |
| P6 concurrency     | P1-P5 narrative plus `grok-bot-webhook-log-tail.jsonl.txt`, rows at 06:48:59 UTC | Test 1's original PID returned after Test 2 started. The coordinator reports P6 uptime 2282.7 seconds. This supports two concurrent per-Bot MCP processes with persistent per-process state. It is not a full process census. The raw timestamp is 06:48:59, more precise than the narrative's approximate 06:44.          |
| MCP protocol       | P1-P5 raw tail, Test 2 initialization                                            | Client requests `initialize` with protocol `2025-11-25`; server answers that revision and receives `notifications/initialized`, then `tools/list`. Do not assume a stateless-only client.                                                                                                                                  |
| IDs                | Step 2/3 reports and both raw tails                                              | Bot shell `CURSOR_CONVERSATION_ID` equals Bot ID; `CURSOR_REQUEST_ID` changes between reported turns. Both are null in current and spawn-time MCP environments. The Bot supplies `native_bot_id` and `native_request_id` as tool arguments. `active-agent.json` stays on an unrelated stale ID. It cannot bind the caller. |

These results establish verified, partial cooperative coverage. There is no individual pre-action enforcement. A before-action MCP reply gives advice only. No automatic next-hook injection or complete prompt/reply capture was proved. Bot ID is the stable session identity; the returned fixture `session_key` is a binding token, not a new native session or authentication proof.

The routine reference documents `POST`, `Authorization: Bearer <key>`, and an optional JSON body. The completed TC1 check used one approved POST from the user's Mac to the vendor-issued `api2.cursor.sh/automations/webhook/…` URL. It used no redirect or retry. The local fixture issued `act6probe_cdb93ee307ed4af39da6ac767354f176` at 07:00:40 UTC before the send. The HTTP response returned `success: true` and `runUuid: 799b1a45-480d-4fa0-b315-5522b7141b7b`.

Independent delivery evidence is in `grok-bot-webhook-log-tail.jsonl.txt`, not just the HTTP 200. At 07:01:03 UTC, the existing Test 1 process received the unchanged synthetic ID in `actalog_task_start`, with `trigger: webhook` and native request ID `090c5898-8577-48d1-94e1-47e8e715a52e`. The tail also contains before/after responses, task close and `webhook-1.txt` with `ACT6_WEBHOOK`. The synthetic pre-issued `probe_task_id`, the fixture's later returned `task_id`, vendor `runUuid` and Bot-supplied `native_request_id` are distinct fields. No equivalence among them was proved. The routine bootstrapped a new fixture key for the same Bot in the same MCP process. Independent task delivery is verified; later actions remain cooperative. The retained receipt describes the approved execution, but it does not retain the exact approval messages or local negative send-gate tests.

Enterprise inference `session_id` is the opaque Bot ID shared across chats and members. Enterprise hooks inspect model requests, not individual pending tool actions. Their public HTTPS endpoint is not this release's local capture path. Enterprise recording and OTel remain out of scope.

Shared files, cookies and CLI state require explicit per-Bot binding. No account, computer, working directory or last-active file identifies a session. Native CLI linkage remains unbound. The unofficial CLI decision below does not change that evidence status.

### Grok cleanup provenance

The coordinator/user report supplied with this update says the MCP server, skill and routine were removed. The Bot confirmed `ACT6 cleanup done` for `/home/box/actalog-act6-probe` and `/workspace/act6-webhook-evidence.txt`. The coordinator reports deletion of the local webhook URL/key files. This is reported cleanup, not independent before/after configuration or process evidence. No final server-process census, configuration diff or raw Bot cleanup transcript was supplied. Do not infer that removing a connector proves every process exited. This worker made no cleanup action and retained the evidence files.

### 02. Claude Code

Required direct source: https://code.claude.com/docs/en/hooks.

The direct reference returned HTTP 403. The T3 `delegate_task` endpoint returned `parent_not_active`, so the prescribed codex read was unavailable. No alternate URL, user agent, scraper or repeated fetch bypassed the block. Context7 supplied partial CLI excerpts. Later SDK results were not treated as CLI proof. This source gap prevents exhaustive current-schema verification.

Partial CLI excerpts support `additionalContext` on SessionStart, SubagentStart, UserPromptSubmit, UserPromptExpansion, PreToolUse, PostToolUse, PostToolUseFailure, PostToolBatch, Stop, SubagentStop and PostModelSwitch. They are not a complete event list. Stop/SubagentStop context can continue a turn, subject to `stop_hook_active` and an eight-continuation cap. It is not silent key refresh. PostToolBatch `tool_response` is serialized model-visible content; do not copy PostToolUse's response assumptions. Saved context can replay on resume and can carry a stale key.

The original `hook-events.json` and `.tsv` are partial documentation audit records. The native follow-up used installed Claude Code **2.1.319**, `--setting-sources project,local`, empty strict MCP configuration and `--no-session-persistence`. It changed only the disposable project's `.claude/settings.local.json`. The CLI used its existing configured authentication. It warned that another auth source took precedence over the claude.ai login; no credential value was read, copied or changed. Thus the run does not prove OAuth-login selection.

Four top-level `claude -p` launches used Sonnet and low effort. One explicit native subagent ran. Compaction also emitted an internal agent's SubagentStop. Reported aggregate usage was $0.2465496 at the CLI's displayed rates; this is not a bill or subscription charge. Nine event kinds delivered unique markers that the model then reported. The prompt contained no marker values, and permitted tools could not read the hook code or marker ledger.

Native evidence root: `docs/ACT-6-task-1-survey/evidence-20261109T045144Z/`. Table paths below are relative to this root.

| Behavior                                  | Expected per available docs                                   | Observed                                                                                                                                                                                                                   | Evidence path                                           |
| ----------------------------------------- | ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| Native common fields                      | session_id, cwd, transcript_path; agent_id on subagent events | String fields present. macOS resolved cwd to /private/tmp. Main and explicit child shared session_id; child had distinct agent_id. Transcript paths were recorded, not opened.                                             | hooks.jsonl; native-validation.json                     |
| SessionStart and UserPromptSubmit context | additionalContext enters model context                        | Model reproduced both unique markers.                                                                                                                                                                                      | run-1.stdout.jsonl                                      |
| PreToolUse context                        | Event-specific additionalContext                              | Model reproduced the pre-tool marker. This does not inject a field into tool arguments.                                                                                                                                    | run-2.stdout.jsonl                                      |
| PostToolUse context                       | Event-specific additionalContext                              | Model reproduced marker after a successful action.                                                                                                                                                                         | run-2.stdout.jsonl                                      |
| PostToolUseFailure context                | Context after tool error                                      | Missing scratch-file Read failed; model reproduced its failure-event marker.                                                                                                                                               | run-2.stdout.jsonl                                      |
| PostToolBatch context                     | Batch context enters the model turn                           | Parent and child reported the marker.                                                                                                                                                                                      | run-2.stdout.jsonl; hooks.jsonl                         |
| SubagentStart context                     | Context targets the child                                     | Child reported the unique SubagentStart marker.                                                                                                                                                                            | run-2.stdout.jsonl; hooks.jsonl                         |
| Stop/SubagentStop context                 | Additional context can continue the conversation              | Parent and child acknowledged markers. The initial child fixture emitted repeatedly and reached the documented continuation cap. The later fixture emits once per agent.                                                   | run-1.stdout.jsonl; run-2.stdout.jsonl; hook-source.txt |
| Single-event denial                       | PreToolUse permissionDecision=deny prevents that action       | Denied scratch marker absent; separate allowed marker present. No hold/resume behavior built.                                                                                                                              | run-2.stdout.jsonl; native-validation.json              |
| Missing/crashing/slow command hooks       | Nonblocking hook errors permit progress                       | Read succeeded with missing command exit 127, crash exit 1 and timeout cancellation attached together. This proves progress after these combined faults, not an isolated latency bound for each.                           | run-2.stdout.jsonl; hooks.jsonl                         |
| Async command hook                        | Completion can be delivered on a later eligible turn          | Async audit record exists; model acknowledged ACT6_ASYNC_COMPLETED. asyncRewake was not tested.                                                                                                                            | async.jsonl; run-2.stdout.jsonl                         |
| SessionStart after compact                | source=compact and context delivery                           | Actual compact boundary, unchanged session_id, source compact, and acknowledged new key. First attempt disabled slash commands; the corrected run removed that flag.                                                       | run-4.stdout.jsonl; hooks.jsonl                         |
| Key re-injection                          | Latest live key must replace stale context                    | After a key rotation, the model identified the new key and named the previous value as stale. Both pre-compact and compact paths were tested. This is context transport, not authentication or a production key validator. | run-3.stdout.jsonl; run-4.stdout.jsonl                  |
| Other transitions/events                  | Need explicit native evidence                                 | Clear/resume/fork, late events, UserPromptExpansion, PostModelSwitch, HTTP/MCP handlers and full prompt/reply capture remain not observed.                                                                                 | native-validation.json                                  |

The native checks establish a usable local command-hook path for the tested events. They do not certify complete Claude coverage. No private thinking blocks are retained in the durable output. Session keys still require explicit caller/tool binding; a context marker alone cannot enforce an open task or authenticate a caller.

### 03. Cursor

Sources: https://cursor.com/docs/hooks and https://cursor.com/docs/context/mcp.

The hook reference documents 21 events, including `preToolUse`, `postToolUse`, `postToolUseFailure`, shell/file/MCP events, `beforeSubmitPrompt`, session/subagent events and `workspaceOpen`. Fields include `conversation_id`, `generation_id`, `hook_event_name`, `cursor_version`, `workspace_roots`, `transcript_path`, `tool_use_id`, `subagent_id` and `parent_conversation_id`. `session_id` equals `conversation_id` in the reference. This is not a privacy license to collect thought events or full transcripts.

Post-tool `additional_context`, pre-tool messages and `followup_message` have different effects. SessionStart is fire-and-forget. Ordinary hook failures may fail open, but malformed permission JSON/schema can block. Test adapter output before using it as a fail-open path. Cloud early read-only turns and unsupported cloud events prevent an all-mode completeness claim. Hook config version 1 is not the installed app version.

### 04. Codex

Sources: https://learn.chatgpt.com/docs/hooks and https://learn.chatgpt.com/docs/config-file/config-reference. The original developers.openai.com hook URL redirected to the first source.

The reference documents 14 events. Do not retain an older notify-only assumption. Native fields include `session_id`, `turn_id`, `agent_id` and `tool_use_id`. SessionStart sources include startup, resume, clear, compact and fork. Command and `mcp_tool` handlers execute; prompt/agent handlers are parsed but skipped in this reference.

Async output waits for a model request or next user turn. It does not start a turn and is discarded at session end. MCP handlers reuse a connection and do not initialize servers. Non-managed hooks need trust review. Hosted WebSearch, `write_stdin` follow-ups and specialized opt-outs are documented gaps. Thus complete enforcement is unsupported by this reference. A proxy does not inherently restore missing tool execution.

### 05. OpenCode

Sources: https://opencode.ai/docs/plugins/, https://opencode.ai/docs/build/plugins/server and https://opencode.ai/docs/mcp-servers.

Current direct pages describe V2 `@opencode/plugin`, `Plugin.define` and `ctx.<domain>.hook`. Older Context7 V1 examples are not interchangeable. Hooks cover tool `execute.before/after`, shell `create.before`, permission `evaluate`, and session prompt/context/model/HTTP paths. Permission fields include `sessionID`, optional `agent`, `action`, `resources`, `source`, `effect` and `message`. `effect` supports allow/ask/deny; configured deny can prevent the hook from running.

`ctx.session.synthetic` and keyed context offer feedback paths. MCP `_meta["ai.opencode/sessionID"]` may be absent and is not authentication. Current MCP setup uses `mcp.servers.<name>` and `disabled`. Full attribution and failure behavior still require native tests. Server plugins can see sensitive prompts, headers, environment and tool results. The mentioned V1 compatibility release is not a current V2 binary version.

### 06. T3 Code

Sources: https://github.com/pingdotgg/t3code and its `docs/user/outside-agents.md`, `docs/user/providers-claude.md`, and `docs/orchestration-v2/entity-ids-and-correlation.md`.

T3 runs separate provider CLIs. Outside-agent OAuth MCP is control ingress, not automatic observation of provider actions. Sending a thread message queues a later turn. The V2 RuntimeEvent document names app thread/run/node IDs and provider session/thread/turn references, but it is design evidence. It also permits weaker ordinal/fingerprint/synthetic correlation. None proves the released native TC7 contract. No current binary version or public all-action callback was established.

### 07. Orca

Candidate sources: https://github.com/stablyai/orca, https://onorca.dev/docs/agents/native-chat and https://www.onorca.dev/docs/cli/skills.

The user confirmed Orca at https://www.onorca.dev/. It runs provider agents in worktrees and displays tools, permission cards and child tasks. Provider MCP availability does not establish a native capture schema. A guessed hooks URL returned 404. A later search found another path, but no bypass fetch ran. Hook fields, feedback, per-action block and exact local setup remain gaps.

### 08. Warp

Sources: https://docs.warp.dev/agents/capabilities/mcp/ and https://docs.warp.dev/terminal/more-features/notifications/.

Local stdio MCP accepts `command`, `args`, optional `env` and `working_directory`. Global/project setup can retain normal app launch; project servers need session enablement. OSC9/OSC777 notifications are display signals, not tool interception. Public native tool/file/prompt callbacks and session IDs were not established. MCP logs can contain keys. Do not infer safe local logs from shared-env scrubbing. The MCP page reports a 2026-11-04 update, not an app version.

### 09. Claude Cowork

Sources are retained under `evidence/rows/claude-cowork/sources/`, including the current getting-started and plugin articles and https://claude.com/docs/cowork/monitoring.

Current help describes cloud execution with a desktop bridge. The detailed OTel reference also describes local/VM export. Keep these deployment scopes separate. Plugins document hooks and local MCP, but this run did not establish full current first-party hook parity with Claude Code.

Team/Enterprise OTel names `user_prompt`, `assistant_response`, `tool_result`, `api_request`, `api_error` and `tool_decision`. Fields include `session.id`, `prompt.id`, `event.sequence`, tool/permission details and account/device identity. It is outbound observation, not a blocking or feedback callback. It was not configured. Metadata can include email and folder paths; some older builds send content by default. The help lists cloud minimum 1.22209.3 and local minimum 1.1.4173, not this user's installed version.

### 10. ChatGPT Desktop App

Sources: https://learn.chatgpt.com/docs/quickstart, https://learn.chatgpt.com/docs/environments/local-environment and https://learn.chatgpt.com/docs/config-file/config-reference.

Current docs describe Chat, Work and Codex modes. Local environments are Codex-only. The local Codex hook path cannot prove Chat/Work capture or cross-mode identity. Cloud orchestration ignores local/plugin/command hooks except its separate admin MCP-hook path. Two relevant help pages returned 403. No bypass ran. Installed build and mode remain unknown.

### 11. Claude Desktop App

The exact source URLs and excerpts are in `evidence/rows/claude-desktop/findings.json` and `sources/`.

Local MCPB extensions support Node/Python/binary servers and `sensitive` manifest settings. Normal app launch need not change. First-party plugin docs say hooks and subagents do not run in standard Chat. Local plugin servers are limited to Cowork/Code, unlike Desktop extensions. A separate third-party deployment reference documents Chat hooks from 1.52386.0 and Code hooks from 1.32352.0. Those claims do not prove standard first-party behavior. It also excludes first-message title generation from plugin hooks. Native session IDs, standard Chat one-event blocking and full coverage remain unverified.

### 12. Instinct

Candidate sources: https://instinct.com and https://instinct.com/privacy-policy.

The user confirmed the assistant at https://instinct.com/. The retrieved pages do not establish a developer hook, local MCP, native event, ID or installation contract. This means unknown, not unsupported. The privacy policy covers connected communications and says disconnecting does not delete previously collected data. No version was stated.

### 13. Muse, two products

The user confirmed both products. They remain one named survey surface with two independent product sub-rows.

#### Muse Code

Sources: https://dev.meta.ai/products/muse-code, https://dev.meta.ai/docs/muse-code and https://dev.meta.ai/docs/muse-code/extending.

The newly supplied product URL returned HTTP 200 and identifies Meta's coding agent. It links to the Muse Code documentation. The product page lists macOS and Windows and an install command, but no CLI version. It does not itself document hooks or MCP. The earlier extending reference supplies the 17 lifecycle names and local MCP findings. Do not confuse model versions with a CLI version.

Exact hook schemas and failure semantics remain incomplete. Do not copy Claude Code's schema. Local MCP receives `MUSE_SESSION_ID`; CLI resume/export uses a session UUID. PostToolBatch blocking does not prove one-event scope. Required MCP-server failure aborts a run; optional-server failure warns and skips. Hooks and MCP tools are outside the sandbox. These are documentation findings, not observed native behavior.

#### Meta Muse

Source: https://ai.meta.com/muse/. The direct page returned HTTP 200. Its metadata and embedded JSON-LD FAQ identify the personal AI agent and describe browsing, purchases, document/image creation, Connectors, and background multi-step work. None of those actions was run.

The FAQ says: "You can choose to allow an action once, always allow it, or deny it." This is a consumer permission control, not an external Actalog callback or a proved programmatic one-event block. The retrieved content supplied no usable external event schema, hook API, MCP transport, session/agent ID delivery, feedback schema, integration install/remove steps or fail-open contract. All 17 integration capabilities remain unverified and not observed. Product-specific retention/training/deletion and proxy eligibility are also unknown. Muse Code's hooks and IDs must not be applied to this product.

Evidence: `evidence-20261109T034304Z/rows/muse-code-update/record.json` and `rows/muse-intended/`. Both product identities are confirmed; neither native integration was probed.

## Local mechanism evidence

The final macOS disposable suite passed 12 of 12 tests in 35.263 seconds, exit 0. Earlier runs also passed but are not additional independent products. The runtime inventory found Python 3.15.2 with no needed third-party socket package. Standard-library sockets, `fcntl`, `ctypes`, files, subprocess and unittest were sufficient. No dependency was installed and no MCP protocol server was implemented in this local fixture.

| Check                 | Observed result                                                                                                  | Limit                                                                    |
| --------------------- | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Private Unix socket   | Mode 0600 in 0700 directory; real getpeereid returned UID 501 at both ends                                       | Different-UID rejection not tested                                       |
| Concurrent lazy start | 16 coordinated clients; exactly one relay; clients finished before the 1.5-second startup delay                  | A disposable fixture, not native hook behavior                           |
| Startup spool         | Accepted 8 records, 458 bytes; reported 8 losses; rejected an oversized 8291-byte record                         | Bounds of 8 records/8192 bytes are test parameters, not product defaults |
| Fail-open faults      | Actual relay crash/stale socket, slow sink and EISDIR record-write failure preserved progress and reported a gap | No native action gate exercised; reply loss can cause duplicates         |
| Slow sink bound       | 800 ms sink delay against 500 ms socket timeout returned in 640.862417 ms including process startup              | Not a guaranteed 500 ms end-to-end product deadline                      |
| Idle shutdown         | Stopped and restarted lazily                                                                                     | No OS service or launch agent                                            |
| Privacy               | Metadata default; separate synthetic content opt-ins; sentinel redaction before queue/spool/wire/record          | Not a general production secret detector                                 |
| Binding               | Missing/unknown/crossed/retired/closed synthetic bindings added no false records                                 | No native ID, authentication or all-tool conformance proof               |
| Off/on                | Off recorded before state change; fresh processes saw state; on restored capture                                 | No real reboot or production actalog command                             |
| Cleanup               | 305 run-owned paths removed; no remaining fixture relay; scratch/runtime empty                                   | No real app configuration was touched                                    |

Latency used monotonic timing, 20 warmups and 200 measured samples for each path. The wire payload was 95 bytes; hook stdin was 136 bytes. Percentiles used nearest rank, `sorted[ceil(p*n)-1]`.

| Timing boundary                                                         | p50           | p95           |
| ----------------------------------------------------------------------- | ------------- | ------------- |
| Parent starts Python hook process through socket reply and process exit | 125.523125 ms | 161.391084 ms |
| Existing warm socket send through reply parsing                         | 1.032625 ms   | 1.828167 ms   |

Both paths include record append, not fsync. The host was Mac17,8, arm64, 18 logical CPUs and 48 GiB RAM. Load averages ended near 30.55/28.58/25.24. Cold completion was 118.51675 ms and readiness was 213.822 ms, each from one observation. These are local fixture measurements with different timing boundaries. Do not compare them as current native performance against the historical 5.7 ms local or 203.6 ms HTTPS seeds. No new HTTPS benchmark ran.

Linux, actual reboot, different-UID denial and macOS Background Items checks are **deferred by user, macOS first**. No TCP/UDP listener, OS service or remote Actalog runtime was created. Native Claude model calls used the existing configured vendor connection, as approved.

## Release and contract conclusions

- Capture, feedback and block are separate capabilities. MCP access alone does not establish action capture.
- Grok's cooperative path remains the approved first-release choice. Before/after calls, same-turn feedback, separate Bot processes and independent webhook delivery now have evidence. Skipped reports remain invisible. Caller identity is supplied by the Bot, not independently available to the MCP process. No individual pre-action enforcement is established.
- The tested Claude command-hook path, nine context-delivery events and compact re-injection have native evidence. Complete capture, other event kinds, resume/fork and tool-argument key binding remain open. The direct reference gap limits exhaustive schema verification.
- Session keys correlate records; they do not authenticate callers. An action needs an open task ID. Unknown native CLI linkage stays unbound.
- Late events must not be reassigned to a new live session. Resume can replay stale context. Retiring a key must preserve records. These are proposed contract requirements, not implemented behavior.
- Escalation means a signal. No hold/resume, rewrite, judge, evaluation engine or approval UI is part of this task.
- ACT-61 remains a later investigation. Prefer documented local hooks/plugins where available. A model proxy cannot automatically see every local or hosted tool action. It cannot prove Bot identity or recover an omitted cooperative report by itself.
- The contract is provisional. A later pre-release change must update the version field and conformance suite together. Task 11 owns v1. ACT-8 owns judging and semantic task assignment.

## Implications for Tasks 2–11

- The shared local record must accept writes from separate long-lived per-Bot MCP processes. Do not keep the cross-Bot record only in one process. P5 proves process-local rejection, not shared-store isolation.
- Support the observed MCP `initialize` handshake and protocol `2025-11-25`. A stateless-only implementation would not fit the tested client.
- Use the explicitly supplied Bot ID as the Grok session key for correlation, not authentication. Accept `CURSOR_REQUEST_ID` as Bot-supplied native run metadata, separate from the Actalog-issued task ID. The MCP environment supplies neither ID. Do not use `active-agent.json` as fallback identity.
- Issue the Actalog task ID before a routine webhook send. Carry it unchanged into the Bot's task-start call. Preserve vendor `runUuid` and native request ID separately. Repeated bootstrap must not create a different native Bot identity.
- Routine creation can use the tested Bot-driven confirmation flow. Keep approval, payload, fixed call count, destination and cleanup explicit. Account-wide MCP and skills need shared-computer scope. No production installer or routine was built here.
- Keep Claude's nine observed context channels and compact/key rotation separate from untested resume, fork and clear. Contract versions and conformance tests must change together. Task 11 still owns v1; ACT-8 still owns judging.
- GBOT-1 is an **internal-only** decision to pursue an unofficial `ScriptedAlchemy/grok-bot-cli` integration. It is not verified official support or a customer feature. The assessment records desktop-session decryption, internal gateway use, recurring breakage, a broken messaging endpoint and possible terms/account risk. Only designated, allowlisted people may use their own Grok accounts with informed consent. The module must be compiled only into internal builds, through a separate build tag or binary. GA customer binaries, signed customer artifacts and future open-source local layers must contain none of its code; CI must verify exclusion. An allowlist inside the internal build is an additional control, not the customer security boundary.
- Other GBOT-1 controls remain: local in-memory credentials with no disk/log/server export, method allowlisting, version gating, a local kill switch, fail-open behavior, replacement by official APIs, MIT attribution and security review. GBOT-1 is now deferred to [ACT-73](https://linear.app/actalog/issue/ACT-73/internal-god-mode-unofficial-grok-bot-bridge-for-internal-testing), an internal-only issue in Backlog with Low priority. No ACT-6 task depends on it. The user-facing product takes priority. This worker did not create the issue, install the CLI or execute it.
- Task 5 remains focused on the **GA** customer release: no God-mode code, signed releases, published checksums and install hash pins. The two-channel design is retained as an ACT-73 constraint, not a new ACT-6 dependency. **Internal** artifacts are private, never the default, and for allowlisted operators only, with separate names and checksums. A GA installer must refuse internal artifacts, and CI must prove GA excludes the module when ACT-73 is built. Separate signed update feeds belong to later update work. No internal channel or bridge implementation is part of this survey or required to complete ACT-6.

## Original proposal, superseded on 2026-11-09

The following proposal records the first checkpoint only. Its requests for identity confirmation, evidence retention, Claude authorization and Grok-first sequencing were resolved by later user input. The four OS checks were deferred. Do not treat these historical requests as current blockers. The current state is below.

The full proposal is `/Users/b-mendoza/.t3/worktrees/bedrock/t3-302963f4/docs/ACT-6-task-1-survey/evidence-20261109T034304Z/approval-proposal.txt`. It has the complete temporary skill and routine text. Nothing in it is approval to execute.

1. Confirm or correct Orca, Instinct and Muse with vendor URLs. Candidate identities are in their rows above.
2. Name two existing disposable Grok Bots and their plan. Approve only their shared computer and named temporary entries. If only one Bot is available, cross-Bot acceptance stays open. The user performs account-only setup and login. No credentials enter an isolated config.
3. Approve the temporary MCP entry `actalog-act6-task1-probe`, shared skill of the same name, and run root `/tmp/actalog-ACT-6-task-1/20261109T034304Z-bot`. Proposed command is `python3 -I /tmp/actalog-ACT-6-task-1/20261109T034304Z-bot/scratch/probe_mcp.py --root /tmp/actalog-ACT-6-task-1/20261109T034304Z-bot --stdio`. The file does not yet exist. Inspect the actual OS/library first and stop for a revised proposal if this exact isolated command is unsuitable. No global installation, environment settings, TCP/UDP or OS service is proposed.
4. Approve at most three manual prompts: one reported marker action on Bot A, one deliberately skipped-call marker on A, and one separate reported marker on B with synthetic crossed-key tests. Exact skill/prompt text is in the proposal. Replace Bot-name placeholders before approval. Native lifecycle actions need a later exact proposal once controls are known.
5. Separately approve one unscheduled routine named `ACT-6 Task 1 synthetic delivery` on Bot A, the exact instruction in the proposal, one POST with no redirects/retries, and cleanup. Do not press Test. The optional JSON body is a probe contract, not an xAI native envelope:

```json
{
  "probe": "ACT-6-task-1",
  "probe_task_id": "act6probe_cdb93ee307ed4af39da6ac767354f176",
  "trigger_type": "webhook",
  "input": "ACT6_WEBHOOK_SYNTHETIC",
  "allowed_action": "write one local scratch marker"
}
```

Record this synthetic fixture task ID before the Bot runs. A changed ID or body needs revised approval. Supply the exact xAI routine URL and bearer key through the secret mechanism only at execution time. Keep both out of evidence. The HTTP response alone is insufficient; retain the independent vendor-run record and bound local start evidence. No other remote call is allowed.

6. Approve cleanup of only the named routine, skill, MCP entry, recorded process and run-owned scratch/config/runtime paths. Compare the relevant configuration with its redacted baseline. Do not delete Bots, unrelated shared files, accounts or credentials. Keep evidence on the Bot computer; transfer requires a separate file-list/method decision.
7. Restore access to the Claude hook reference or provide a dated official export. Then provide an isolated authenticated Claude test environment without copying credentials. The exact event-specific settings and prompts need approval after the current schema is available. Keep Grok-first order unless the user explicitly changes it.
8. Provide an existing disposable Linux host for the same local tests. Decide whether to authorize a separate test UID, a disposable reboot and Background Items inspection, or keep those checks open. One OS result cannot pass the other.
9. Choose raw-evidence retention: approve reviewed redacted files in `docs/ACT-6-task-1-survey/` or a named local location, or explicitly keep `/tmp` only. No copy is authorized yet.
10. Resume Task 1 only after the needed decisions. Do not finalize ACT-62 or start Task 2. Commit, push and PR actions remain unapproved.

## Current decisions and remaining work

- Product identities are settled. Orca and Instinct match the researched sites. Muse includes both Muse Code and consumer Meta Muse.
- Evidence retention is approved and complete for both local runs. Active summaries point to the retained evidence, not temporary files.
- Four isolated Claude print-mode launches ran under the user's authorization. No further permission request is needed for those completed actions. One explicit child and one internal compaction agent were observed.
- Linux, different UID, reboot and Background Items are deferred by user, macOS first.
- The coordinator completed the Grok interaction. This worker inspected the retained server logs and separated them from Bot statements. Reported cleanup is recorded above, with its evidence limits.
- T1-GAPS is the latest closing decision in `docs/ACT-6-task-1-decisions.md`. It moves production checks to their owners and accepts the stated provenance for three evidence gaps. It does not change any observation or certify complete coverage.
- Native Claude resume/fork/clear, less common hooks, exhaustive schemas and tool/MCP argument binding remain unproved. Their production checks now belong to the owner tasks below.
- Local finalization is complete under amended scope. ACT-62 tracker completion is pending user approval. Its last recorded remote status is In Progress. Done was not attempted because the user withheld approval. No tracker call, staging, commit, push or PR occurred. No more survey probes ran.

### Historical acceptance gap groups, before T1-GAPS

The following four groups record the earlier blocked checkpoint. They are not the nine gap IDs used by T1-GAPS. Requests for more input or evidence in this historical list are superseded by the closing decision and disposition table below.

### Earlier grouped gaps

1. **Claude lifecycle, C07 and TC7.** Clear, resume and fork have no native evidence. All four runs disabled session persistence. Native late-event handling, post-transition live feedback binding and key retirement/record preservation also lack proof. A further approved native test or explicit user deferral is needed. No deferral exists for these checks.
2. **Claude coverage and source contract, C01-C06/C08-C09 and G4-G7.** Nine context events and compact pass only a subset. The exhaustive current hook reference remains blocked; HTTP/MCP handlers, native MCP/tool-argument binding, all-tool missing/stale/crossed-key and task-state checks, concurrent independent sessions, isolated error/timeout/relay/record-write failure cases and full prompt/reply coverage are not proved. Local simulations do not close native gaps. Exact missing test branches remain visible in the current cases.
3. **Grok and shared acceptance checks, G1-G3/G5-G7.** The cooperative path and independent webhook delivery are verified subsets. A raw P3 marker trace, full native input/output schemas, measured feedback latency, all proposed-tool invalid-binding/task-state branches, late-event handling and per-stage privacy evidence remain incomplete. The pre-send approval messages and local negative send-gate results are not retained in the supplied files. Existing summaries cannot substitute for those checks. Native individual action enforcement is unavailable, not an unfinished implementation promise.
4. **Cleanup verification, C04/C12 and G9.** Removal is reported by the user/coordinator, with the Bot's cleanup confirmation. No independent final Grok configuration/process comparison is retained. Do not reopen the account or run cleanup here. A retained comparison or explicit acceptance of reported cleanup is needed to close this evidence requirement.

At that checkpoint, only the four OS checks had a user deferral. T1-GAPS now supersedes the blocked Task 1 scope. Linux relay/setup, different-UID rejection, real reboot persistence and macOS Background Items inspection remain separately **deferred by user, macOS first**. The Bot's reported Linux OS is not a Linux relay test. GBOT-1 remains outside ACT-6 in ACT-73, with no ACT-6 dependency.

### Gap-to-requirement map and closing disposition

DoD numbers follow the eight bullets in the execution brief. Gap IDs 1-9 follow the original nine-row map, not the earlier four grouped gaps. T1-GAPS explicitly changes Task 1's closing scope. MOVED means the owner must test the real implementation. ACCEPTED means the user accepts the retained evidence and its limits, not that an unrun test passed.

| Gap ID | Requirement                                  | DoD and test-spec item           | Disposition | Owner and evidence limit                                                                                                                                                                                                                                             |
| ------ | -------------------------------------------- | -------------------------------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1      | Native Claude lifecycle                      | DoD 1/6; G4/G6, C07              | MOVED       | Task 10 ACT-54; Task 11 ACT-70. Clear/resume/fork, late events, post-transition live feedback, and key retirement with record preservation remain unproved.                                                                                                          |
| 2      | Native correlation and task validation       | DoD 1/6; G4/G6, C05-C06/C08      | MOVED       | Task 4 ACT-53; Task 8 ACT-68; Task 10 ACT-54. Required session key, every invalid key/task branch, two isolated live sessions, and explicit MCP arguments need real implementation checks.                                                                           |
| 3      | Full current schemas and capture             | DoD 1; G1/G4, C01                | MOVED       | Task 9 ACT-69; Task 10 ACT-54; Task 11 ACT-70. Full Grok input/output coverage within the cooperative model, full Claude event schema and prompt/reply capture, and release coverage audit remain unproved.                                                          |
| 4      | Separate native failure branches             | DoD 1/3; G5, C02-C03             | MOVED       | Task 4 ACT-53 tests relay loss and record-write failure end to end. Task 8 ACT-68 tests feedback bounds end to end. Task 10 ACT-54 isolates each hook fault. Combined fixture faults do not prove these checks.                                                      |
| 5      | Native privacy boundaries                    | DoD 1/6; G7, C09                 | MOVED       | Task 4 ACT-53; Task 9 ACT-69; Task 10 ACT-54; Task 11 ACT-70. Test per-stage privacy opt-ins and redaction in the real records and adapters, then audit the release. Local sentinels prove only the fixture.                                                         |
| 6      | Independent skipped-action trace             | DoD 4; G2, C01                   | ACCEPTED    | The server log shows no P3 action report. The Bot and user confirmed the file. No raw independent scratch-marker trace is retained. Acceptance preserves this provenance limit.                                                                                      |
| 7      | Remaining Grok binding and feedback branches | DoD 1/3/6; G2/G5/G6, C02/C05-C08 | MOVED       | Task 4 ACT-53 tests shared-store isolation across per-Bot MCP processes. Task 8 ACT-68 measures feedback latency. Task 9 ACT-69 tests remaining Grok binding and feedback branches, including invalid task/key branches and late-event lifecycle behavior.           |
| 8      | Approval and negative send-gate evidence     | DoD 5; G3, C11                   | ACCEPTED    | Webhook approvals are in the workflow conversation. The retained receipt and log prove one POST and unchanged pre-issued ID delivery. Exact approval messages and local negative approval/destination/count tests are not retained in this set; they were not rerun. |
| 9      | Independent cleanup comparison               | DoD 5/8; G9, C04/C12             | ACCEPTED    | The user confirmed cleanup in the app and the Bot reported `ACT6 cleanup done`. No independent final configuration/process comparison is retained. Reported cleanup is not direct inspection.                                                                        |

The five owner-task sections in `docs/ACT-6-tasks.md` contain 18 explicit checks under `Checks moved from Task 1 (T1-GAPS)`. `docs/ACT-6-task-1-survey/closing-scope-disposition.json` records each owner-specific check and the nine dispositions. The four OS checks remain separately user-deferred. GBOT-1 remains in ACT-73 without an ACT-6 dependency or work in this update. This update runs no native tests, webhook calls or Grok probes. Task 1 is complete under amended scope; ACT-62 tracker completion is pending user approval.

## Validation and tracker record

The prior local schema/path check passed for 13 ordered named surfaces, 14 product records, 49 sources and 37 cases. It checked 36 retained snapshot hashes, the 50-row Grok probe tail and the 20-row webhook tail. Thirteen negative controls rejected malformed records, missing paths and false desk observations. A limited credential-marker scan passed for the newly integrated Grok evidence. These are historical check results, not new native tests.

The prior closing update checked ordered rows, case/source links, retained paths, snapshot hashes, all nine dispositions, all 18 owner checks, and task-plan preservation. The local finalization checks status consistency, the supplied gates, disposition counts, exact owner checks, and unchanged evidence. `docs/ACT-6-task-1-survey/current-validation.json` records the scoped results. Case execution statuses and observations stay unchanged. Structural checks cannot prove source meaning, unobserved behavior or production acceptance. T1-GAPS resolves the prior Task 1 blockers through explicit scope changes, not new proof. No Category B file, service lint/test, network call or tracker mutation is part of this update.

Final gate evidence supplied for this finalization:

- Requirements PASS for all eight amended DoD items.
- Clean code PASS with no findings.
- Architecture PASS WITH SUGGESTIONS. The suggestion is addressed in `current-matrix.json`: native `session_id` is the session key, with distinct agent IDs inside the shared session. Issued or rotated fixture tokens are not the production contract. The original verdict stands; no architecture rereview ran.
- Security PASS with no issues or advisories. The audit scanned 484 text files, found no potential secrets, and classified 23 placeholder, environment or redacted matches as false positives.
- Requirements, clean-code, architecture and security fix counters are each 0.

The final local status is complete under amended scope; ACT-62 tracker completion is pending user approval. The matrix remains outside this finalization's edit scope. Its top-level `completion_status` and Grok/Claude `release_conclusion` pending-verification labels record the preceding checkpoint only. This status section and `current-validation.json` supersede those labels, not their observations or coverage limits. No current task gate remains pending. ACT-62 is last recorded In Progress; Done was not attempted because the user withheld approval. No tracker read or write ran.

The following records describe earlier checkpoints, not actions in this update.

The combined structural check passed for 13 ordered unique rows, source links, capability keys, native blocked markers, case fields and retained evidence paths. Per-source workers checked snapshot hashes and short excerpts against retrieved text. These are evidence checks, not the requirements, clean-code, architecture or security gates. At that historical checkpoint, those formal stages did not run because execution was blocked. All four fix counters were zero.

The approved branch was created from `bc1eb6248302899278da1aa1bf7a6cb053424567` as `feature/act-6-task-1-survey-all-integration-surfaces-starting`. The baseline had 14 untracked Category A files and no tracked/staged changes. This draft and progress updates stay untracked. No Category B repository files changed.

Linear ACT-62 moved from Backlog to the team's In Progress status, type `started`. One kickoff comment was posted, ID `d4885554-40ff-42f2-b813-63c9d3a96886`. A progress/decision comment was posted, ID `9c945f1f-d1bd-4dac-8650-583c2c050af8`. The final read confirmed In Progress, type started, with no completion date. No other issue changed and no Done transition ran.

The final draft check also rejected missing/duplicate/misordered rows, missing capability fields, invalid capability status, broken source links, missing version markers and false native-observation labels. All 34 retrieved snapshot hashes matched. Scratch/runtime directories were empty. `evidence/final-draft-validation.json` records these checks. They do not verify source meaning or native behavior.
