# Grok Bot probe, step 1 (read-only) — 2026-11-09

- Bot: Actalog - Test 1 (`2f0a4d02-c9d1-4050-982d-d173dcbf7ba1`)
- Operator: the user sent the approved read-only prompt in the Grok Bot desktop app and pasted the Bot's reply. No settings changed. No values of environment variables were shown.
- Source: Bot reply, copied by the user into the ACT-6 workflow session.

## Bot computer

| Item        | Observed                                                                                                    |
| ----------- | ----------------------------------------------------------------------------------------------------------- |
| Kernel      | `Linux grok-bot-vm-157638992 6.12.113+ #1 SMP PREEMPT_DYNAMIC Thu Nov 5 16:04:51 UTC 2026 x86_64 GNU/Linux` |
| OS          | Debian GNU/Linux 13 (trixie), `DEBIAN_VERSION_FULL=13.7`                                                    |
| Python      | 3.13.5                                                                                                      |
| Node        | v24.22.1 (Bot also reports npm, bun, uv available)                                                          |
| User / home | `box` / `/home/box`                                                                                         |

## Environment variable names (values not shown)

AGENT_TRANSCRIPTS, BROWSER, COREPACK_HOME, CURSOR_AGENT, CURSOR_AGENT_SOCKET, CURSOR_CONVERSATION_ID, CURSOR_REQUEST_ID, CURSOR_RIPGREP_PATH, DBUS_SESSION_BUS_ADDRESS, DEBIAN_FRONTEND, DISPLAY, EXEC_DAEMON_CWD, FORCE_COLOR, GIT_CONFIG_COUNT, GIT_CONFIG_KEY_0, GIT_CONFIG_VALUE_0, HOME, LANG, LC_ALL, LOGNAME, LS_COLORS, NO_COLOR, NPM_CONFIG_PREFIX, OLDPWD, PATH, PWD, SAND_AGENT_STORE_RPC_SERVICE, SAND_BOOT_CLEARS_HOST_WEBRTC_POLICY, SAND_BOX_AUDIO_DEVICES, SAND_BOX_AUTH_ID, SAND_BOX_BOOT_ID, SAND_BOX_BOOT_STARTED_AT_MS, SAND_BOX_BOOT_STATIC_SNAPSHOT, SAND_BOX_CLUSTER, SAND_BOX_CREATED_AT_MS, SAND_BOX_DESKTOP_PANEL, SAND_BOX_LEGACY_STORE, SAND_BOX_MAX_WINDOWS, SAND_BOX_PERSISTENT_KEYRING, SAND_BOX_RUNTIME_ROLLOUT, SAND_BOX_SCRIPT_SYNC_DISABLED, SAND_BOX_STORE_BACKEND, SAND_BOX_STORE_COPY_IN, SAND_BOX_STORE_HIBERNATE_HOOK, SAND_BOX_STORE_ID, SAND_BOX_STORE_SYNC, SAND_BOX_TELEMETRY_LOG, SAND_BOX_TENANT_ID, SAND_EGRESS_TUNNEL_ENABLED, SAND_EGRESS_TUNNEL_PROXY_ADDR, SAND_EGRESS_TUNNEL_WS_ADDR, SAND_EGRESS_TUNNEL_WS_PORT, SAND_GATEWAY_BIND_HOST, SAND_HOST_PORT, SAND_HOST_UID_SPLIT, SAND_HOST_UID_SPLIT_ACTIVE, SAND_HTTP_PROXY_NAME, SAND_MANAGED_SETUP_RUN_AS, SAND_MANIFEST_V2, SAND_STORE_BETTER_CLI, SAND_SUPERVISOR_ENABLED, SAND_USER_NON_ROOT, SCREEN_HEIGHT, SCREEN_WIDTH, SHLVL, TERM, USER, XDG_RUNTIME_DIR, _, _ZO_DOCTOR, __CURSOR_SANDBOX_ENV_RESTORE

## Bot statements (self-report, not yet independently verified)

- Bot ID `2f0a4d02-c9d1-4050-982d-d173dcbf7ba1` is visible in its profile folder path `/home/box/agent-data/agents/2f0a4d02-c9d1-4050-982d-d173dcbf7ba1/`.
- `CURSOR_CONVERSATION_ID` and `CURSOR_REQUEST_ID` exist in its shell environment; the Bot believes they are the chat ID and the turn ID. Values not printed.
- It can add a command-based MCP server after a confirmation card. The server runs on the shared computer, so it also runs for the account's other Bots. Tools appear from the next message.

## Implications to verify in step 2

1. Native Bot ID may be observable locally (profile path) — candidate for TC7 session key without self-naming.
2. A native per-chat ID and per-turn ID may exist (`CURSOR_CONVERSATION_ID`, `CURSOR_REQUEST_ID`) — candidate for the optional task/run ID.
3. `AGENT_TRANSCRIPTS` may point to local transcript files — a possible independent (non-cooperative) capture source on the Bot computer. Undocumented; format and stability unknown.
4. The ID values seen by a long-lived MCP server process may differ from the Bot's shell (spawn-time environment). Must be tested with the MCP fixture.
