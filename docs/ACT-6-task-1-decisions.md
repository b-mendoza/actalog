## Per-Task Decisions — Task 1: Survey all integration surfaces, starting with Grok Bot

> TICKET_KEY: ACT-6 Mode: critique Iteration: 1

### Decisions

| #   | Item ID | Category | Outcome | Answer                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Rationale                                                                                                                                        |
| --- | ------- | -------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | TC1     | critique | revised | Option 1. Allow a narrow Task 1 probe exception for a real Actalog-started routine-webhook call to xAI. Use one user-approved test routine on the user's Bot, a synthetic task ID, synthetic input, and a fixed call count. Send only to the xAI routine webhook URL, then clean up. SEC-1 remains unchanged for the product. Execution still needs separate approvals for the exact routine, payload, call count, and cleanup. This evidence proves trigger delivery only. It does not prove coverage of later actions. | The call goes from the user's machine to xAI. It sends nothing to Actalog servers. A local fake cannot prove vendor delivery.                    |
| 2   | TC2     | critique | revised | Option 1. Run deep probes C01–C12, where relevant, only on Grok Bot and Claude Code. Use an official-source desk survey for the other 11 surfaces. Cover product identity, documented events and fields, local integration, feedback, coverage, privacy, and proxy need. Mark unobserved behavior "not observed". An extra probe on a later surface needs a named shared-contract risk, an evidence goal, and a stop condition. Keep Grok Bot first and all 13 rows. Tasks 12–19 must collect fresh native evidence.     | SURF-1 requires all 13 rows, not the same deep probes for every row. This scope avoids delaying the first release with evidence that goes stale. |

### Questions Marked Irrelevant

| #   | Question | Reason |
| --- | -------- | ------ |

None.

### Implementation Updates Required

None recorded. Phase 5 will re-plan with `RE_PLAN=true`. No implementation notes change in this recording step.

## Iteration 2

> TICKET_KEY: ACT-6 Mode: critique Iteration: 2

### Decisions

| #   | Item ID | Category | Outcome | Answer | Rationale |
| --- | ------- | -------- | ------- | ------ | --------- |

### Questions Marked Irrelevant

| #   | Question | Reason |
| --- | -------- | ------ |

### Implementation Updates Required

None recorded.

## Phase 7 user input

Date: 2026-11-09. Verified against the original user message in the coordinator thread, message `3d3f6c20-5a4c-4b1a-a603-ffec24e32138`.

- Orca means https://www.onorca.dev/. This confirms the Stably AI candidate.
- Instinct means https://instinct.com/. This confirms the candidate.
- Initial Muse answer named https://ai.meta.com/muse/. The user then corrected this in message `770632d2-8eed-4103-980c-5b8d522aa6e1`: Muse means both Meta Muse Code at https://dev.meta.ai/products/muse-code and Meta Muse at https://ai.meta.com/muse/. Keep 13 named surfaces, with two separately identified Muse product sub-rows. Keep and update the Muse Code findings. Do not transfer its hook/MCP claims to consumer Muse.
- Retain reviewed redacted evidence under `docs/ACT-6-task-1-survey/`. The coordinator copied the first run to `evidence-20261109T034304Z/`. Keep new evidence there or in a separate run directory under the same parent. Keep it untracked and unstaged.
- Run the required Claude Code tests now in a disposable `/tmp/actalog-ACT-6-task-1/<run-id>/` project. Use normal login without copying credentials. Put hooks only in that project's settings or an explicit scratch settings file. Do not edit user-level or managed settings. Keep prompts harmless, model calls few, and tool writes inside scratch. This permits Claude native probes before interactive Grok probes finish.
- The coordinator owns the interactive Grok probes. This worker performs no Grok action. User-provided test Bots are `Actalog - Test 1` (`2f0a4d02-c9d1-4050-982d-d173dcbf7ba1`), `Actalog - Test 2` (`19c01e5b-80f0-4458-9ac6-ab0f5de59eda`), and `Actalog - Test 3` (`1a2d4f81-bff1-4176-9813-48dd229e5ec8`). These are supplied IDs, not native tool-observed IDs.
- Linux, different-UID, reboot and Background Items tests are `deferred by user, macOS first`. They are not failed prerequisites for this resumed scope.
- Keep real-world actions, production edits, user-level/managed settings edits, commits, pushes and PRs out of scope. Make no Linear status change and do not finalize ACT-62. Stop again when this bounded work ends because Grok evidence is still pending.

## Phase 7 user decision — grok-bot-cli (2026-11-09)

| Item ID | Category      | Outcome  | Answer                                                                                                                                                                                                                                                                            | Rationale                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ------- | ------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GBOT-1  | cross-cutting | override | Option 3: build an integration based on `ScriptedAlchemy/grok-bot-cli` (unofficial gateway via the desktop app's stored session) into Actalog, "see how far we can get", and remove each part as Grok Bot ships official equivalents; a pre-action hook would replace most of it. | Developer decision against the orchestrator's recommendation (official paths only). Evidence reviewed: source review (credential decryption, desktop-client identity, ~6 internal-contract breaks in a month, messaging broken since 2026-11-05 per issue #165), Cursor/xAI terms (automated/unauthorized access, extraction, "may not share your account credentials or make your account available to anyone else"), X reception (author at ByteDance, describes relying on "vulnerabilities"; security firm rated MEDIUM RISK). See `ACT-6-task-1-survey/grok-bot-cli-assessment-2026-11-09.md`. |

Required guardrails recorded with the decision (orchestrator conditions; the first is mandatory):

1. Explicit, informed customer opt-in per Grok account: the setup UI states that the integration is unofficial, may conflict with xAI/Cursor terms, may break without notice, and may put the account at risk. Off by default.
2. Credentials never leave the customer's machine and never reach Actalog servers; read in memory per operation, never written to disk or logs; no long-lived worker holding them.
3. Allowlist of gateway methods: read thread/tail, list agents, skill add/remove for Actalog's own skill. Never `resolveLocalToolPermission`, `resolveAutoReviewApproval`, `deleteAgent`, or arbitrary send without a user action.
4. Isolated module behind a feature flag and a remote-independent local kill switch; version-gated against the installed Grok Bot app; fail-open and report breakage.
5. Deprecation list: replace each capability as an official surface appears (pre-action hook, official thread/OTel access, official setup API); keep the Partner Network application.
6. Do not copy `app-session.js` blindly; port with attribution (MIT) and a security review.

### GBOT-1 scope update (2026-11-09, developer)

GBOT-1 is **internal only**. It is never exposed to customers: customer accounts can be banned, and hurting customer trust is a complete no-go. The features run as an internal "God mode" for testing on the developer's own Grok account and, possibly, designated employees' own accounts.

Guardrails (replace items 1–2 of the earlier list; items 3–6 stay):

1. **Not in customer builds.** The grok-bot-cli-based module is compiled only into internal builds (separate Go build tag / separate internal binary). Customer release binaries, signed releases, and the later open-source local layers contain none of its code. CI checks that release artifacts exclude it.
2. **Allowlist (second layer, inside internal builds).** Only designated users (the developer, possibly some employees) can enable God mode; each person uses only their own Grok account, with their own informed consent to the account risk. The allowlist is not the security boundary for customers; the build separation is.
3. Credentials never leave the operator's machine and never reach Actalog servers; read in memory per operation; never written to disk or logs.

### GBOT-1 release channels (2026-11-09, developer)

Two release channels:

- **GA channel (customers):** the public product. Built without the God-mode module. Signed releases, published checksums, and install hash pins (SEC-1) apply to it.
- **Internal channel (God mode):** built with the God-mode module, for allowlisted people only. Distributed privately (never on the public release page or public update feed), with its own artifact names and checksums. A GA install must refuse internal artifacts, and the internal channel must never be the default.
- CI verifies that GA artifacts contain no God-mode code. When signed updates arrive (separate issue), each channel gets its own update feed.

### GBOT-1 deferred outside ACT-6 (2026-11-09)

The user deferred the internal bridge to ACT-73, `Internal "God mode": unofficial Grok Bot bridge for internal testing`. A read of ACT-73 confirmed Backlog status and Low priority. No ACT-6 task depends on it. The current focus is the user-facing product. The internal build, operator allowlist and two-channel constraints above remain inputs to ACT-73, not new prerequisites for ACT-6. This task performs no bridge implementation, task planning, issue creation or status change.

## Phase 7 user decision — Task 1 closing scope (2026-11-09)

| Item ID | Category   | Outcome | Answer                                                                                                                                                                                                      | Rationale                                                                                                          |
| ------- | ---------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| T1-GAPS | validation | revised | Option 1. Move gaps 1, 2, 3, 4, 5, 7 (behavior that needs real Actalog code) to their owner tasks; accept the current evidence for gaps 6, 8, 9 as is. No extra webhook calls or Grok reruns for paperwork. | Survey probes cannot prove production behavior; owner tasks test it with the real relay, MCP server, and adapters. |

Moved checks (gap numbers from the executor's gap list):

- Task 4 (ACT-53): 2 (required session key and all invalid key/task branches; two live sessions isolated), 4 (relay loss and record-write failure end to end), 5 (per-stage privacy opt-ins and redaction), 7 (shared-store isolation across per-Bot MCP processes).
- Task 8 (ACT-68): 2, 4 (feedback bounds end to end), 7 (measured feedback latency).
- Task 9 (ACT-69): 3 (full Grok Bot input/output coverage within the cooperative model), 5, 7.
- Task 10 (ACT-54): 1 (clear/resume/fork, late events, key retirement with record preservation), 2 (session key as explicit MCP argument), 3 (full event schema; prompt/reply capture), 4 (each hook fault isolated), 5.
- Task 11 (ACT-70): 1, 3, 5 (release-level verification and coverage/privacy audit).

Accepted as is: gap 6 (P3 skipped write: server log shows no report; Bot and user confirmed the file), gap 8 (webhook approvals are in the workflow conversation; one POST with receipt and verified delivery), gap 9 (cleanup confirmed by the user in the app and by the Bot's `ACT6 cleanup done`).
