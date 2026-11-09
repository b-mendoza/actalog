# Grok Bot probe, step 2 (read-only) — 2026-11-09

- Bot: Actalog - Test 1 (`2f0a4d02-c9d1-4050-982d-d173dcbf7ba1`), same chat as step 1.
- Operator: the user sent the approved read-only prompt and pasted the Bot's reply. No settings changed. No socket connection. No other Bot's or chat's files opened.

## Values reported by the Bot shell (turn 2)

| Variable                  | Value                                                                            |
| ------------------------- | -------------------------------------------------------------------------------- |
| `CURSOR_CONVERSATION_ID`  | `2f0a4d02-c9d1-4050-982d-d173dcbf7ba1` (equals the Bot ID)                       |
| `CURSOR_REQUEST_ID`       | `5cb6bf05-6680-49dd-a299-6f40efaa20c7`                                           |
| `AGENT_TRANSCRIPTS`       | `/home/box/.cursor/projects/workspace/agent-transcripts` (folder does not exist) |
| `EXEC_DAEMON_CWD` / `pwd` | `/workspace`                                                                     |
| `CURSOR_AGENT_SOCKET`     | `/tmp/sand-identity.sock` (not connected)                                        |

## Other observations (Bot self-report)

- `/home/box/agent-data/agents/` holds 105 ID-named folders plus `active-agent.json`.
- The folders of Test 1, Test 2 (`19c01e5b-…`), and Test 3 (`1a2d4f81-…`) changed at 10:44 PM El Salvador time; the others around 9:35 AM.
- No transcript file exists for this conversation, so the before/after size check could not run.

## Findings

1. **The native "conversation ID" is the Bot ID.** In this chat, `CURSOR_CONVERSATION_ID` equals the Bot ID. This supports the decision that a Grok Bot has one permanent session per Bot (TC7). The Bot ID is visible to a process on the Bot computer without the Bot naming itself (profile folder path and this variable).
2. **`CURSOR_REQUEST_ID` is a candidate native per-turn ID** for the optional task/run ID. Step 3 checks that it changes from turn to turn.
3. **No local transcript capture is available now.** `AGENT_TRANSCRIPTS` points to a folder that does not exist. Independent (non-cooperative) capture from local transcripts is not observed. Cooperative coverage stays the first-release model.
4. **`active-agent.json` may identify the running Bot** on the shared computer. If a long-lived MCP server can read it at call time, it could bind a call to a Bot without trusting the Bot's own claim. Undocumented; step 3 inspects its structure only.
5. `/tmp/sand-identity.sock` is an undocumented platform identity socket. Actalog must not use it.
