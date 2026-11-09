# ACT-6: Epic: Harness-agnostic session interception

> Retrieved on: 2026-11-08 07:03 UTC Source: https://linear.app/actalog/issue/ACT-6/epic-harness-agnostic-session-interception Workspace: actalog | Project: ACT | Ticket: ACT-6

## Metadata

| Field           | Value                                                                             |
| --------------- | --------------------------------------------------------------------------------- |
| Ticket Key      | ACT-6                                                                             |
| Workspace       | actalog                                                                           |
| Project         | ACT                                                                               |
| Status          | Todo                                                                              |
| Resolution      | _None_                                                                            |
| Type            | Epic, Product                                                                     |
| Priority        | High                                                                              |
| Assignee        | Bryan Mendoza                                                                     |
| Reporter        | Bryan Mendoza                                                                     |
| Labels          | Epic, Product                                                                     |
| Components      | _None_                                                                            |
| Sprint          | _None_                                                                            |
| Epic            | _None_                                                                            |
| Fix Version     | _None_                                                                            |
| Affects Version | _None_                                                                            |
| Created         | 2026-11-06 08:52 UTC                                                              |
| Updated         | 2026-11-08 06:48 UTC                                                              |
| Due Date        | _None_                                                                            |
| URL             | https://linear.app/actalog/issue/ACT-6/epic-harness-agnostic-session-interception |

## Description

GitHub mirror: [https://github.com/b-mendoza/actalog/issues/62](https://github.com/b-mendoza/actalog/issues/62)

**Context**

Phase 1 of the [build order](docs/product-decisions.md#build-order) starts with session and interception. Validation and undo only work if every supported harness routes destructive calls through the same host path. Planned design: [Interception](docs/design.md#interception).

Parent recovery tracking for git/Postgres demos remains [#5](https://github.com/b-mendoza/actalog/issues/5). This epic covers the missing interception layer, not snapshot engines.

Actalog must work with **any** agent harness — CLI coding agents and custom framework agents alike — without forcing users to change how they already run those agents.

**Design decision (Nov 6, 2026)**

**Harness-agnostic core + thin adapters. Zero friction.**

1. **Core (shared):** one local classify → evaluate → log decision engine with a stable local API/protocol. Adapters never reimplement policy or logging.
2. **Adapters (thin):** translate harness-native pre-tool events into that protocol and map allow / hold / deny / rewrite back.
3. **Setup:** one-time install/config per harness (`actalog init` for CLIs; one-line middleware/wrapper for frameworks). After that, the user keeps launching the agent the same way.
4. **Not Phase 1 primary:** resource-level proxies (Postgres / S3 / git credentials). Optional later backstop if a harness bypasses adapters. **MCP proxy** is an optional adapter for MCP-based tools, not the only surface.

No wrapper binary / alias / `actalog run -- <harness>` as the required launch path.

**Architecture**

```
[Harness-native event] → [thin adapter] → [Actalog local API]
                                              classify → evaluate → log
                                         ← allow | hold | deny | rewrite
```

- Stable request/response shape: tool name, args/payload, cwd/session id, harness id, destructiveness hints.
- Conformance suite every adapter must pass (same fixtures: destructive shell, file delete/write, MCP-ish tool, hold then resume, deny with agent-visible reason).

**Harness matrix (verified Nov 6, 2026)**

**P0 — CLI / IDE harnesses (native hooks / plugins)**

| Harness         | Integration surface                                                                             | Pre-exec                                                             | Block / hold                                                    |
| --------------- | ----------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- | --------------------------------------------------------------- |
| **Claude Code** | `~/.claude/settings.json` / `.claude/settings.json` hooks                                       | `PreToolUse`                                                         | `allow` / `ask` / `deny` or exit `2`; optional `updatedInput`   |
| **Cursor**      | `~/.cursor/hooks.json` / `.cursor/hooks.json`                                                   | `preToolUse`, `beforeShellExecution`, `beforeMCPExecution`           | `permission: allow\|deny` (`ask` on shell/MCP); exit `2`        |
| **Codex CLI**   | `~/.codex/hooks.json` / `[hooks]` in `config.toml`                                              | `PreToolUse`                                                         | `permissionDecision: deny\|allow`; exit `2`; trust via `/hooks` |
| **OpenCode**    | Plugin (`plugins` in `opencode.json(c)` or `~/.config/opencode/plugins/`, `.opencode/plugins/`) | `ctx.tool.hook("execute.before", …)` (V2); `execute.after` for audit | Throw / `Tool.Error` to reject before execute                   |

Docs: [Claude Code hooks](https://code.claude.com/docs/en/hooks), [Cursor hooks](https://cursor.com/docs/hooks), [Codex hooks](https://learn.chatgpt.com/docs/hooks), [OpenCode plugins](https://opencode.ai/docs/plugins/), [OpenCode V2 plugin migrate](https://opencode.ai/v2/docs/build/plugins/migrate-v1/).

**P1 — Framework / SDK agents (one-line middleware)**

| Target                    | Integration surface                                                                                                   | Pre-exec                                    | Block / hold                                                                 |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- | ---------------------------------------------------------------------------- |
| **LangGraph / LangChain** | `HumanInTheLoopMiddleware` / custom middleware; `interrupt()` in tools or before tool node; `wrap_tool_call`          | After model proposes tool, before tool runs | Interrupt pause + approve/edit/reject; or short-circuit in `wrap_tool_call`  |
| **DeepAgents**            | `create_deep_agent(..., middleware=[...])`; same LangChain middleware stack (`wrap_tool_call`, HITL / `interrupt_on`) | Around each tool call via middleware        | Don’t call `handler(request)` / return reject ToolMessage; or HITL interrupt |
| **Generic SDK wrapper**   | Python/TS helper: wrap tool functions or a tool-executor callback                                                     | Before user tool body runs                  | Raise / return deny; optional rewrite args                                   |
| **MCP tools (optional)**  | MCP proxy adapter in front of MCP servers                                                                             | Before MCP tool dispatch                    | Deny/hold at proxy; use when tools are MCP-only                              |

Docs: [LangChain HITL](https://docs.langchain.com/oss/python/langchain/human-in-the-loop), [LangGraph interrupts](https://docs.langchain.com/oss/python/langgraph/interrupts), [LangChain custom middleware](https://docs.langchain.com/oss/python/langchain/middleware/custom), [Deep Agents customization](https://docs.langchain.com/oss/python/deepagents/customization).

**Goal**

- Ship the shared core + conformance tests first.
- Ship P0 adapters via `actalog init` / uninstall.
- Ship P1 adapters as drop-in middleware / wrappers (one import + one config line; not a rewrite of the agent graph).
- Every intercepted action hits the same local session log with classification fields.

Unsigned local action log is enough for this milestone. Signing belongs to the signed-log epic.

**Out of scope**

- Policy evaluation UX / approval product UI beyond the hold/deny path needed for interception (see ACT-8: https://linear.app/actalog/issue/ACT-8/epic-policy-engine-settings-hierarchy-approval-queue-and-task)
- Snapshot/restore engines for git, Postgres, S3/R2, local paths
- Resource-level credential proxy as primary control plane
- Requiring alternate launch commands
- Windows, hosted multi-tenant, payment/message adapters (MVP exclusions)
- Persistent portable identity (Phase 3)

## Acceptance Criteria

**Source:** Acceptance

**Core**

- [ ] Stable local API/protocol for classify → evaluate → log (allow / hold / deny / rewrite)
- [ ] Conformance fixture suite that every adapter must pass
- [ ] Local session log with classification fields for every intercepted action

**Zero friction**

- [ ] After one-time setup, users still run `claude` / Cursor Agent / `codex` / `opencode` / their LangGraph·DeepAgents process **unchanged**
- [ ] Clean uninstall / remove middleware without breaking unrelated hooks/plugins

**Harness matrix**

- [ ] **P0** adapters: Claude Code, Cursor, Codex, OpenCode — destructive calls seen before execution and blockable/holdable
- [ ] **P1** adapters: LangGraph/LangChain middleware, DeepAgents middleware, generic Python/TS tool wrapper — same core path
- [ ] Optional MCP proxy adapter documented and able to gate MCP tool calls when used
- [ ] Each adapter passes the conformance suite

**Docs**

- [ ] `docs/design.md#interception` and `docs/architecture.md` match this core+adapter model

## Comments

### Comment 1 - Bryan Mendoza (2026-11-06 22:25 UTC)

**Design decision — Nov 6, 2026 (America/El_Salvador):** Bryan chose native-hook interception over a launch wrapper or resource proxy.

- **Why:** A wrapper / alternate launch path adds friction — users who already run Claude Code / Cursor / Codex would have to change how they start the agent.
- **Approach:** Use each harness’s native hooks (`PreToolUse` / `preToolUse` / `beforeShellExecution` / etc.), installed once with `actalog init`. Launch commands stay unchanged.
- **Not chosen for now:** Postgres/S3/git credential proxy as the primary control plane (possible later backstop if hooks are bypassed).

Description rewritten accordingly; acceptance criteria updated for zero-friction launch + clean uninstall.

### Comment 2 - Bryan Mendoza (2026-11-06 22:27 UTC)

**Update — Nov 6, 2026 (America/El_Salvador):** Bryan: Actalog must work with Claude Code, Cursor, OpenCode, Codex, **and any harness** (DeepAgents, low-level LangGraph, custom agents).

- Kept **zero friction** (one-time setup; launch path unchanged).
- Redesigned as **harness-agnostic core** (classify → evaluate → log) + **thin adapters**.
- **P0:** Claude Code, Cursor, Codex, OpenCode (native hooks/plugins — OpenCode V2 `ctx.tool.hook("execute.before")` verified).
- **P1:** LangGraph/LangChain middleware + interrupts, DeepAgents middleware, generic Py/TS wrapper.
- MCP proxy = optional adapter; resource proxy still later backstop only.
- Child issues: ACT-53 (core+conformance), ACT-54–57 (P0), ACT-58–60 (P1), ACT-61 (MCP optional).

### Comment 3 - Bryan Mendoza (2026-11-08 03:55 UTC)

Revisión 7 nov 2026: los hooks y actalog init siguen alineados, pero hold/deny y el log propio contradicen la decisión de runtime judge. Propongo conservar los adaptadores y cambiar el contrato a calificación, evaluación y steering, consumiendo identidad y eventos existentes mediante OAuth/MCP, OTel GenAI y OCSF, sin bloquear ni pedir aprobación humana.

### Comment 4 - Bryan Mendoza (2026-11-08 06:12 UTC)

**Integration note (Nov 8, 2026): how hooks work and what that means for Actalog**

- Harness hooks (Claude Code, Cursor, Codex) aren't code injected into the harness runtime. They're commands declared in the harness config. On each event (for example `PreToolUse`) the harness runs them as a separate process, sends the event as JSON on stdin, and reads the exit code and stdout/stderr.
- A hook `command` can be any executable, including a compiled binary (Go/Rust). Plan: `actalog init` installs a small, fast Go binary as the hook in each harness, once. The user keeps launching their agent unchanged.
- Anything installed on the user's machine (a hook script or binary, a local stdio MCP server) is visible. It can be run, inspected, and decompiled. Compiling only hides the source.
- Same for competitors: Keycard and Agentic Fabriq ship a thin client (a hook or plugin, a local MCP server). Their real product (policy engine, vault, token exchange, audit log) runs in their cloud and is closed.
- **Implication:** the hook integration isn't a moat. Anyone can copy it. Keep the hook thin (collect event plus context, call the judge, return feedback) and keep the scoring/steering/outcome-verification logic in the judge service (hosted, or the customer's VPC for enterprise).
- Consistent with the runtime-judge positioning (ACT-8): the hook gives the model feedback for steering. It doesn't act as a firewall. Even though some hook contracts let a non-zero exit code block a call, Actalog does not use hooks to block execution.

### Comment 5 - Bryan Mendoza (2026-11-08 06:48 UTC)

**Security requirement (Nov 8, 2026): Actalog must not become a new attack surface**

An Actalog hook runs on every agent action, so a replaced binary or a hijacked hook config would hand an attacker a privileged spot inside the user's agent loop. We have to design against this from the start, not patch it later.

**Threats**

- Binary replacement: someone swaps the Actalog hook binary for a malicious one.
- Config hijack: someone edits the harness hook config to point at their own command (this skips our binary entirely, so signing alone isn't enough).
- The agent itself modifying its own hook config or the Actalog install (prompt injection, or a misbehaving agent).
- Supply chain: compromised release, update channel, or dependency.
- Malicious or spoofed judge server, or a man in the middle between hook and judge.
- Data leakage: the hook sees prompts, tool inputs, and possibly secrets.

**Requirements**

- Signed releases with published checksums and build provenance (e.g. Sigstore/cosign, SLSA, SBOM). Platform signing too (macOS notarization, Windows Authenticode).
- `actalog init` verifies the signature before installing and pins the binary hash. A check (`actalog doctor` plus a check on each run) detects when the binary or the hook entries in the harness config change, and alerts the user/admin.
- Install the binary and config in a location the agent can't write to. Where the harness supports managed or enterprise policy settings, use them so users and agents can't override the hook.
- Mutually authenticated TLS to the judge, with a pinned server identity. The judge rejects clients whose binary hash or attestation doesn't match a known release.
- The hook never executes code or commands that come from the server. The judge only returns structured scores and feedback text.
- Signed and verified auto-updates only, with rollback protection.
- Data minimization: redact secrets before sending, short-lived credentials, no long-lived keys stored on disk in plain text, no listening network port.
- Tampering is reported loudly (to the user and the dashboard), never silently ignored.

This ties into the threat model in ACT-47.

## Retrieval Warnings

- Linear is mapped to the Jira snapshot template (user-approved adaptation); Workspace and Project metadata use the Linear workspace slug `actalog` and team key `ACT`. The Linear project is "Actalog — Product" (see Custom Fields).
- Reporter is the Linear issue creator. Resolution, Components, Sprint, Epic, Fix Version, Affects Version, and Due Date have no Linear equivalent or are empty.
- Acceptance criteria came from the description's `## Acceptance` section (no dedicated field; label `Acceptance` is not one of the shared labels), per the dispatch instruction.
- The attached GitHub mirror (b-mendoza/actalog#62) is stale and was not fetched.
- ACT-47 is a live `relatedTo` relation of ACT-6. The fetch agent first excluded it because of a wrong premise in its brief. The orchestrator then read ACT-47 and its comments directly (2026-11-08) and added it under Linked Issues. ACT-47 is a GTM sub-issue of ACT-25.
- Linear inline issue-reference markup is rendered as readable issue references. This changes markup, not the source requirements.
- Source conflicts are preserved. The ACT-6 description and criteria still require allow/hold/deny/rewrite and a local log, while newer comments specify a non-blocking runtime judge and server-side scoring. ACT-8 also retains its earlier approval and deny criteria alongside the newer runtime-judge decision.

## Subtasks

### ACT-53: Core host API + conformance suite

- **Status:** Backlog
- **Assignee:** _None_
- **Type:** Product

#### Description

Parent: ACT-6.

**Goal**

Stable local classify → evaluate → log API/protocol that every harness adapter calls. Adapters must not reimplement policy or logging.

**Scope**

- Request/response contract: tool name, args, cwd, session id, harness id, destructiveness hints → allow | hold | deny | rewrite
- Local session log with classification fields
- Conformance fixture suite (destructive shell, file delete/write, MCP-ish tool, hold→resume, deny with agent-visible reason)
- Document how adapters plug in

**Acceptance**

- [ ] Protocol documented and versioned
- [ ] Conformance suite runnable; failing adapter cannot claim “done”
- [ ] Unsigned local log written for every decision

#### Comments

##### Comment 1 - Bryan Mendoza (2026-11-08 03:55 UTC)

Revisión 7 nov 2026: el contrato allow/hold/deny y el log de sesión propio contradicen el runtime judge sin bloqueo ni permisos. Propongo definir respuestas de scoring, evaluación y steering, probarlas en la suite de conformidad y emitir evidencia correlacionada con los eventos existentes de OTel GenAI y OCSF.

### ACT-54: Adapter: Claude Code hooks

- **Status:** Backlog
- **Assignee:** _None_
- **Type:** Product

#### Description

Parent: ACT-6. **P0.**

**Goal**

Wire Claude Code native hooks (`PreToolUse` / `PostToolUse` in `~/.claude/settings.json` or `.claude/settings.json`) to the Actalog core via `actalog init`. Zero launch friction.

**Acceptance**

- [ ] `actalog init` installs hooks; user still runs `claude` unchanged
- [ ] Destructive tools seen before exec; block/hold/rewrite work
- [ ] Clean uninstall; passes ACT-6 conformance suite

#### Comments

##### Comment 1 - Bryan Mendoza (2026-11-08 03:55 UTC)

Revisión 7 nov 2026: exigir block/hold en el adaptador de Claude Code contradice que Actalog evalúa y hace steering sin detener la ejecución. Propongo conservar PreToolUse/PostToolUse y actalog init, pero cambiar la aceptación a calificación y feedback al modelo; la decisión de parar queda en el agente o el harness.

##### Comment 2 - Bryan Mendoza (2026-11-08 06:12 UTC)

**Implementation note (Nov 8, 2026)**

- Claude Code hooks are commands in `settings.json`. Claude Code runs each one as a separate process per event (`PreToolUse`, `PostToolUse`, etc.), passes the event JSON on stdin, and reads the exit code plus stdout/stderr (or JSON output).
- The hook command can be a compiled binary. `actalog init` should register the Actalog Go binary for the relevant events. No change to how the user launches `claude`.
- The binary is visible on the user's machine and can be decompiled. Keep it thin (event + context → judge API → feedback). Scoring and steering logic stays server-side.
- Use the hook's feedback channel to steer the model, not to block. Actalog is a runtime judge, not a firewall (see ACT-8 and the ACT-6 note).
- Verify the exact JSON input/output fields against the current Claude Code hooks docs before building.

##### Comment 3 - Bryan Mendoza (2026-11-08 06:48 UTC)

**Security (Nov 8, 2026):** this adapter must meet the security requirements in the ACT-6 comment: signed binary, hash pinned by `actalog init`, tamper detection for both the binary and the Claude Code hook entries, install location the agent can't write to, managed settings where available, mTLS to the judge, and no server-provided code execution.

### ACT-55: Adapter: Cursor hooks

- **Status:** Backlog
- **Assignee:** _None_
- **Type:** Product

#### Description

Parent: ACT-6. **P0.**

**Goal**

Wire Cursor hooks (`preToolUse`, `beforeShellExecution`, `beforeMCPExecution` in `hooks.json`) to the Actalog core via `actalog init`.

**Acceptance**

- [ ] Init installs hooks; Cursor Agent launch unchanged
- [ ] Shell / MCP / generic tools gated before exec
- [ ] Clean uninstall; passes conformance suite

#### Comments

##### Comment 1 - Bryan Mendoza (2026-11-08 03:55 UTC)

Revisión 7 nov 2026: usar los hooks de Cursor para hacer gating convierte al adaptador en una capa de bloqueo. Propongo conservar la instalación con actalog init y los eventos previos y posteriores, usándolos para scoring, evaluación y steering autónomo, no para hold/deny ni aprobación humana.

##### Comment 2 - Bryan Mendoza (2026-11-08 06:12 UTC)

**Implementation note (Nov 8, 2026)**

- Cursor hooks follow the same model as Claude Code: config-declared commands run as separate processes per event, event JSON on stdin, response via exit code/stdout.
- Reuse the same Actalog Go binary installed by `actalog init`, with a thin Cursor-specific mapping of event fields.
- The binary on the user's machine is inspectable. Keep the judge logic server-side.
- Feedback is for steering, not blocking (see ACT-8 and the ACT-6 note).
- Confirm the event names and payload schema against the current Cursor hooks docs before building.

##### Comment 3 - Bryan Mendoza (2026-11-08 06:48 UTC)

**Security (Nov 8, 2026):** this adapter must meet the security requirements in the ACT-6 comment: signed binary, hash pinned by `actalog init`, tamper detection for both the binary and the Cursor hook config, install location the agent can't write to, managed/enterprise settings where available, mTLS to the judge, and no server-provided code execution.

### ACT-56: Adapter: Codex hooks

- **Status:** Backlog
- **Assignee:** _None_
- **Type:** Product

#### Description

Parent: ACT-6. **P0.**

**Goal**

Wire Codex CLI hooks (`PreToolUse` in `~/.codex/hooks.json` / `config.toml`) to the Actalog core. Document `/hooks` trust step in init UX.

**Acceptance**

- [ ] Init installs hooks; user still runs `codex` unchanged
- [ ] Trust/review documented; block/hold before exec
- [ ] Clean uninstall; passes conformance suite

#### Comments

##### Comment 1 - Bryan Mendoza (2026-11-08 03:55 UTC)

Revisión 7 nov 2026: block/hold antes de ejecutar contradice la decisión de runtime judge sin bloqueo. Propongo mantener los hooks de Codex y actalog init, y validar que entreguen scoring y steering al modelo; cualquier decisión de parar pertenece al agente o al harness.

##### Comment 2 - Bryan Mendoza (2026-11-08 06:12 UTC)

**Implementation note (Nov 8, 2026)**

- Same approach as ACT-54 and ACT-55: the Codex hook is a command that the harness runs as a separate process, which can be the same compiled Actalog Go binary installed once by `actalog init`.
- Keep the binary thin (it is visible and decompilable on the user's machine). Scoring and steering live in the judge service.
- Feedback steers the model; Actalog doesn't block execution (see ACT-8 and the ACT-6 note).
- Check which hook events and payloads Codex currently exposes before building, since its hook support may differ from Claude Code's and Cursor's.

##### Comment 3 - Bryan Mendoza (2026-11-08 06:48 UTC)

**Security (Nov 8, 2026):** this adapter must meet the security requirements in the ACT-6 comment: signed binary, hash pinned by `actalog init`, tamper detection for both the binary and the Codex hook config, install location the agent can't write to, managed settings where available, mTLS to the judge, and no server-provided code execution.

### ACT-57: Adapter: OpenCode plugin

- **Status:** Backlog
- **Assignee:** _None_
- **Type:** Product

#### Description

Parent: ACT-6. **P0.**

**Goal**

Ship an OpenCode V2 plugin using `ctx.tool.hook("execute.before", …)` (and `execute.after` for audit), installed via `actalog init` into `plugins` / `.opencode/plugins/` / `~/.config/opencode/plugins/`.

**Acceptance**

- [ ] One-time plugin install; `opencode` launch unchanged
- [ ] Reject before tool execute maps to core deny/hold
- [ ] Clean remove; passes conformance suite

#### Comments

##### Comment 1 - Bryan Mendoza (2026-11-08 03:55 UTC)

Revisión 7 nov 2026: rechazar herramientas y mapear deny/hold desde el core contradice el alcance actual de Actalog. Propongo conservar el plugin y la instalación sin fricción, pero usar sus hooks para evaluar y hacer steering antes de ejecutar y verificar el resultado después, sin bloquear.

### ACT-58: Adapter: LangGraph / LangChain middleware

- **Status:** Backlog
- **Assignee:** _None_
- **Type:** Product

#### Description

Parent: ACT-6. **P1.**

**Goal**

One-line Actalog middleware for LangGraph / LangChain agents: `wrap_tool_call` and/or HITL/`interrupt()` path that calls the shared core before tools run. Not a graph rewrite.

**Acceptance**

- [ ] Drop-in middleware (one import + one list entry)
- [ ] Pre-tool see/block/hold via core; agent process launch unchanged
- [ ] Passes conformance suite

#### Comments

##### Comment 1 - Bryan Mendoza (2026-11-08 03:55 UTC)

Revisión 7 nov 2026: HITL, interrupt y see/block/hold plantean una capa de aprobación y bloqueo que ya no queremos construir. Propongo mantener el middleware de una línea y reenfocarlo en scoring, evaluación y steering autónomo, consumiendo los eventos del framework sin pausar para aprobación humana.

### ACT-59: Adapter: DeepAgents middleware

- **Status:** Backlog
- **Assignee:** _None_
- **Type:** Product

#### Description

Parent: ACT-6. **P1.**

**Goal**

Actalog middleware for `create_deep_agent(..., middleware=[actalog...])` using Deep Agents’ LangChain middleware stack (`wrap_tool_call` / HITL).

**Acceptance**

- [ ] One-line middleware add; no rewrite of Deep Agents internals
- [ ] Tool calls gated through core before `handler(request)`
- [ ] Passes conformance suite

#### Comments

##### Comment 1 - Bryan Mendoza (2026-11-08 03:55 UTC)

Revisión 7 nov 2026: HITL y el gating antes de handler(request) plantean aprobación o bloqueo, no el runtime judge acordado. Propongo conservar el middleware de una línea y usarlo para calificar, evaluar y hacer steering al modelo de forma autónoma, consumiendo eventos existentes.

### ACT-60: Adapter: Generic SDK tool wrapper

- **Status:** Backlog
- **Assignee:** _None_
- **Type:** Product

#### Description

Parent: ACT-6. **P1.**

**Goal**

Python + TypeScript helpers to wrap arbitrary tool functions / tool executors so custom low-level agents (any harness) hit the Actalog core with one-line wrap/config.

**Acceptance**

- [ ] `wrap_tool` / executor helper in Py + TS
- [ ] Deny/hold/rewrite before user tool body runs
- [ ] Passes conformance suite

#### Comments

##### Comment 1 - Bryan Mendoza (2026-11-08 03:55 UTC)

Revisión 7 nov 2026: deny/hold antes de ejecutar la herramienta contradice que Actalog no bloquea ni detiene la ejecución. Propongo conservar el wrapper Python/TypeScript, pero definir su contrato como scoring, evaluación y steering al modelo, con verificación posterior y undo cuando sea posible.

### ACT-61: Adapter: MCP proxy (optional)

- **Status:** Backlog
- **Assignee:** _None_
- **Type:** Product

#### Description

Parent: ACT-6. **Optional.**

**Goal**

Optional MCP proxy adapter that gates MCP tool dispatch through the Actalog core when tools are MCP-based. Complements native hooks; not the only interception surface.

**Acceptance**

- [ ] Proxy can allow/hold/deny MCP tools via core
- [ ] Documented as optional; does not replace P0 hook adapters
- [ ] Passes MCP-related conformance fixtures

#### Comments

##### Comment 1 - Bryan Mendoza (2026-11-08 03:55 UTC)

Revisión 7 nov 2026: permitir, retener o denegar llamadas MCP hace del proxy una capa de permisos que Actalog no debe implementar. Propongo que, si mantenemos este adaptador opcional, sirva para evaluación y steering, consumiendo la identidad y autorización MCP existentes sin controlar el acceso.

##### Comment 2 - Bryan Mendoza (2026-11-08 06:12 UTC)

**Note (Nov 8, 2026)**

- A local stdio MCP server is a process on the user's machine, so it's visible and inspectable like a hook. A remote MCP server runs on the vendor's side, and the client only sees its tool list and responses.
- If we build this adapter, it should be a thin proxy that forwards tool calls and context to the judge service. No scoring logic in the local component.
- Hooks remain the primary zero-friction path (ACT-6). This stays optional.

##### Comment 3 - Bryan Mendoza (2026-11-08 06:48 UTC)

**Security (Nov 8, 2026):** a local MCP proxy sits in the path of every tool call, so it carries the same risk as the hooks. It must meet the security requirements in the ACT-6 comment (signed binary, hash pinning, tamper detection, non-writable install, mTLS to the judge, no server-provided code execution, secret redaction).

## Linked Issues

### relates: ACT-47 - Publish one-page threat model + verifier trust story for regulated/self-hosted buyers

- **Status:** Todo
- **Assignee:** _None_
- **Type:** GTM

#### Description

Publish one-page threat model + verifier trust story for regulated/self-hosted buyers.

#### Comments

##### Comment 1 - Bryan Mendoza (2026-11-08 03:55 UTC)

Revisión 7 nov 2026: una historia de confianza centrada en un verifier de logs propio ya no encaja con consumir identidad y eventos existentes. Propongo centrar el threat model en límites del scoring, evaluación y steering, verificación del resultado y undo, y documentar la correlación con OAuth/MCP, OTel GenAI y OCSF.

##### Comment 2 - Bryan Mendoza (2026-11-08 06:48 UTC)

**Add to the threat model (Nov 8, 2026)**

The threat model has to cover Actalog itself as an attack surface: binary replacement, hook config hijack, the agent editing its own hooks, supply chain/update compromise, spoofed judge server, and data leakage from hook payloads. The mitigations required (signed releases plus provenance, hash pinning and tamper detection in `actalog init`/`actalog doctor`, non-writable install, managed settings where available, mTLS with attestation, no server-provided code execution, signed updates, secret redaction) are listed in the ACT-6 comment.

### relates: ACT-8 - Epic: Runtime judge — action scoring, evaluation, steering, and task validation

- **Status:** Todo
- **Assignee:** Bryan Mendoza
- **Type:** Epic, Product

#### Description

GitHub mirror: [https://github.com/b-mendoza/actalog/issues/64](https://github.com/b-mendoza/actalog/issues/64)

**Context**

Actalog leads with validation and ownership, not firewall-style blocking (`docs/product-decisions.md#validation-and-ownership`). Phase 1 week 2 builds the [settings hierarchy](docs/design.md#settings-hierarchy), [policy rules](docs/design.md#policy), CLI approval queue, and task-match validation. Undo remains the safety net after validation.

**Goal**

- Apply dashboard defaults first; repository/directory settings override (planned hierarchy from recovery decision 7)
- Classify filesystem, git, SQL, and S3 actions
- Outcomes: `allow` | `snapshot-then-allow` | `require-approval` | `deny`
- Validate each action against the delegated task; judge risk and likelihood of success/failure
- Escalating checks: fast/low-cost first; slower/expensive when confidence is low
- Fail closed: if validation cannot run, errors, or cannot decide confidently → `require-approval`
- Neither `allow` nor `snapshot-then-allow` bypasses host validation; extensions may only tighten outcomes
- MVP defaults: reversible deletes/overwrites/bulk → `snapshot-then-allow`; production connection strings/credentials → `require-approval`

**Out of scope**

- Intent-scoped grants and credential brokering (Phase 4)
- Team hosted policies and Slack/mobile approval routing (Phase 2)
- Payment / message adapters (MVP out of scope)
- Choosing concrete ML models for validation steps (open questions in `docs/design.md#policy`)

**Acceptance**

- [ ] Effective settings resolve through the documented hierarchy
- [ ] Policy evaluation returns one of the four outcomes with logged reasons
- [ ] Host validation runs for every action and can escalate to approval or deny
- [ ] CLI approval queue can hold, approve, or reject a pending action
- [ ] Fail-closed behavior is covered by tests
- [ ] Docs match `docs/design.md#policy` and validation decisions in `docs/product-decisions.md`

**Decisión (7 nov 2026): verificación en vivo antes, durante y después**

- **Qué hace Actalog:** es la capa que juzga, califica, valida y evalúa las acciones del agente en tiempo de ejecución. No es un firewall ni una capa de permisos: no bloquea ni detiene la ejecución.
- **Antes y durante:** cada acción se califica y se evalúa, y se le hace steering al modelo para que no llegue a un resultado negativo. Lo ideal es que nunca haga falta que una persona apruebe las solicitudes del agente: el sistema lo resuelve solo.
- **Después:** verificar el resultado real y deshacer cuando se pueda.
- **Para lo irreversible:** en un pago, un DROP de una DB o un correo enviado, el peso está en calificar y hacer steering antes de ejecutar. Si hay que parar, esa decisión la toma el agente o el harness, no Actalog.
- **Qué se reutiliza:** la identidad y el log de acciones y eventos se toman de lo que ya existe: el harness, OAuth/MCP y OTel. Actalog no implementa permisos, vault de credenciales ni identidad.

#### Comments

##### Comment 1 - Bryan Mendoza (2026-11-08 03:55 UTC)

Revisión 7 nov 2026: la decisión añadida y el título ya describen el runtime judge, pero los objetivos y criterios anteriores todavía incluyen approvals, deny y fail-closed. Propongo sustituirlos por scoring, evaluación y steering autónomo, sin bloquear ni pedir aprobación humana; si hay que parar, decide el agente o el harness.

## Attachments

| Filename   | Type                                                  | Size    |
| ---------- | ----------------------------------------------------- | ------- |
| GitHub #62 | link (https://github.com/b-mendoza/actalog/issues/62) | Unknown |

## Custom Fields

| Field Name | Value                     |
| ---------- | ------------------------- |
| Priority   | {"name":"High","value":2} |
| Project    | Actalog — Product         |
| Team       | Actalog                   |
