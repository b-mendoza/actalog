# Grok Bot probe, step 3 (read-only) — 2026-11-09

- Bot: Actalog - Test 1 (`2f0a4d02-c9d1-4050-982d-d173dcbf7ba1`), same chat as steps 1–2 (third turn).
- Operator: the user sent the approved read-only prompt and pasted the Bot's reply. No files inside the Bot's profile folder were opened.

## Observations (Bot self-report)

| Item                                    | Observed                                                                                                                         |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `CURSOR_REQUEST_ID` (turn 3)            | `f28fe58b-dad0-4200-a23d-ddd6eee999e4` (turn 2 was `5cb6bf05-6680-49dd-a299-6f40efaa20c7`)                                       |
| `active-agent.json`                     | `{"activeAgentId": "e9cd093e-d71f-4ffd-849e-b7cd7add9806"}`; not Test 1's ID; last written 9:34 AM, before the test Bots existed |
| Own profile folder                      | `assets/`, `attachments/`, `profile.json` (171 B), `settings.json` (35 B), `store.db` (49,152 B), all 22:43                      |
| `/home/box/.cursor/projects/workspace/` | `agent-tools/`, `canvases/`, `terminals/`; no `agent-transcripts/`                                                               |

## Findings

1. **`CURSOR_REQUEST_ID` changes on every turn** while `CURSOR_CONVERSATION_ID` (= Bot ID) stays the same. It is a native per-turn ID and a candidate for the optional task/run ID (TC7). Still a Bot-shell value; the MCP probe checks what the server process sees.
2. **`active-agent.json` does not identify the running Bot.** Its value is another Bot's ID and was written hours before this test. It looks like a UI default or "last selected" pointer. It is not a reliable caller-identity signal. The MCP probe still samples it at call time to confirm.
3. **Possible undocumented local capture sources:** `~/.cursor/projects/workspace/terminals/` and `agent-tools/`. Not inspected. A later read-only structure check could show whether they record terminal commands or tool calls. Undocumented; treat any finding as fragile.
