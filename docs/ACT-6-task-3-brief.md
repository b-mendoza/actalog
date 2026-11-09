# Execution Brief - ACT-6 Task 3: Separate local startup from telemetry

## Objective

Let local commands run without telemetry credentials or exporter construction. Separate local configuration and dispatch from the deployed health service before later tasks build the local relay and its clients.

## Relevant Requirements and Context

- This is Task 3 of ACT-6, linked to ACT-64. In this workflow, `Jira Subtask` means a Linear sub-issue. Phase 4 is complete. The task table and inline field both identify ACT-64.
- Priority is Risk=5, Complexity=4, Value-unlock=5, Dependency=5, Total=19/20.
- The hard dependency is Task 2, ACT-63, which is Done. Task 1, ACT-62, is the transitive prerequisite and is also Done. Both completion states appear in `docs/ACT-6-tasks.md` and `docs/ACT-6-progress.md`. There is no soft dependency. Task 5 may run in parallel, with shared CLI edits coordinated separately.
- This task traces to SEC-1, CQ1, TC10, TC11, the baseline configuration findings, and Comment 5 data minimization.
- SEC-1 permits no Actalog off-machine runtime traffic from the first-release local integration. Local startup, error handling, and shutdown must not construct or invoke PostHog or OTLP exporters, even when a PostHog token is present.
- CQ1 cancels the proposed local HTTP host based on `newServer`. It does not authorize removal of the separately deployed health service. Keep that service separate from the local path and preserve its scoped regressions.
- Tasks 4, 7, 8, 9, and 10 must use the local startup path. Task 11 owns the complete shipped-entry-point audit. This task proves only the paths it changes, without a real harness or adapter.
- ACT-6 supplies capture, correlation, and a feedback channel. ACT-8 owns judging and evaluation. This task does not add any of those later runtime features.

## Implementation Notes

The source confirms the carried-forward baseline:

- `cli/main.go` routes no-argument dispatch to `run()`. That function calls `config.Load()`, then `telemetry.New()`, then `newServer()` and the HTTP server lifecycle.
- `runLocal()` also calls `config.Load()` before recovery-command dispatch.
- `cli/internal/config/config.go` validates `PostHogProjectToken` with `notblank,startswith=phc_` for every successful load. Thus local recovery currently requires a PostHog token, although its dispatch path does not call `telemetry.New()`.
- `cli/internal/telemetry/telemetry.go` constructs an OTLP HTTP log exporter and a PostHog client in `New()`. Both target `https://us.i.posthog.com`. This is source evidence, not a runtime network test.

Keep environment parsing and mode-specific validation at `config.Load()`. Separate validated local inputs from the credentials and configuration needed by deployed health mode. Do not add raw environment reads, downstream defaults, or fallback validation in callers.

Make the no-argument and legacy dispatch boundaries explicit. A local caller must not enter health mode by accident. Preserve existing command results and the separately selected health behavior. Choose the smallest dispatch/configuration change that satisfies these requirements; do not create a relay, hook command, or MCP implementation to test startup.

Exercise real CLI dispatch with fake hook/MCP clients and an exporter/network sentinel. Check startup, normal completion, errors, and shutdown. A test that observes no explicit event send is insufficient if an exporter or telemetry logger was still constructed.

Before service edits, read `cli/AGENTS.md`, `cli/docs/conventions.md`, and the relevant shared code-design, testing, and verification guides. Check installed dependencies before adding one. Use the service lint configuration and command manifest.

## Definition of Done

- Local-mode dispatch works with `POSTHOG_PROJECT_TOKEN` absent and when set. Neither case constructs or invokes an outbound exporter.
- No-argument and legacy dispatch paths have an explicit mode boundary. Local callers cannot accidentally enter network health mode.
- Configuration tests cover missing and invalid mode-specific values at `config.Load()`. Callers use validated values rather than raw environment reads or later defaults.
- Fake hook/MCP client tests and startup, error, and shutdown tests prove no off-machine call in this task's local startup paths. No real harness is required to finish this task.
- Backend lint and tests pass. Existing command results and scoped deployed-health regressions remain covered. Task 11 retains the full first-release runtime audit.

## Likely Files / Artifacts Affected

- `cli/main.go` and `cli/main_test.go` for dispatch, local startup, and deployed-health regression checks.
- `cli/internal/config/config.go` and its existing tests for mode-specific parsing and validation.
- `cli/internal/telemetry/telemetry.go` and its existing tests only where the separation requires wiring or sentinel coverage.
- Extend existing backend test files when they can hold the required checks. No frontend or deployed infrastructure rewrite is in scope.

## Resolved Questions and Decisions

- Task 3 has no unresolved product question. Its requested baseline confirmation is complete through the source reads above. Runtime proof remains implementation work.
- The Decisions Log takes precedence over earlier task wording. SEC-1 requires local runtime isolation even when telemetry credentials exist. Preserving deployed health does not permit implicit health startup from local dispatch.
- CQ1 and TC9 require a private Unix-socket relay with lazy startup, a lock, a short private spool, idle shutdown, and no OS service files or linger. These decisions constrain future consumers; Task 3 does not implement that lifecycle.
- TC11 keeps this task independently testable with fake clients. Real integration checks belong to their adapter tasks and the Task 11 release gate.
- TC1 leaves the shared contract provisional until release. If this task changes an existing shared contract, update its version field and conformance checks together. Do not invent a new shared contract merely for startup separation.
- BLOCK-1 requires Actalog failures to fail open and report gaps. Do not add native failure blocking, human approval, or a judge to solve startup errors.
- CQ6 requires metadata-only defaults and redaction before queues, logs, or sends. Do not log credentials or add payload capture to the startup checks.
- No external methodology fetch was needed. This brief applies the approved task and its recorded decisions.

## Constraints

- Implement only Task 3's agreed configuration, dispatch, and telemetry separation. Never advance to another task.
- Avoid unrelated files and refactoring unless required for this task. Do not build relay, installation, signing, audit, feedback, adapter, or evaluation features.
- Keep the local integration off the network. Preserve the explicitly separate deployed-health service without reusing it as a local relay. Preserve user-requested recovery-command behavior rather than redefining it as integration telemetry.
- Surface unresolved command-selection or validation ambiguity instead of guessing. Do not silently expand completion checks to real harnesses or the full release audit.
- Treat the selected task's downstream test specification and refactoring recommendation as authorities once produced. Reconcile conflicts before implementation.
- During this preparation stage, write only this brief. Do not change code, tests, other task artifacts, tracker state, or git state. Keep the brief unstaged and uncommitted. The implementation plan must not include staging, commits, pushes, or history rewrites.
