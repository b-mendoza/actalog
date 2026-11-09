# Grok Bot probe setup — 2026-11-09

Operator: the user, in the Grok Bot desktop app and the web dashboard. Evidence: Bot replies pasted by the user, plus screenshots (not retained, because they show unrelated Bots and chats).

## Results

| Step                            | Result                                                                                                                                                                                                                                                        |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Upload `probe_mcp.py` to Test 1 | Saved to `/home/box/actalog-act6-probe/probe_mcp.py`; dir 0700, file 0600; `sha256sum` = `ede1b055ab59a7ce22914cef30d610a7791448eff06c80f07047030ba910ed68` (matches the local file). The attachment's display file name (`3f6dbfa0…`) is not a content hash. |
| Add MCP server                  | Added by asking Test 1; the Bot read the script first and showed a confirmation card; user approved. Dashboard shows `actalog-act6-probe`, Source "Added manually", Transport "Command", Tools 7, account "default" Connected.                                |
| Add skill                       | Test 1 saved `actalog-act6-task1-probe` (private skill) into the account's shared skill library. Test 2 confirmed it can load the skill and sees the connector.                                                                                               |

## Platform facts observed (user + Bot statements, dashboard screenshots)

1. **MCP servers are account-wide.** They are added by asking a Bot or at `https://grok.com/dashboard/plugins/mcp` ("Add MCP", "Edit mcp.json"). The page is titled "Grok Dashboard | Cursor". A command server shows on that page with its full command.
2. **Skills are account-wide.** There is no per-Bot enablement. A skill one Bot adds is available to every Bot on the same account/computer. The skill page offers "Publish" and "Delete Skill".
3. **The Bot reviews a command MCP before adding it** and asks for confirmation on a card. It warned that other Bots share the server.
4. The Bot's computer can be **asleep** (Test 2's panel: "Bot's computer — Asleep").

## Third-party tool reported by the user (not used)

`ScriptedAlchemy/grok-bot-cli` (`gbot`, npm `grok-bot-cli`, MIT, 181 stars, last push 2026-11-04). Unofficial. Per its README it:

- reuses the Grok Bot desktop app's **encrypted session and routing credentials** on the user's machine (decrypts the app's stored session; uses `sand-secrets.json`, `EnsureSandBox`);
- can `send` messages to a Bot, read a Bot's `thread` (`--after <entry-id> --json`), and `skills add/list/remove` over the gateway;
- states that skills are one library per account, with no per-Bot attach (matches observation 2).

Relevance: (a) could automate the probes and a setup wizard; (b) `gbot thread` might be an independent capture source for Grok Bot conversations. Risks: undocumented internal gateway API, credential reuse by third-party code, possible terms-of-service conflict, and it contradicts the "not a backdoor" goal if Actalog ever held a user's session credentials. Not installed; needs an explicit user decision and a source review first.
