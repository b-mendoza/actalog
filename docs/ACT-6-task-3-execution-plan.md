# Execution Plan - ACT-6 Task 3: Separate local startup from telemetry

## Codebase Summary

- `cli/main.go:45-78` owns process dispatch, output, and exit status. No arguments enter `run()`, which creates telemetry and starts HTTP. Only `snapshot`, `rollback`, and `pg` enter `runLocal()`.
- `cli/main.go:81-109` owns health startup and telemetry cleanup. `newServer()` owns the health route. `runHTTPServer()` owns signal-driven HTTP shutdown. The existing cleanup keeps both server and telemetry errors with `errors.Join`.
- `cli/main.go:180-202` loads configuration before recovery dispatch. Its callers currently require health credentials even though this path does not construct telemetry.
- `cli/internal/config/config.go:16-43` parses one schema for all callers. It validates `Port`, `PostHogProjectToken`, and `DataDir`. Token trimming, environment defaults, and validation already belong to `config.Load()`.
- `cli/internal/telemetry/telemetry.go:40-66` constructs an OTLP HTTP exporter and a PostHog client. The same runtime supplies an exporting logger. Avoiding event enqueue alone does not prevent export construction or shutdown traffic.
- `cli/main_test.go:171-271` covers recovery dispatch and configuration failures. `TestDispatchLocalCommandRequiresPostHogToken` records behavior that this task must replace. Earlier tests cover the real health handler, CORS, exact response bytes, and ordered log records.
- `cli/internal/config/config_test.go` tests schema behavior through `config.Load()`. `cli/internal/telemetry/telemetry_test.go:106-174` covers log fanout and real client construction. Neither is proof that local dispatch avoids constructing a client.
- `cli/Dockerfile:24` launches the binary without arguments. `cli/Taskfile.yml:21-24` also starts it without arguments. `vercel.json:16-20` and `docker-compose.yml:19-24` use that Dockerfile. An explicit health command therefore needs a small launcher update to preserve the deployed service.
- The module already has environment parsing, validation, and `testify`. Use those dependencies and the standard library. No new package is needed.
- Follow `docs/conventions.md:191-230`, `cli/docs/conventions.md:11-21`, and the shared design and testing guides. Pass dependencies as parameters, validate at the configuration boundary, preserve cleanup errors, and assert public effects. The custom analyzers reject test mutation of package variables and function literals assigned to plain variables.

References fetched: none. Local contracts and source are sufficient for this change.

## Recommended Skills

- `test-driven-development` for the configuration and dispatch regressions. Confirm that each new regression test detects the old behavior before implementing its fix.

## Implementation Approach

1. Fix the command contract before changing startup.
   - Add an explicit `serve` command for the existing deployed health service. This name is a proposed implementation choice, not a current command.
   - No arguments return the existing local usage-result shape with `INVALID_INPUT` and exit status 1. They must not load health configuration, start a listener, or construct telemetry.
   - Keep `snapshot`, `rollback`, and `pg` as local recovery commands. Keep unknown commands on the local usage path. Reject extra arguments to `serve` before starting the service.
   - Include `serve` in the relevant top-level usage text. Do not change the recovery result schema or the results of valid recovery operations.
   - Do not use the presence of a token, a valid port, or a previous invocation to select health mode. Do not add a mode environment variable or an implicit fallback.

2. Add failing tests for the new boundary in the existing test files.
   - Replace the test that requires a PostHog token for local commands. Test absent, valid, and malformed health credentials against local dispatch. Test malformed health `PORT` separately. None may block a local operation through health validation.
   - Preserve the local invalid-data-directory test and the existing usage wire-contract tests. Add no-argument and invalid-`serve` cases.
   - Add health-mode configuration tests for missing or invalid credentials, malformed or out-of-range ports, and valid settings. Change one invalid input at a time.
   - Add a constructor sentinel at the actual health telemetry boundary described in step 4. It must fail a test if local dispatch reaches it, even if no event is sent.
   - Run focused tests and record the expected failures. Do not depend on a real PostHog endpoint or a real harness.

3. Separate parsing and validation inside `config.Load()`.
   - Give `Load` an explicit typed local-or-health mode argument. Keep both the mode definition and the environment schemas in `cli/internal/config/config.go`.
   - Parse only the selected mode's schema. Local mode needs the current `DataDir` setting, its existing default, and absolute-path validation. It must not parse or validate `PORT` or `POSTHOG_PROJECT_TOKEN`.
   - Health mode needs the current `Port` and `PostHogProjectToken` settings. Keep the existing port default and bounds, token trimming, and token validation. The service does not use `DataDir`, so local storage settings must not block health startup.
   - Use the existing `env.ParseAs` and validator approach with mode-specific concrete input structs. Return the existing `Config` value if that avoids unnecessary caller changes. Leave fields that do not belong to the selected mode unset. Do not first parse all fields and then skip some validators; an invalid unused port would still fail parsing.
   - Reject an unsupported mode rather than treating it as health. Keep error categories and credential redaction. Update the configuration comment so it promises validation of the selected mode's fields, not every field.
   - Pass the mode explicitly from each use case. Keep all environment reads and defaults inside `Load`; add no caller-side token checks or fallback values.

4. Make health construction explicit and testable at the composition boundary.
   - Rename the health-specific `run` function to make its purpose clear, such as `runHealth`. Call it only from the validated `serve` branch. Keep local recovery dispatch separate.
   - Add only the dependency parameters needed to observe telemetry construction and control HTTP lifetime. A small private dependency value can hold a telemetry factory and the HTTP runner. Pass it from `main()` through `dispatch()` to health startup. Use named production functions or function literals directly in struct fields. Do not use package-level replaceable functions.
   - The production telemetry factory must call the existing `telemetry.New()` exactly where health startup needs it. Expose only the returned logger and shutdown operation to the startup code. Do not build a generic service container, plugin registry, telemetry interface hierarchy, or alternate client implementation.
   - Construct no telemetry runtime while assembling those dependencies. A function value must remain lazy until health mode invokes it.
   - Keep configuration validation before telemetry construction. Keep the OTEL error handler inside health startup. Local paths must not change the global OTEL handler or install a telemetry logger.
   - Remove the changed dispatch path's use of `slog.SetDefault`; pass the selected local logger explicitly. Do not route local output or errors through a logger returned by telemetry.
   - Keep HTTP settings, handler wiring, and the existing server/shutdown error join. A constructed health runtime must close once after HTTP completion or failure. A constructor failure must not start HTTP or call a missing cleanup operation.

5. Prove local isolation through real dispatch and bounded lifecycle tests.
   - Exercise `dispatch()` itself. Supply a fail-on-use telemetry constructor and a fail-on-use HTTP runner. Assert zero constructor, HTTP-start, export, and telemetry-shutdown calls for every local case. Keep the sentinels installed until the invocation and its cleanup finish.
   - Use test-only hook and MCP caller stand-ins to supply arguments, output writers, and cancellation to this dispatcher. They represent callers of the local startup boundary, not implementations of a hook protocol or an MCP server. Give each case a distinct behavior to test; do not duplicate a test only to change its caller label.
   - Cover a successful local recovery invocation using an isolated temporary repository, a recovery error, a configuration error, usage rejection, output-write failure, and a canceled invocation. Preserve existing result and exit semantics. For cancellation, test telemetry isolation without inventing a new recovery cancellation contract.
   - Use the repository setup pattern in `cli/internal/snapshot/snapshot_test.go:17-39` only in temporary test storage. Its helper is private to another package; do not export it or create a shared fixture framework for this task.
   - Keep all startup paths that could construct network clients behind the observed factory. The sentinel must detect attempted construction, not merely successful sends. Review the local call paths for direct `telemetry.New()` calls or use of an exporting logger that would bypass the sentinel. Do not install real clients and infer safety from an empty queue.
   - Test explicit health startup with a fake factory and a controlled HTTP runner. Cover normal return, cancellation, constructor failure, HTTP failure, cleanup failure, and joined HTTP/cleanup failures. Assert the constructor count, cleanup count, returned errors, and ordered logs where relevant.
   - Coordinate active cancellation with channels. Use a short deadline only to detect a stuck test. Do not use sleeps as proof that no background export occurred. Do not replace default HTTP transports or other process-wide dependencies.

6. Preserve the health launchers and update the factual reference.
   - Add `serve` to `cli/Dockerfile`'s executable arguments. Retain the current image, user, port, and runtime settings. This is an entrypoint correction, not a deployment redesign.
   - Change the existing `run` task in `cli/Taskfile.yml` to invoke the explicit health command. Do not add a second service runner.
   - Update the affected runtime and configuration statements in `cli/docs/architecture.md`. State that no arguments produce local usage, recovery commands use local configuration, and `serve` alone creates health telemetry.
   - Leave `vercel.json` and `docker-compose.yml` unchanged unless execution discovers an actual command override. The inspected versions already use the Dockerfile without overriding its command.

7. Run the task-scoped checks and review the remaining limits.
   - From the CLI module, run focused checks after each change: `go test ./internal/config`, then `go test . ./internal/telemetry`.
   - Run the configured lint and full test tasks after substantive changes. Use the current service manifest, not a replacement command guessed from another project.
   - Review both launcher changes against the tested `serve` argument contract. Keep the existing real-handler health regressions and telemetry package tests.
   - Confirm that the local call paths have no exporter constructor, exporting logger, event queue, or telemetry shutdown call. Confirm that no raw environment read escaped `config.Load()`.
   - Reconcile this plan with the selected task's test specification and refactoring recommendation before execution. Report a conflict rather than expanding scope.

The configured final checks can run from the current worktree with explicit module selection:

```sh
go -C /Users/b-mendoza/.t3/worktrees/bedrock/t3-e9809c11-d017fe654de69c28/cli tool task lint
go -C /Users/b-mendoza/.t3/worktrees/bedrock/t3-e9809c11-d017fe654de69c28/cli tool task test
```

The test task includes the race detector and coverage. Report failures, warnings, and unavailable checks. Do not report this plan as a completed implementation.

## File-Level Strategy

| File                                                                                 | Planned change and scope                                                                                                                                                                              |
| ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cli/main.go`                                                                        | Add explicit health dispatch, local no-argument usage, mode-specific configuration calls, and narrow startup dependency parameters. Preserve recovery execution and the health handler.               |
| `cli/main_test.go`                                                                   | Replace the obsolete local-token requirement. Add constructor-sentinel dispatch coverage and controlled health lifecycle cases. Preserve exact recovery output and health-handler checks.             |
| `cli/internal/config/config.go`                                                      | Add the typed mode and separate parsing schemas inside `Load`. Keep defaults, normalization, validation, and safe error reporting at that boundary.                                                   |
| `cli/internal/config/config_test.go`                                                 | Separate local and health expectations. Test unused health inputs in local mode, required health inputs in health mode, storage validation, and redacted failures.                                    |
| `cli/Dockerfile`                                                                     | Select `serve` explicitly so the deployed service does not fall into the new local usage path.                                                                                                        |
| `cli/Taskfile.yml`                                                                   | Keep the existing health development task working with the explicit command.                                                                                                                          |
| `cli/docs/architecture.md`                                                           | Correct the current-runtime description after implementation. Do not add general conventions or a new command inventory.                                                                              |
| `cli/internal/telemetry/telemetry.go` and `cli/internal/telemetry/telemetry_test.go` | Prefer no changes. The startup factory can wrap the existing runtime without changing the exporter implementation. Change these files only if a concrete wiring need remains after the startup tests. |

Keep all planned tests in existing test files. No frontend, shared wire contract, dependency manifest, relay, adapter, or additional planning artifact needs a change.

## Risks and Considerations

- Changing no-argument behavior without the Dockerfile correction would stop the health service. Land the dispatch and launcher changes as one implementation change. Test the explicit command and review its argument spelling in both launchers.
- A token-present local test can pass while telemetry still starts in an error or cleanup branch. Observe construction and cleanup throughout each dispatch lifecycle. An event-send assertion alone is insufficient.
- Parsing a universal schema before choosing a mode would retain the unused-port failure. Separate parsing as well as validation.
- A global factory override or default transport replacement would make tests depend on execution order. Pass per-invocation dependencies and keep environment-setting tests non-parallel.
- The existing Postgres recovery command deliberately connects to a user-selected database. Preserve that requested behavior. This task proves no Actalog telemetry or implicit health startup; it does not redefine database recovery as an offline operation. Do not contact an external database for these tests.
- The hook and MCP entrypoints do not yet exist in this dispatcher. Implementing them to satisfy a test label would advance later tasks and add untested protocol behavior. Use caller stand-ins only for this task's startup contract.
- Keep credentials, payloads, and environment values out of new diagnostic records. Preserve existing configuration redaction. Use synthetic tokens and temporary paths in tests.
- The recovery result contract remains unchanged, so no schema-version change is needed. If execution finds a required shared contract change, stop and reconcile its version and conformance requirements first.
- No process supervisor, Unix-socket relay, idle timeout, capture path, or feedback pipeline belongs in this task. Task 11 still owns the full shipped-entrypoint audit. Passing these tests does not prove future adapters or the whole release are offline.
- These planning checks do not run the deployed image or confirm a remote deployment. Execution must state that gap if it cannot exercise the changed launcher in a container. Do not contact a live telemetry service to validate local isolation.

## User Impact Assessment

| Implementation choice                                   | Concrete effect                                                                                                                                             |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Parse only local settings for recovery commands         | Users can run local recovery without a PostHog token. A broken health port or token no longer prevents recovery.                                            |
| Return local usage for no arguments                     | An accidental empty invocation does not open an HTTP listener or start background exports. It returns a structured error instead.                           |
| Require `serve` for health startup                      | Operators retain the health service through an explicit command. Direct callers that previously ran the bare binary for health must use `serve`.            |
| Update the Dockerfile and existing run task             | Current container and development launchers continue to start the health service. The frontend health request keeps its existing response contract.         |
| Keep telemetry lazy and health-only                     | Local success, failure, and cleanup do not construct exporters, transmit startup diagnostics, or wait for telemetry flushes, even when credentials exist.   |
| Keep mode validation in `config.Load()`                 | Invalid relevant settings still fail at startup with consistent errors. Irrelevant settings do not affect the selected command.                             |
| Preserve recovery results and requested database access | Existing scripts keep their result schema and exit rules. Explicit Postgres recovery still reaches its selected database.                                   |
| Use bounded fake startup dependencies                   | Tests detect an accidental telemetry startup without sending user data or relying on a remote service. This does not claim coverage of future integrations. |

## Blockers / Ambiguities

None for this bounded plan. The brief authorizes the smallest explicit command boundary and leaves its implementation to this task. `serve` is the selected command proposal for downstream critique, not a claim about the existing CLI.

The brief's fake hook/MCP requirement means caller stand-ins at the current dispatch boundary. It does not authorize production hook or MCP commands. Evidence is `cli/main.go:61-66`, where only the three recovery commands exist. The launcher correction is required by `cli/Dockerfile:24` and `cli/Taskfile.yml:21-24`; preserving those no-argument launchers unchanged would conflict with the local isolation requirement.
