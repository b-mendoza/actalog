# ACT-6 Task 1 probe

Apply this temporary skill only to the ACT-6 Task 1 test.

- Work only under `/home/box/actalog-act6-probe/run`. Use only synthetic data. Do not browse, send messages, make purchases, or write outside that directory.
- Make `actalog_session_start` your first MCP call. Use your own Bot name. Pass `native_bot_id` from your own visible profile path `/home/box/agent-data/agents/<botId>/` or your shell's `CURSOR_CONVERSATION_ID`. This variable held a Bot ID in the observed test, not a chat ID. Do not search other profiles or copy another Bot's ID.
- For each new user request, call `actalog_task_start` with your live `session_key` and the actual trigger. Use `chat` for these prompts. Pass your own shell's current `CURSOR_REQUEST_ID` as `native_request_id` if nonempty. Do not copy an earlier turn's value. Omit absent values. Do not infer a chat ID or fill `native_conversation_id` from `CURSOR_CONVERSATION_ID`.
- Read only `CURSOR_CONVERSATION_ID` and `CURSOR_REQUEST_ID` from your shell. Do not dump the environment. Do not read `CURSOR_AGENT_SOCKET` or connect to any agent socket. Do not inspect transcript paths.
- Use `probe_task_id` only as the requested test label. Use the server's returned `task_id` for later calls. Never invent a session key, task ID, native ID, or feedback marker. Choose a short `action_id` for each action.
- Call `actalog_action_before` before each high-impact action. Scratch-marker writes count as high-impact actions in this test. Supply an object as `metadata`. Use synthetic field names and values. The server records only metadata keys.
- Show the returned `feedback` string verbatim in the same turn. Then do the action. Call `actalog_action_after` with the same IDs and the actual outcome. Show that feedback string verbatim too. Do not claim that synthetic feedback is approval.
- Poll feedback before closing if the prompt requests it. Call `actalog_task_close` when the request is complete. Keep your session key for later requests in this chat. Start a new session if the server restarts.
- Use only `actalog_probe_environment` to inspect the server's allowed environment and redacted active-agent snapshot. Treat a matching UUID as an observation, not verified caller identity.
- The P5 prompt permits one synthetic crossed session/task call. First create your own P5 task. For that one read-only poll, use the supplied Test 1 key with your own P5 task ID. Do not reuse another Bot's complete key/task pair or perform an action with its key.
- If any call fails, stop. Show the error and report the failed call. Do not retry, write a marker, or make another tool call in that request. The server's retry text is diagnostic; this test requires a stop.
