# Claude Code SessionStart fixture

## Source

`claude-session-start.json` contains metadata from stdin of one project `SessionStart` command hook. Claude Code version: `2.1.332 (Claude Code)`. The pre- and post-launch executable identity and version matched. Attempt: `1`. Recipe: `init_only`.

## Activation

This document uses these symbols. `<root>` is the disposable private root directory. `<project>` is the disposable project directory in `<root>`. `<home>` is the real home directory of the user. `<id>` is the requested session ID. `<wrapper-pid>` is the process ID of the wrapper.

The wrapper ran the executable in `<project>` with these arguments. A check after the collection found that `--help` of this version does not list `--init-only`.

```text
-p --init-only --setting-sources project --session-id <id>
```

The wrapper requested a fresh disposable session ID with `--session-id` and kept the matching emitted value. Before launch, it created `<root>`, a separate disposable sibling directory, `<root>/home`, `<root>/config`, `<root>/tmp`, `<project>` under `<root>`, and `<project>/.claude`.

The wrapper wrote this template to `<project>/.claude/settings.json`. `<root>/calls` and `<root>/complete` are marker files for the start and the completion of each hook invocation. `<root>/raw` held the raw stdin until cleanup. The `kill -USR1 <wrapper-pid>` command signals the wrapper before the first marker write. The wrapper counted these signals as a second record of hook invocations. This is a collection device, not part of a normal hook.

```json
{
  "hooks": {
    "SessionStart": [
      {
        "hooks": [
          {
            "type": "command",
            "command": "kill -USR1 <wrapper-pid> 2>/dev/null; printf x >> '<root>/calls' && /bin/cat >> '<root>/raw' && printf x >> '<root>/complete'"
          }
        ]
      }
    ]
  }
}
```

The wrapper constructed this environment without copying the host environment. The OS adds `__CF_USER_TEXT_ENCODING` in the probe child, not in the parent map.

```text
HOME=<root>/home
CLAUDE_CONFIG_DIR=<root>/config
TMPDIR=<root>/tmp
CLAUDE_CODE_TMPDIR=<root>/tmp
PATH=/usr/bin:/bin
LC_ALL=C
CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1
CLAUDE_CODE_DISABLE_OFFICIAL_MARKETPLACE_AUTOINSTALL=1
```

## Boundary

The wrapper used macOS `sandbox-exec`. The profile denied network operations, writes outside `<root>` except to `/dev/null`, and reads of `<home>` and the protected managed settings locations. Each filter group in the template expands to `(subpath "PATH")` forms for the corresponding paths and their aliases.

```scheme
(version 1)
(allow default)
(deny network*)
(deny file-write*)
(allow file-write* «root-subpaths» (literal "/dev/null"))
(deny file-read* «real-home-subpaths» «managed-read-filters»)
```

1. Pass: The write inside `<root>` succeeded both with and without the sandbox.
2. Pass: The write to the disposable target outside `<root>` succeeded without the sandbox. The sandbox denied it.
3. Pass: The connection to the wrapper's loopback listener succeeded without the sandbox. The sandbox denied it.
4. Pass: The sandbox denied metadata lookups at each tested protected path that exists. The wrapper checked absence and filter coverage for missing paths. It did not read file content.
5. Pass: The probe children matched the constructed environment plus `__CF_USER_TEXT_ENCODING`.

The protected managed settings locations were `/Library/Managed Preferences`, `<home>/Library/Managed Preferences`, `/Library/Application Support/ClaudeCode`, and `/etc/claude-code`. The wrapper found 0 managed settings sources in them before launch. A launch requires 0. The wrapper supplied no credential and did no login step. The wrapper did not test Keychain.

## Fields

| Name              | JSON type | Disposition | Substitution                                                                           |
| ----------------- | --------- | ----------- | -------------------------------------------------------------------------------------- |
| `cwd`             | string    | substituted | `/fixture/project`                                                                     |
| `hook_event_name` | string    | kept        | —                                                                                      |
| `session_id`      | string    | kept        | —                                                                                      |
| `source`          | string    | kept        | —                                                                                      |
| `transcript_path` | string    | substituted | `/fixture/config/projects/-fixture-project/3ca69eee-b92a-46ff-829e-f26e213bee29.jsonl` |

Withheld top-level names: `0`.

The wrapper replaced the verified project `cwd` with `/fixture/project`.

The `transcript_path` store name is the working directory with each non-alphanumeric character replaced by `-`. After it verified this relation on the observed values, the wrapper applied it to `/fixture/project` and used the result under `/fixture/config/projects` with the kept session ID and `.jsonl` suffix.

## Verification

The `init_only` attempt had status `released`. The wrapper recorded 1 hook invocation.

- Boundary: passed. The five probes passed before launch.
- Real-state comparison: passed. The wrapper took metadata-only snapshots before launch and after cleanup. It checked `<home>/.claude.json`, `settings.json` and `settings.local.json` in both `<home>/.claude` and `<home>/.config/claude`, and the `projects` inventories in both directories. The before and after inventories were identical in the checked scopes. Settings differences: 0. Session-store differences: 0. Attribution: `unchanged`.
- Disposable entries: passed. Disposable-project hits in the real store: 0 before and 0 after. Session ID hits in the real store: 0 before and 0 after.
- Cleanup: passed. The wrapper listed 14 paths and listeners in total. After cleanup, 0 listed paths or open listeners remained.

The wrapper built the fixture in memory before cleanup. It wrote the fixture and released the kept values only after all four checks passed.

## Limits

Attribution of concurrent changes depends on the enforced sandbox. Metadata snapshots do not prove byte identity, including for files changed by other sessions. They do not detect transient writes. The one-pass inventory does not include content behind store symlinks. This is not a system-wide audit or a direct test of credential brokers.

The profile does not separately deny Mach IPC. The profile does not separately block name resolution. Credential exclusion rests on the network denial, the read denial, and the constructed environment. The profile does not deny reads of temporary data that real sessions keep outside the protected locations. It denies writes there.

The group check does not detect descendants that leave the group. They retain the sandbox, which denies network and persistent writes outside the removed root. The invocation count comes from marker files and a signal witness. An invocation in which both the signal and the first marker write fail leaves no trace.

This is one run, not a version support or live integration claim. The wrapper requested the session ID. The recording does not show how Claude Code generates a session ID.
