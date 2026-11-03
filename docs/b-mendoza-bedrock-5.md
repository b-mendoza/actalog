# b-mendoza-bedrock-5: Actalog MVP: first working undo for git and Postgres

> Retrieved on: 2026-11-03 00:29 UTC Source: https://github.com/b-mendoza/bedrock/issues/5 Repository: b-mendoza/bedrock | Issue: #5

## Metadata

| Field | Value |
| ------------ | ----- |
| ISSUE_SLUG | b-mendoza-bedrock-5 |
| Repository | b-mendoza/bedrock |
| Issue number | 5 |
| State | OPEN |
| Author | b-mendoza |
| Created | 2026-10-31 01:27 UTC |
| Updated | 2026-11-02 16:49 UTC |
| Closed | _None_ |
| URL | https://github.com/b-mendoza/bedrock/issues/5 |

## Description

**Goal**

Ship the first working undo: a real commit that takes a snapshot of a git repo before an agent action and rolls it back with one command. Add Postgres if time allows.

Deadlines (El Salvador time, UTC-6): the a16z speedrun closed Nov 2, 1:59 AM (passed, not submitted). YC closes Nov 2, 10:00 PM.

This issue is the main tracking issue. Code work starts from this list.

**Naming**

The public project name is Actalog (decided Nov 1, applied in [PR #8](https://github.com/b-mendoza/bedrock/pull/8), merged Nov 2). The repository and the Go module keep the name `bedrock` for now, so CLI and config names in this issue still say `bedrock`.

**Confirmed**

These facts are true on `main` at `f15552bc` (Nov 2).

- `cli/` is a Go module named `bedrock`. Today it runs an HTTP health endpoint (`GET /api/health`) and sends telemetry. See [docs/architecture.md](https://github.com/b-mendoza/bedrock/blob/main/docs/architecture.md) and [cli/docs/architecture.md](https://github.com/b-mendoza/bedrock/blob/main/cli/docs/architecture.md).
- `frontend/` is a TypeScript and React service with TanStack Start and Vite. It shows a placeholder page and the health status. A public landing is in review in [PR #9](https://github.com/b-mendoza/bedrock/pull/9) (open).
- The undo engine is design only. Snapshots, rollback, the signed log, the git and Postgres targets, and the MCP proxy have no code yet. See [archive/docs/ARCHITECTURE.md](https://github.com/b-mendoza/bedrock/blob/main/archive/docs/ARCHITECTURE.md).
- The MVP plan is written: about 4 to 6 weeks, solo. See [archive/docs/ROADMAP.md](https://github.com/b-mendoza/bedrock/blob/main/archive/docs/ROADMAP.md).
- The first MVP target is teams that run coding agents, with git and Postgres as the first targets.
- Product text leads with undo and a signed record. Identity and access are later stages. Source: `docs/product-decisions.md` in [PR #4](https://github.com/b-mendoza/bedrock/pull/4) (open, docs only, not merged).
- Planned extension and receipts designs are in [PR #7](https://github.com/b-mendoza/bedrock/pull/7) (open, docs only, not merged).
- The "Okta for agents" pitch is removed. Agentic Fabriq and Keycard stay as reference competitors. They work on identity and permissions, not undo. They show the size of the long-term goal.

**Planned (design, not built)**

From the roadmap and architecture docs:

1. `bedrock run -- <harness>` starts a session and launches the agent harness.
2. Interception through an MCP proxy (Cursor, Claude Code) and Claude Code hooks for shell commands.
3. A policy file (`bedrock.yaml`) with `allow`, `snapshot-then-allow`, `require-approval` and deny.
4. Snapshots before each risky action: git and local files first, then Postgres (Neon or Supabase branches), then S3 or R2 versions.
5. `bedrock rollback <id>` reverses one action. The rollback is also written to the log.
6. A hash-chained, signed log per session, with a verify command.
7. A timeline UI with a revert button for each reversible action.
8. Wedge demo: an agent deletes a database and one command brings it back.

**First vertical slice**

Scope: git only, in a test setup. No harness, no proxy, no policy file. One real commit on `main` (through a PR) that works and has tests.

**Git snapshot and rollback**

- [ ] Pick the snapshot method for git and write it down in one paragraph (for example: a hidden ref under `refs/bedrock/snapshots/<id>` that points to a commit of the work tree and index).
- [ ] Add a package under `cli/internal/` for snapshots (name to decide).
- [ ] Define a snapshot record: ID, repo path, time, HEAD, branch, and the ref that holds the state.
- [ ] Implement `Snapshot(repoPath)`: save HEAD, the index and the work tree, including untracked files.
- [ ] Implement `Rollback(id)`: restore HEAD, the branch ref, the index and the work tree to the saved state.
- [ ] Store snapshot records in a local file under `.git/bedrock/` (plain JSON is enough for now).
- [ ] Add a CLI entry point: `snapshot` and `rollback <id>` subcommands, or a test harness command if a CLI change is too large.
- [ ] Test: create a temp repo, commit a file, take a snapshot.
- [ ] Test: after the snapshot, delete files, run `git reset --hard HEAD~1`, and add an untracked file. Roll back. The repo must match the snapshot exactly.
- [ ] Test: rollback with an unknown ID returns a clear error and changes nothing.
- [ ] Test: rollback twice in a row gives the same result.
- [ ] Write each snapshot and rollback as one line in a local append-only log file (unsigned is fine for this slice).
- [ ] Record a short terminal demo (under 60 seconds): break the repo, run rollback, show it restored.
- [ ] Update `docs/architecture.md` and `cli/docs/architecture.md` so they match the new code.

**Postgres (only if git is done)**

- [ ] Start a local Postgres in Docker for tests.
- [ ] Choose the method for the local test: `pg_dump` of one database, or a template database copy. Neon and Supabase branches come later.
- [ ] Implement `Snapshot(db)` and `Rollback(id)` for that method.
- [ ] Test: create a table with rows, take a snapshot, run `DROP TABLE`, roll back, check the rows.

**Done means**

- [ ] Tests pass in CI.
- [ ] The demo runs on a clean clone with the steps in the README.
- [ ] Application and landing text match what the code does on the day of submission. Until the slice above is merged, text must describe snapshot and rollback as planned or in progress, never as working today (this applies to the YC application of Nov 2).

**Direction (not built)**

- Undo for real-world actions taken by agents, for technical and non-technical people. Coding agents are the first step, not the limit.
- Agentic commerce and payments stay in the product scope. Actalog does not replace the checks that payment rails such as Stripe, Visa and Mastercard already run. Actalog records what the agent did and helps recover where prevention is not possible. Some actions cannot be reversed. Actalog must hold them for approval and never call them reversible.
- Later stages from the roadmap: persistent agent identity, delegation chains, intent-scoped grants, brokered credentials, revocation with rollback. Reference competitors for this area: Agentic Fabriq, Keycard.

**Out of scope for now (this slice)**

- MCP proxy, harness hooks and `bedrock run`.
- Policy file and approval queue.
- Signed log and verify command (plain log is fine for the slice).
- Neon, Supabase, S3 and R2 targets.
- Timeline UI.
- Payment interception. Payments stay in the product scope, but no payment code is part of this slice.
- Hosted service, Windows, enterprise SSO.

**Open questions**

- Rename of the repository, the Go module and the CLI binary from `bedrock` to the Actalog name. The public name is decided; the code names are not.
- Snapshot method for git: hidden refs, `git stash create`, or a worktree copy. Which one restores untracked and ignored files correctly?
- Do ignored files (for example `.env`) belong in the snapshot? They can hold secrets.
- Where do snapshot records live: inside `.git/` or in a user-level folder?
- Local and public posture: free to use with private code, or open local core. License not chosen.
- `archive/docs/ARCHITECTURE.md` still says payments are out of MVP scope as interception targets. Align it with the decision that payments stay in scope as a direction.
- Validation: the 10 interviews in `docs/product-decisions.md` (Gate 0) have not started. Who are the first 5 contacts?

## Acceptance Criteria

_None_

## Comments

_None_

## Retrieval Warnings

_None_

## Child Issues

_None_

## Linked Issues

_None_

## Labels

_None_

## Assignees

| Login | Name or _None_ |
| ----- | -------------- |
| b-mendoza | Bryan Mendoza |

## Milestone

_None_

## Projects

_None_

## Attachments

_None_
