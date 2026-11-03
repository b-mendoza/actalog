# Roadmap

Big vision, concrete first steps. The MVP is scoped to be built solo in about 4 to 6 weeks. Undo and a signed log lead the pitch. The identity and permissions layer is part of the current scope. It will be open source. The phases below describe build order within this scope.

## Phase 0: Founding docs (now)

- [x] README, vision, architecture, roadmap
- [x] Implementation language (Go and TypeScript)
- [ ] Gate 0: 10 to 15 interviews before more build work (see [docs/product-decisions.md](../../docs/product-decisions.md))

## Phase 1: MVP (about 4 to 6 weeks, solo)

Goal: a developer can run an agent under Bedrock, let it do something destructive, and reverse it in one command, with a signed log of everything that happened.

### Milestone 1: Session and interception (week 1)

- `bedrock run -- <harness>` starts a session and launches the harness
- Per-session keypair and identity claims (agent ID, model, harness, initiator)
- MCP proxy forwarding tool calls for Cursor and Claude Code
- Claude Code hooks for shell commands
- Every intercepted action written to a local log (unsigned is fine at this point)

### Milestone 2: Policy engine (week 2)

- `bedrock.yaml` parser with `allow`, `snapshot-then-allow`, `require-approval` and deny
- Safe defaults: deletes and bulk ops snapshotted, production credentials require approval, irreversible actions require approval
- Approval queue in the CLI
- Action classification for filesystem, git, SQL and S3 operations

### Milestone 3: Local filesystem and git snapshots (week 3)

- Copy-on-write snapshot or `git stash` / worktree before writes and deletes
- `.git` protection
- `bedrock rollback <id>` for filesystem and git actions

### Milestone 4: Postgres and S3/R2 (weeks 4 to 5)

- SQL parsing and classification (`DROP`, `TRUNCATE`, `DELETE` without `WHERE`)
- Neon/Supabase branch-before-execute and restore-from-branch
- S3/R2 versioning enforcement and refusal of version deletes
- Rollback for both targets

### Milestone 5: Signed log, timeline and demo (weeks 5 to 6)

- Hash-chained, signed log entries with sequence numbers and a local verify command
- Timeline UI: per-session actions, diffs, revert buttons
- Codex CLI integration
- **Wedge demo:** replay the "agent deleted prod DB" scenario and roll it back in one command

### MVP exit criteria

- Works under Claude Code, Codex CLI and Cursor
- Reverses filesystem, git, Postgres (Neon/Supabase) and S3/R2 destructive actions
- Log verification detects an edit, a removal or a reorder inside the chain. It does not detect a cut at the end or a full rewrite that the writer signs again. Those cases need an external checkpoint, which is not in the MVP.
- Irreversible actions are held for approval, never claimed as rollback-able

## Phase 2: Developers and teams

- Hosted timeline, Postgres/S3 snapshots, 30-day retention, multiple machines (Pro)
- Shared team policies, approval routing (Slack/mobile), signed audit export, 1-year retention (Team)
- 10 design partners on one stack (Claude Code plus git plus Postgres) to start
- Guides and examples for the open signed log specification, so other harnesses can write the log

## Phase 3: Agent identity

- Persistent agent identities issued, rotated and revoked by Bedrock
- Portable across harnesses, clouds and SaaS, not tied to one vendor's directory
- Delegation chains (human to agent to sub-agent) recorded and enforced, built against the IETF drafts
- MCP authorization that works across clients, tracking the current MCP spec

## Phase 4: Access management

- Intent-scoped grants: approve an intent once, check every call against it
- Short-lived, task-scoped credentials brokered by Bedrock so agents never hold raw secrets
- Mid-session revocation that also rolls back what the agent already did
- Kill switch that works across tools

## Phase 5: System of record for agents

- Platform/API offering for sandbox and agent-SaaS vendors that want to embed identity and undo
- Enterprise requirements: SSO, SOC 2, longer retention, compliance exports
- Bedrock as the identity, policy, approval and audit platform for every agent a company runs

## Business model (from research, to be validated)

| Tier | Price | What it includes |
|---|---|---|
| Free | $0 | Local filesystem and git snapshots, policy, CLI |
| Pro | $12/mo | Hosted timeline, Postgres/S3 snapshots, 30-day retention, multiple machines |
| Team | $49/user/mo or $299/mo flat | Shared policies, approval routing, signed audit export, 1-year retention |
| Platform/API | Usage-based | Per protected action or per GB snapshotted |

Also floated: enterprise pricing per agent seat or per protected action, plus a small fee per rollback.

## Open decisions

| Decision | Status | Notes |
|---|---|---|
| **Implementation language** | Decided (MVP) | Go for the backend/CLI side and TypeScript/React for the frontend. We chose this stack for the MVP. This choice can change. Constraints: fast local CLI and proxy, solid SQL parsing, easy distribution on macOS and Linux. |
| **Hosting** | Open | Ideas on file: Cloudflare Durable Objects for per-session coordination, R2 for snapshots, Neon/Supabase branching for DBs. MVP is local-only, so this can wait until Phase 2. |
| **Public product name** | Open | "Bedrock" is a private codename. It also collides with AWS Bedrock (AgentCore), so it should not ship as the public name. Amazon Bedrock AgentCore payments (Aug 18, 2026, per Startup Lab) is a second collision. That second collision is unverified. CLI and config names (`bedrock run`, `bedrock.yaml`) follow whatever is chosen. |
| OSS boundary and license | Boundary decided (Nov 3, 2026); license open | Open source from the first commit: the identity and permissions layer, the signed log specification and the verifier. Closed source: undo, extensions and their interface contract, the integrations that Bedrock builds, and the engine that runs and manages them. Only Bedrock builds extensions. The license is not decided. See [docs/product-decisions.md](../../docs/product-decisions.md). |
| Log format | Decided (Nov 3, 2026) | The signed log specification is open source from the first commit. See the OSS boundary row. |
| External checkpoint and witness | Open | Not in the MVP. Decide if Bedrock needs a checkpoint held outside the writer and a witness. See [docs/receipts-audit.md](../../docs/receipts-audit.md). |
| First paying segment | Leaning | Startups with 2 to 50 engineers giving agents cloud and DB credentials. |

## Risks to watch

- Harness vendors already ship checkpoints. Rubrik sells agent undo to enterprises.
- Platforms bundling agent identity for free (AWS AgentCore, Microsoft Agent 365)
- Tilde.run expanding beyond its sandbox
- Standards churn (IETF delegation drafts, MCP auth changes)
- Snapshot storage cost on large data
