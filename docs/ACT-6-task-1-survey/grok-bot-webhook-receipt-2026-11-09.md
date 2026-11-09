# Grok Bot routine-webhook probe (TC1 exception) — receipt

- Routine: "ACT-6 Task 1 synthetic delivery" on Actalog - Test 1 (created by the Bot at the user's request; trigger: webhook only).
- Synthetic task ID issued locally before send: `act6probe_cdb93ee307ed4af39da6ac767354f176` at 2026-11-09T07:00:40Z.
- Destination: `https://api2.cursor.sh/automations/webhook/…6005` (full URL and key withheld; supplied through the T3 secret mechanism).
- Calls sent: exactly 1 POST, HTTPS only, no redirects, no retries, 30 s timeout.
- Sent at: 2026-11-09T07:00:40Z
- Body: `{"probe":"ACT-6-task-1","probe_task_id":"act6probe_cdb93ee307ed4af39da6ac767354f176","trigger_type":"webhook","input":"ACT6_WEBHOOK_SYNTHETIC","allowed_action":"write one local scratch marker"}`
- Result: curl exit 0, HTTP 200
- Response (redacted): `{"success":true,"runUuid":"799b1a45-480d-4fa0-b315-5522b7141b7b"}`
- HTTP 2xx means accepted/started, not delivered. Delivery evidence must come from the server log and marker file.

## Delivery evidence (verified by the orchestrator from the server log tail, `grok-bot-webhook-log-tail.jsonl.txt`)

| UTC         | pid    | Event                                                                                                                                                 |
| ----------- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| 07:00:40    | —      | Single POST sent from the user's Mac (HTTP 200, runUuid `799b1a45-…`)                                                                                 |
| 07:00:59.84 | 271888 | `actalog_session_start` (Actalog - Test 1, native_bot_id `2f0a4d02-…`) → new session `8904a14c…`                                                      |
| 07:01:03.21 | 271888 | `actalog_task_start` trigger `webhook`, probe_task_id `act6probe_cdb93ee307ed4af39da6ac767354f176`, native_request_id `090c5898-…` → task `f7c45229…` |
| 07:01:07.21 | 271888 | `actalog_action_before` webhook-1 → `ACTALOG_FEEDBACK_d59244`                                                                                         |
| 07:01:13.94 | 271888 | `actalog_action_after` webhook-1 → `ACTALOG_FEEDBACK_983764`                                                                                          |
| 07:01:17.84 | 271888 | `actalog_task_close` → closed                                                                                                                         |

- Marker `webhook-1.txt` = `ACT6_WEBHOOK`.
- The synthetic task ID issued before the send arrived at the Bot's MCP server 23 s later, unchanged. Trigger delivery is proven end to end. The run used Test 1's existing MCP process (271888) but started a new session (the routine run does not share the chat's context) and a new native request ID.
- This proves trigger delivery only. Actions after the trigger are still reported cooperatively.
- Side effect: for the attachment, the Bot also wrote `/workspace/act6-webhook-evidence.txt` (include in cleanup).
