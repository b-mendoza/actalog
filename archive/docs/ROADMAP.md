# Roadmap

Big vision, concrete first steps. The first build is scoped to be built solo. The practice world, the checks, and the locked record lead the pitch. Take-back and the locked record stay as the safety net. The identity and permissions layer is part of the current scope. It will be open source. The phases below describe build order within this scope.

## Phase 0: Founding docs (now)

- [x] README, vision, architecture, roadmap
- [x] Implementation language (Go and TypeScript)
- [ ] Gate 0: 10 to 15 interviews before more build work (see [docs/product-decisions.md](../../docs/product-decisions.md))

## Phase 1: First build (solo)

Goal: a person can let an agent try a destructive job in a practice world that Actalog built for that agent and that job, then take the action back if it still runs, with a locked record of what happened and why.

### Milestone 1: Session and interception

- `bedrock run -- <harness>` starts a session and launches the harness
- Per-session keypair and identity claims (agent ID, model, harness, initiator)
- MCP proxy forwarding tool calls for Cursor and Claude Code
- Claude Code hooks for shell commands
- Every intercepted action written to a local log (unsigned is fine at this point)

### Milestone 2: Generated net

- Host builds a practice world, checks, and a locked record for this agent and this task
- The net changes when the job changes
- Outcomes the host can generate: `allow`, `practice-then-allow`, `copy-then-allow`, `deny`
- No rule file a person writes
- No approval queue
- Action classification for pay, send, delete, book, filesystem, git, SQL, and S3 operations

### Milestone 3: Practice world and local take-back

- Practice world that matches the job
- Copy-on-write snapshot or `git stash` / worktree before writes and deletes
- `.git` protection
- `bedrock rollback <id>` for filesystem and git actions

### Milestone 4: Postgres and S3/R2 as a starting note

- SQL parsing and classification (`DROP`, `TRUNCATE`, `DELETE` without `WHERE`)
- Neon/Supabase branch-before-execute and restore-from-branch
- S3/R2 versioning enforcement and refusal of version deletes
- Take-back for both targets

### Milestone 5: Signed log, record view, and demo

- Hash-chained, signed log entries with a verify command
- Record view: per-session actions, diffs, take-back
- Codex CLI integration
- **Wedge demo:** the agent tries a destructive job in the practice world, the checks run, and take-back still works if the real action runs

### First-build exit criteria

- Works for an everyday pay, send, delete, or book job, and under Claude Code, Codex CLI, and Cursor as a starting note
- Reverses filesystem, git, Postgres (Neon/Supabase), and S3/R2 destructive actions where the target allows it
- Log verification detects any altered, removed, or reordered entry
- Irreversible actions run in the practice world first. They are never claimed as rollback-able. They are never held for a person to approve.

## Phase 2: People and teams

- Hosted record view, Postgres/S3 copies, 30-day retention, multiple machines (Pro)
- Shared team views, signed audit export, 1-year retention (Team)
- 10 design partners who already let an agent act
- Open, documented log format so other harnesses can write it

## Phase 3: Agent identity

- Persistent agent identities issued, rotated, and revoked by Actalog
- Portable across harnesses, clouds, and SaaS, not tied to one vendor's directory
- Delegation chains (person to agent to sub-agent) recorded and enforced, built against the IETF drafts
- MCP authorization that works across clients, tracking the current MCP spec

## Phase 4: Access management

- Task-scoped grants: the host builds checks for this intent, then checks every call against them
- Short-lived, task-scoped credentials brokered by Actalog so agents never hold raw secrets
- Mid-session revocation that also takes back what the agent already did
- Kill switch that works across tools

## Phase 5: System of record for agents

- Platform/API offering for sandbox and agent-SaaS vendors that want to embed identity and the generated net
- Enterprise requirements: SSO, SOC 2, longer retention, compliance exports
- Actalog as the identity, generated-check, and locked-record platform for every agent a company runs

## Business model (from research, to be validated)

| Tier | Price | What it includes |
|---|---|---|
| Free / OSS core | $0 | Local practice world, generated checks, CLI |
| Pro | $12/mo | Hosted record view, Postgres/S3 copies, 30-day retention, multiple machines |
| Team | $49/user/mo or $299/mo flat | Shared team views, signed audit export, 1-year retention |
| Platform/API | Usage-based | Per protected action or per GB copied |

Also floated: enterprise pricing per agent seat or per protected action, plus a small fee per take-back.

## Open decisions

| Decision | Status | Notes |
|---|---|---|
| **Implementation language** | Decided (first build) | Go for the backend/CLI side and TypeScript/React for the frontend. We chose this stack for the first build. This choice can change. Constraints: fast local host, solid SQL parsing, easy distribution on macOS and Linux. |
| **Hosting** | Open | Ideas on file: Cloudflare Durable Objects for per-session coordination, R2 for copies, Neon/Supabase branching for DBs. The first build is local-only, so this can wait until Phase 2. |
| **Public product name** | Decided for public text | The public name is Actalog. "Bedrock" is a private codename. It also collides with AWS Bedrock (AgentCore). Amazon Bedrock AgentCore payments (Aug 18, 2026, per Startup Lab) is a second collision. That second collision is unverified. CLI names (`bedrock run`) follow whatever is chosen. |
| OSS boundary and license | Open | The identity and permissions layer will be open source. The license and remaining OSS boundary are not decided. Research suggests an OSS core (local practice world, generated checks, CLI) with paid hosted log, team views, and retention. |
| Log format | Open | Whether to publish it as an open spec from day one or after the first build stabilizes. |
| First paying segment | Leaning | People who already let an agent act, then startups with 2 to 50 engineers giving agents cloud and DB credentials. |

## Risks to watch

- Harness vendors already ship checkpoints. Rubrik sells agent undo to enterprises.
- Platforms bundling agent identity for free (AWS AgentCore, Microsoft Agent 365)
- Tilde.run expanding beyond its sandbox
- Standards churn (IETF delegation drafts, MCP auth changes)
- Snapshot storage cost on large data
