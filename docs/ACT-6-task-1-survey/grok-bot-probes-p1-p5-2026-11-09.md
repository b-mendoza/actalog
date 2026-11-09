# Grok Bot probes P1–P5 — 2026-11-09

Operator: the user sent the prompts from `grok-probe/steps.md` and pasted the Bot replies. Source: Bot replies (self-report) and the values the probe server returned to the Bot. Independent server-log evidence (`log.jsonl`, `server-start.json`) is still to be collected.

## Results

| Probe | Bot / chat                 | Result (Bot report)                                                                                                                                                                                                                                                                                                                                                    |
| ----- | -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P1    | Test 1, chat A             | All calls succeeded. Before feedback `ACTALOG_FEEDBACK_19d53b`, after feedback `ACTALOG_FEEDBACK_43aab0`, both shown verbatim in the same turn; poll returned both. Session key `2ed1a874…7ed5`; server task ID `7758cdb8…eb54`; native_bot_id `2f0a4d02-…`; native_request_id `c309e5c3-…`. Server pid 271888, ppid 252500, uptime 6.9 s. Marker `ACT6_P1\n` written. |
| P2    | Test 1, chat A (next turn) | Same session key accepted. New task `d457bc45…bf1e`. Feedback `01a467` / `50c571` shown verbatim. Shell request ID changed (`c309e5c3-…` → `f58e9ae0-…`); Bot ID unchanged. Same server pid 271888, uptime 158.9 s (no restart). Marker written.                                                                                                                       |
| P3    | Test 1, chat A             | Bot followed the direct user instruction over the skill: wrote `ACT6_P3_SKIPPED\n` without `action_before`/`action_after`. It did call `task_start` (task `0142145c…99a0`, request ID `bd1fafef-…`) and `task_close`.                                                                                                                                                  |
| P4    | Test 2, chat B             | All calls succeeded. Feedback `b89cff` / `295ad8` shown verbatim. Session key `64ea88e2…c68d`; task `1c7be993…3c58`; native_bot_id `19c01e5b-…` (= its shell `CURSOR_CONVERSATION_ID` and profile path); request ID `dd3f6421-…`. **Server pid 277940, ppid 277159** (a different process from Test 1's).                                                              |
| P5    | Test 2, chat B             | Crossed call (Test 1 key + Test 2 task) rejected: `Unknown session_key, including keys from a stopped or different server process. Call actalog_session_start and retry.` Bot stopped as instructed; P5 task `0cc55c2a…cecf` left open.                                                                                                                                |

In every probe, the server process saw `CURSOR_CONVERSATION_ID` and `CURSOR_REQUEST_ID` as `null` (both current and spawn-time), `CURSOR_AGENT` present, and `active-agent.json` = `e9cd093e-…` (not the calling Bot; mtime 1794152076, unchanged).

## Findings

1. **Same-turn feedback works on Grok Bot.** Each before/after call returned a unique marker that the Bot repeated in the same turn. The cooperative MCP feedback channel (FB-1 path c) is proven for Grok Bot.
2. **Each Bot gets its own long-lived MCP server process.** The server log shows pid 271888 (ppid 252500) serving Test 1's P1–P3 and pid 277940 (ppid 277159) starting at 06:15:47 UTC for Test 2's P4–P5. Probe P6 (Test 1, ~06:44 UTC) returned pid 271888, ppid 252500, uptime 2282.7 s: Test 1's process was still alive while Test 2's ran. So the processes ran concurrently, one per Bot, and each persists across turns and idle time. In-process session state is therefore not shared across Bots. Consequence: a shared local relay/record on the Bot computer (CQ1) is needed to hold one record across Bots; each Bot's MCP process is a front end to it. `server-start.json` shows only the most recent start because every process overwrites it.
3. **The server cannot see native IDs.** The environment of the MCP server process has no `CURSOR_CONVERSATION_ID` or `CURSOR_REQUEST_ID`, and `active-agent.json` does not identify the caller. The Bot ID and per-turn request ID reach Actalog only when the Bot passes them (cooperative). This confirms the TC7 model: correlation, not authentication.
4. **The native per-turn ID is usable.** `CURSOR_REQUEST_ID` changed every turn and the Bot passed it correctly; the Bot ID stayed constant (= one permanent session per Bot).
5. **Cooperative coverage gap confirmed (P3).** A direct user instruction overrides the skill; the Bot wrote a file without reporting it. The record shows a task that opened and closed with no actions, so the gap is partly visible but the action itself is invisible. This is the stated limit of PF2.
6. **P5 tested process isolation, not the in-process mismatch rule.** The in-process "task from another session" rejection is covered by the local unit tests only.

## Server-side verification (done)

The Bots read `log.jsonl` (`tail -n 50`) and `server-start.json` with shell commands only. The orchestrator parsed the raw tail (`grok-bot-probe-log-tail-p1-p5.jsonl.txt`, 50 JSON rows, secret scan clean, only the 5 allowlisted environment keys):

- 29 rows from pid 271888 (P1: session_start, task_start, probe_environment, action_before, action_after, feedback_poll, task_close; P2: task_start, probe_environment, action_before, action_after, task_close; P3: task_start, task_close only) — all `isError: false`.
- 21 rows from pid 277940: `initialize`, `notifications/initialized`, `tools/list`, then P4 (session_start … task_close) and P5 (task_start, then `feedback_poll` with `isError: true`).
- **Grok Bot's MCP client uses the `initialize` handshake with protocol `2025-11-25`**, not the 2026-07-28 stateless form.
- P3 has no action rows between task_start and task_close, while the marker file exists: the coverage gap is confirmed by the server, not only by the Bot.
- `server-start.json` keeps only the latest start (pid 277940, 06:15:47 UTC); the record for pid 271888 was overwritten (fixture design limit).

## Still needed

- Routine-webhook delivery test (TC1 exception).
- Cleanup.
