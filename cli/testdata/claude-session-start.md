# Claude Code SessionStart fixture

## Source

`claude-session-start.json` contains metadata from stdin of one project `SessionStart` command hook. Claude Code version: `2.1.332 (Claude Code)`. The pre- and post-launch executable identity and version matched.

## Field substitutions

| Name              | JSON type | Disposition | Substitution                                                                           |
| ----------------- | --------- | ----------- | -------------------------------------------------------------------------------------- |
| `cwd`             | string    | substituted | `/fixture/project`                                                                     |
| `hook_event_name` | string    | kept        | —                                                                                      |
| `session_id`      | string    | kept        | —                                                                                      |
| `source`          | string    | kept        | —                                                                                      |
| `transcript_path` | string    | substituted | `/fixture/config/projects/-fixture-project/3ca69eee-b92a-46ff-829e-f26e213bee29.jsonl` |

This is one run, not a version support or live integration claim. The wrapper requested the session ID. The recording does not show how Claude Code generates a session ID.
