CRITIQUE: PASS
Ticket: b-mendoza-bedrock-5 | Mode: upfront | Task: -
Artifact: docs/b-mendoza-bedrock-5-upfront-critique.md

## Critique Report

### Artifacts Reviewed

- `MAIN_PLAN_FILE`: docs/b-mendoza-bedrock-5-tasks.md
- `ARTIFACTS`:
  - docs/b-mendoza-bedrock-5-stage-1-detailed.md
  - docs/b-mendoza-bedrock-5-stage-2-prioritized.md
- Requirements source: docs/b-mendoza-bedrock-5.md.
- Prior decisions source: docs/b-mendoza-bedrock-5-tasks.md, `## Decisions Log`, with `PRIOR_DECISIONS_KIND=main-log`.
- Iteration: 2. This report replaces the iteration 1 critique. The main plan retains the decision history.
- Repository root for relative evidence paths: `/Users/b-mendoza/.t3/worktrees/bedrock/t3-09d184de`.
- Review scope: Check that the re-plan applies TC1, CQ1, CQ1a, CQ2, CQ3, and TQ-1-1. Check for new HIGH-or-higher risks from those decisions. Keep the approved scope choices and task deferrals.
- Review limits: I read the complete planning artifacts, the decision log, representative code, configuration, and current official documentation. I did not run tests, builds, CI, or destructive experiments. I changed only this report. I did not change Git state or GitHub.

### Codebase Verification

| Check | Finding |
| ----- | ------- |
| Package manager | `cli/go.mod` owns the Go tools. `cli/Taskfile.yml` defines backend commands. `frontend/package.json` declares pnpm 12.16.1. |
| Runtime | `cli/go.mod` declares module `bedrock` and Go 1.27.3. `frontend/package.json` declares Node.js 26.13.0. These are manifest values, not verified runtime versions. |
| Framework | `cli/main.go` uses `net/http` for one health route. The frontend manifest lists React, TanStack Start, and Vite. The plan does not add an application framework. |
| Test framework | `cli/main_test.go` uses Go tests and `testify/require`. The backend test task runs `go test -race -cover ./...`. The frontend manifest defines Vitest and Playwright commands. |
| Key dependencies | Backend application dependencies include `caarlos0/env`, `validator`, PostHog, and OpenTelemetry. No snapshot or Postgres application package exists under `cli/internal/`. The root Compose file has only backend and frontend services. |
| Existing patterns | `cli/main.go:42-67` loads HTTP configuration before telemetry setup. `cli/internal/config/config.go:19-40` requires the PostHog token. Task 5 correctly places local command dispatch before this path. `cli/.golangci.yml:77-88` requires injected logging. The plan follows that rule. |
| Cleanup and tests | `cli/docs/conventions.md:18-28` requires `errors.Join` for body and cleanup failures, explicit dependencies, and observable test results. Tasks 3, 6, 10, and 11 preserve these requirements. |
| CI | `.github/workflows/backend-checks.yaml:49-91` runs the backend test task and requires lint and test success. New internal-package tests enter the existing suite. Tasks 8 and 9 explicitly add the demo and database check wiring. |
| Delivery files | The root README is absent. Both architecture references describe the current HTTP service. The plan correctly treats the README as a new file and the architecture files as existing references. |
| Landing claims | `landing-how-it-works.mod.tsx:21-23` marks the flow as planned. `landing-security.mod.tsx:17-19` marks its guarantees as planned. Its secret-exclusion text needs comparison with the approved capture contract. Task 7 explicitly owns that comparison and permits no edit when the existing wording remains accurate. |
| Plan copies | The Stage 2 plan and the main plan's task body agree. Their only text difference before the main plan's validation report is a trailing blank line. Stage 1 carries the same decisions with A-to-K task labels. |

### Problem Framing Critique

| Item ID | Severity | Dimension | Finding | Why this matters | Tier |
| ------- | -------- | --------- | ------- | ---------------- | ---- |

No unresolved problem-framing item needs a new question in iteration 2. The plan keeps the local developer and agent as callers. It names the recovery need and tests observable results. It does not claim production recovery or automatic interception. The approved scope and delivery decisions answer the earlier framing concerns.

### Technology Critique Items

| Item ID | Severity | Decision made | Source artifact | Alternatives | Why this matters |
| ------- | -------- | ------------- | --------------- | ------------ | ---------------- |

No unresolved technology item needs a new question in iteration 2. I found no new HIGH-or-higher risk from how the re-plan applies the approved decisions. This result does not approve a snapshot method or a deferred implementation choice.

### Items Not Raised

- TC1 answers the earlier delivery-boundary concern. The execution summary, branch table, Task 8 gate, and Task 9 prerequisite use one PR per task on stacked branches. They allow the next task before a merge to `main`. They require ordered merges and keep publication subject to separate permission. I did not repeat the earlier request for one combined git PR.
- CQ1 defines tracked, non-ignored untracked, and selected ignored capture. Tasks 1 through 3 preserve excluded ignored paths. Tasks 7 and 8 require the full-filesystem-backup limit and the warning about captured secrets in local private git objects. I did not ask again whether ignored paths or secrets belong in snapshots.
- CQ1a defines YAML defaults, a replacing repeatable CLI list, and the no-source behavior. Task 1 defines the contract. Task 2 accepts and saves the effective path set. Task 5 parses and validates the config and flags. Tasks 3 and 6 require rollback to use the saved scope. This order avoids a dependency from capture back to the command parser. The config file is an approved exception to the policy-file exclusion.
- CQ2 defines the supported repository and filesystem boundary. The re-plan repeats the pre-change rejection rules, mode and symlink preservation, unrelated-ref protection, and omitted metadata guarantees. Tests use generated ordinary repositories, not this linked worktree. The requested support issues remain pending Phase 4 permission. I did not reopen broader repository support.
- CQ3 defines failed-attempt logging, append-failure errors after a state change, retained snapshots, overlap rejection, and results for agents. Task 1 includes the result contract. Task 4 implements the log and lock integration before Task 5 exposes commands. Task 6 checks the combined behavior. Tasks 10 and 11 apply the same rules to Postgres. The plan also represents an unavailable snapshot ID without inventing one. It makes no crash-atomic or tamper-evidence claim.
- TQ-1-1 remains an evaluation order, not a selected method. Task 1 evaluates private git objects retained by hidden refs, then compares a private-copy method. It must stop if neither meets the approved contract. It does not permit changes to the shared stash stack.
- DQ-1-a, DQ-2-1, DQ-3-1, DQ-5-a, and DQ-9-1 remain explicit prerequisites for their assigned tasks. The re-plan leaves the config location, capture publication order, partial-restore detail, output schema, and database method unresolved. I did not treat proposed answers as decisions or repeat those questions upfront.
- The earlier TC2 test-ownership concern does not identify a new HIGH risk. Code tasks already require their own tests. Tasks 6 and 11 now state that they prove integration rather than replace those tests. No deferred question requires moving all tests to a later branch.
- The earlier TC3 parallel-work suggestion conflicts with the chosen stacked task sequence. TC1 requires each later task to start from the previous completed task branch. I did not reopen parallel delivery preparation as a new concern.
- Git first, then local Postgres remains approved. The code, tests, architecture references, README steps, scripted demo, user-owned video, and listed exclusions remain unchanged. The plan does not silently drop Postgres or add hosted recovery, identity, policy, encryption, or retention work.
- The current Go and frontend stacks constrain framework choices. The plan keeps explicit use cases and rejects an unnecessary command framework or general target engine. No new material library choice is fixed in this re-plan.

Current evidence checked for this review:

- [Official Git stash documentation](https://git-scm.com/docs/git-stash) distinguishes saved HEAD, index, and work-tree state. It documents `stash create` without a ref, while `stash store` updates the stash ref and reflog. Its untracked and ignored push options also clean those files. These facts support Task 1's explicit capture contract and its ban on changing the shared stash stack. They do not establish that a candidate method already meets the contract.
- The same Git documentation says `apply --index` can fail with conflicts. The re-plan does not treat that command as a guaranteed restore. Tasks 1 and 3 retain separate index recovery, pre-change validation, and the deferred partial-restore decision.
- [Official PostgreSQL pg_dump documentation](https://www.postgresql.org/docs/current/app-pgdump.html) describes consistent exports of one database. It excludes cluster-wide roles and tablespaces, distinguishes plain SQL from archive formats, and documents client/server compatibility limits. Tasks 9 through 11 keep the claim local, require a real fixture, and defer method and restore-boundary selection to DQ-9-1. No current evidence requires reopening that question before its assigned task.
- I found no unresolved conflict in the evidence used for this review. These sources support the existing gates. They are not proof that the future implementation passes them.

### Summary

- Problem-framing items: 0
- Technology critique items: 0
- User-impact items: 0
- New HIGH-or-higher items: 0
- The re-plan applies the approved decisions and preserves all five task deferrals.
- No new upfront decision is required by this review. The deferred answers, implementation tests, CI results, and separate publication permissions still remain necessary.
