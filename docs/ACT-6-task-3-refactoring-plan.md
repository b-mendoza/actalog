# Refactoring Recommendation - ACT-6 Task 3: Separate local startup from telemetry

## Verdict

Refactor during.

Limit refactoring to the startup changes already required by the execution plan. No separate cleanup pass is needed. The mode-specific parsing and explicit health command change behavior; they are task implementation, not optional refactoring.

References fetched: none. The source and repository conventions settle this recommendation. No external definition or methodology decision changes the verdict.

## Before Implementation

None. The current functions provide sufficient boundaries for the first regression tests. Do not restructure packages before those tests exist.

## During Implementation

1. Rename the health startup function when adding explicit health dispatch.
   - Evidence: `cli/main.go:80-109` names the function `run`, but its work is limited to health configuration, telemetry construction, HTTP startup, and cleanup.
   - Use the plan's proposed `runHealth` name in the same file. Keep `runLocal` separate. This makes the selected startup path clear without moving handlers or recovery commands.
   - Preserve health behavior through the rename. Add the new command selection and configuration behavior in the same bounded implementation sequence.

2. Pass the two health startup dependencies through the existing composition boundary.
   - Evidence: `cli/main.go:92-98` directly calls `telemetry.New` and `runHTTPServer`. The current tests cannot reject attempted telemetry construction through real dispatch without a dependency parameter.
   - Follow `docs/ACT-6-task-3-execution-plan.md:46-60`. Pass a small private dependency value containing the telemetry factory and HTTP runner. Keep construction lazy. The production adapter needs only the existing runtime logger and shutdown operation.
   - Keep this adapter in `cli/main.go`. `cli/internal/telemetry/telemetry.go:31-40` and `:116-124` already supply those operations. Do not change exporter internals or add an event-send method for test counters.
   - This follows the parameter-based dependency rule in `docs/conventions.md:228-265`. Its benefit is direct observation of attempted construction and controlled cleanup, not general reuse.

3. Remove the default logger mutation from the changed dispatch path.
   - Evidence: `cli/main.go:54-56` installs a global logger, then passes that same logger to startup. Startup and the real handler already accept explicit loggers at `cli/main.go:81` and `:136`.
   - Keep the local logger explicit. Let only health startup use the telemetry logger. Do not introduce another logger registry or replace the global logger in tests.
   - Retain the existing body-then-cleanup structure and `errors.Join` at `cli/main.go:97-109`. This matches `cli/docs/conventions.md:11-13`. A factory failure must return before HTTP startup or cleanup of a missing runtime.

Keep environment parsing, defaults, and validation in `config.Load`. Select the concrete local or health schema before parsing, as the plan requires. Do not duplicate mode checks in downstream functions. This follows `docs/agent/code-design.md:10-13` and `docs/conventions.md:191-225`.

## Out of Scope

- Moving the health service or recovery commands into new packages. The selected task needs distinct startup paths, not a package redesign.
- Splitting the returned `config.Config` into a new public type hierarchy. Mode-specific input schemas can establish the required parsing boundary while preserving the current return type.
- A generic configuration loader, service container, telemetry interface hierarchy, or command registry. None is needed to test the two concrete startup dependencies.
- Changes to telemetry exporters, the event adapter, HTTP middleware, or recovery implementation. Preserve the existing implementations and their tests.
- A shared test fixture package or production hook/MCP clients. Keep the temporary repository fixture and caller stand-ins in the existing test file. Each test must call `dispatch` explicitly.
- Relay lifecycle, capture, feedback, and the full shipped-entrypoint audit. Those remain later tasks.

## Impact on Existing Tests

- Adapt `TestRunReturnsInvalidConfiguration` at `cli/main_test.go:24-33` to the renamed startup function and explicit dependencies. Keep its invalid-port check before construction.
- Replace `TestDispatchLocalCommandRequiresPostHogToken` at `cli/main_test.go:246-271`. Its expected credential failure is the behavior this task removes. Preserve recovery results, output-write behavior, and local storage validation in the replacement coverage.
- Extend existing dispatch and usage tests with per-invocation fail-on-use dependencies. Add the explicit health command and no-argument cases from test groups G3-G5. Zero constructor calls are the primary local-isolation check. Do not add a production send operation merely to count zero sends.
- Update configuration tests to choose the mode. Replace the combined field expectation at `cli/internal/config/config_test.go:101-115` with selected-mode expectations. Keep token trimming, redaction, port bounds, and data-directory checks under the mode that owns them.
- Keep the real-handler tests at `cli/main_test.go:35-159` and the existing telemetry tests unchanged unless a required signature change reaches them. Compare complete ordered log records, as required by `cli/docs/conventions.md:15-21`.
- Use the planned health lifecycle tests to verify one cleanup call and preservation of both HTTP and cleanup errors. Use channels for active cancellation. Keep environment-setting tests non-parallel.
- Run the focused configuration, main-package, and telemetry tests, then the configured lint and full test tasks from the CLI manifest. This recommendation does not claim those checks have run.

## Blockers / Ambiguities

None. The execution plan and test specification already bound the refactoring to this task. The proposed `serve` command still needs the planned task critique; this recommendation does not approve that product-facing choice on the user's behalf.
