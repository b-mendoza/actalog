# Test Specification - ACT-6 Task 3: Separate local startup from telemetry

## Test Framework and Conventions

Use Go's `testing` package and the installed `testify/require` assertions. Put dispatch and startup tests in `cli/main_test.go`. Put configuration tests in `cli/internal/config/config_test.go`, through the exported `config.Load` boundary. Keep the existing telemetry and real-handler tests. Do not add a test file or dependency.

The proposed mode argument and `serve` command come from the execution plan. They do not exist in the current code. Test their agreed behavior after the task critique approves that command contract.

Follow these existing patterns and limits:

- Decode command output into `recovery.Result`. Check stable result fields and exit status. Use raw JSON only in the dedicated usage wire-contract test at `cli/main_test.go:195-223`.
- Exercise `dispatch` directly in each dispatch test. Assert command results, filesystem effects, dependency calls, and logs. Do not replace command execution with a test helper that reproduces its decisions.
- Extend `TestDispatchUsageWireContract`, `TestDispatchReportsLocalConfigurationFailure`, and the other existing tests where their behavior matches a case below. Replace `TestDispatchLocalCommandRequiresPostHogToken`; do not keep its obsolete expectation.
- Compare the full ordered list of relevant log records with `require.Equal`. Omit timestamps and other fields that the case does not check. Use `require.ErrorIs` for supplied error sentinels. Use stable categories for configuration errors instead of validator wording or validation order.
- Use `t.TempDir` for every repository, home, and data directory. Follow the isolated repository setup in `cli/internal/snapshot/snapshot_test.go:17-39`. Keep any necessary fixture helper in the existing test file. Do not export another package's private fixture or add a shared fixture framework.
- Use `t.Setenv` for environment cases. Keep them non-parallel. For a genuinely absent value, register restoration with `t.Setenv` before calling and checking `os.Unsetenv`.
- Pass dependencies per invocation. Use named functions, receiver methods, or function literals directly in dependency struct fields. Do not assign a function literal to a plain variable. Do not mutate package variables or replace process-wide HTTP transports, loggers, or OTEL handlers. The relevant analyzers are `nolocalfunclit` and `notestpackagevar`.
- Coordinate active cancellation with channels. Use a short deadline only to detect a stuck test. Join test goroutines before reading their results. Do not use sleeps or an elapsed-time threshold as evidence of isolation.
- Each case must catch a distinct regression. Do not repeat the same invocation only to change a hook/MCP label. Share a table only when its rows have the same assertion structure.

References fetched: none. Repository contracts and existing tests settle the test method for this task.

## Test Groups

### G1. Local configuration does not require health settings

Priority: P0. Location: `cli/internal/config/config_test.go`.

Call `config.Load` with the proposed local mode. Keep the selected local input valid except in the explicit local-validation cases.

| Case | Given / When                                                                                 | Then                                                                                  | Regression caught                                                                                                  |
| ---- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| G1.1 | An absolute data directory and an absent PostHog token; load local mode.                     | Load succeeds and returns the selected data directory.                                | Local mode still requires telemetry credentials.                                                                   |
| G1.2 | An absolute data directory and a malformed PostHog token; load local mode.                   | Load succeeds.                                                                        | Local mode still validates an unused token.                                                                        |
| G1.3 | An absolute data directory, a valid synthetic token, and nonnumeric `PORT`; load local mode. | Load succeeds.                                                                        | Shared parsing rejects an unused health port before mode selection.                                                |
| G1.4 | A temporary `HOME` and absent `ACTALOG_DATA_DIR`; load local mode.                           | The data directory is `<HOME>/.local/share/actalog`.                                  | Moving the schema loses the existing local default.                                                                |
| G1.5 | An explicit absolute data directory; load local mode.                                        | The returned data directory matches the input.                                        | The mode split loses explicit local configuration. Fold this assertion into G1.1 rather than add a duplicate test. |
| G1.6 | `ACTALOG_DATA_DIR` is `relative`, then `~/data`, in separate rows.                           | Load returns a zero configuration and an `invalid configuration` error for `DataDir`. | Local validation disappears or starts accepting literal tilde paths. Preserve the existing table.                  |

Do not assert configuration field counts, tags, schema struct names, or the values of fields outside the selected mode.

### G2. Health configuration retains its own validation

Priority: P0. Location: `cli/internal/config/config_test.go`.

Call `config.Load` with the proposed health mode. Change one selected input at a time. Keep all other health inputs valid.

| Case | Given / When                                                                                                     | Then                                                                                                   |
| ---- | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| G2.1 | Valid synthetic credentials and explicit port `3000`. Surround the token with whitespace.                        | Load succeeds, returns port `3000`, and returns the trimmed token.                                     |
| G2.2 | Valid credentials and absent `PORT`.                                                                             | Load succeeds with port `8080`.                                                                        |
| G2.3 | Port values `1`, `65535`, `0`, and `65536`, in the existing boundary table.                                      | Accept the two endpoints. Reject the values outside the range with `invalid configuration` and `Port`. |
| G2.4 | Nonnumeric `PORT`.                                                                                               | Reject it with `reading environment`. Do not accept a later default.                                   |
| G2.5 | An absent token, an explicitly empty token, a whitespace-only token, and a wrong-prefix token, in distinct rows. | Reject each with `invalid configuration` and `PostHogProjectToken`.                                    |
| G2.6 | Valid health settings and a relative data directory.                                                             | Load succeeds. Health startup does not use local storage validation.                                   |
| G2.7 | An unsupported mode value.                                                                                       | Return an error and no usable configuration. Do not fall back to health mode or local mode.            |

Preserve the redaction checks in `TestLoadDoesNotDiscloseConfigurationValuesInErrors`. Apply them to the health parse-failure and token-validation rows. Use a distinct synthetic credential marker and assert that the error does not contain it. Do not create separate tests that repeat those rows only for redaction.

### G3. Empty, unknown, and invalid commands remain local

Priority: P0. Location: `cli/main_test.go`.

Install the per-invocation fail-on-use dependencies described below. Exercise the real dispatcher.

| Case | Given / When                                                                                     | Then                                                                                                                                                        |
| ---- | ------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| G3.1 | No arguments, absent credentials, and invalid health port.                                       | Return exit status `1` and one usage result with `INVALID_INPUT`. Do not start health mode.                                                                 |
| G3.2 | No arguments and valid health settings.                                                          | Return the same local usage result. Credentials must not select health mode.                                                                                |
| G3.3 | An unknown command and invalid environment values.                                               | Preserve the existing usage result. Do not validate configuration or start health mode. Extend `TestDispatchRejectsUnknownCommandWithoutHTTPConfiguration`. |
| G3.4 | `serve` with an extra argument and missing health credentials.                                   | Return usage, not a configuration error. Reject the arguments before constructing telemetry or starting HTTP.                                               |
| G3.5 | Existing invalid `snapshot`, `rollback`, and `pg` argument rows, with valid local configuration. | Preserve the dedicated usage wire contract. Add no-argument and invalid-`serve` rows to that same wire-contract test.                                       |

For G3.1-G3.4, check `operation=usage`, `ok=false`, `error.code=INVALID_INPUT`, `effect=none`, `log=not_attempted`, no snapshot ID, and the existing next-action behavior. Keep the UUID and schema assertions in the existing usage tests rather than duplicate them in every case. Top-level usage text must identify `serve`; do not require an exact full help string.

Every case must have zero telemetry-constructor, HTTP-runner, exporting-log, event-send, and telemetry-shutdown calls. Output must contain no health startup/stopped record and no synthetic credential marker. Return and cleanup, not a waiting period, end the observation.

### G4. Recovery completes or fails without telemetry

Priority: P0. Location: `cli/main_test.go`.

Use the same dispatcher and dependency sentinels as G3. The two caller stand-ins below supply context, arguments, and output only. They do not implement a hook protocol or an MCP server.

1. A hook-style call performs a real `snapshot` in an isolated repository with no PostHog token. Before dispatch, change the tracked file from its clean baseline to known saved bytes. A clean repository produces no snapshot ID in the current implementation. Assert exit status `0`, `operation=git.snapshot`, `ok=true`, `effect=completed`, `log=written`, and a valid snapshot ID. Check the resulting bundle and local result log in the selected data directory. Check that the tracked working file retains its saved bytes.
2. Repeat the successful snapshot behavior with a valid synthetic token. This row guards the distinct token-present leak, not a different caller label. Keep its assertions in the same table if the setup remains clear.
3. An MCP-style follow-up uses the returned ID for real `rollback`. First write the clean baseline bytes back to the tracked file without changing the index. This avoids an unrelated apply conflict. Assert exit status `0`, `operation=git.rollback`, the existing success fields, and restoration of the saved bytes. Keep valid health credentials present. This also proves that a prior local invocation does not select health mode for the next invocation.
4. Invoke `snapshot` on a temporary directory that is not a repository with a malformed health token. Assert exit status `1`, `operation=git.snapshot`, `UNSUPPORTED_TARGET`, and no completed effect. Do not return a health-configuration failure.
5. Keep the existing invalid-local-data-directory table across recovery entrypoints. Assert `usage`, `INVALID_INPUT`, and a `DataDir` error. Keep health inputs valid so this case reaches the local validation guard.
6. Invoke `pg snapshot` and `pg rollback` without a URL, with an absent token and valid local configuration. Assert the existing operation names and target-input failure rather than a credential failure. These cases must stop before a database connection. They exercise both recovery branches without an external database.
7. Give an otherwise valid local invocation an output writer whose `Write` method returns a sentinel error. Assert exit status `1` and no telemetry activity. Check the selected operation's expected filesystem effect separately. An output failure must not imply that completed recovery work was undone.
8. Invoke `snapshot` on a valid temporary repository with an already-canceled context and valid local configuration. The first repository command cannot run. Assert exit status `1`, `operation=git.snapshot`, `UNSUPPORTED_TARGET`, `effect=none`, and `log=not_attempted`, as the current entry path returns. Assert no telemetry or health startup. Do not add a new cancellation code or require prompt cancellation where the current recovery operation has no such contract.

Across these cases, assert zero calls at every prohibited dependency, including after errors and cleanup. Check decoded errors and local result-log content for the synthetic token marker where the fixture sets one. Do not log or compare captured source payloads.

### G5. Explicit health startup owns telemetry and closes it once

Priority: P0. Location: `cli/main_test.go`.

Use a fake telemetry factory with a local logger and a counted shutdown operation. Use a controlled HTTP runner. Do not call the real `telemetry.New` in these startup tests.

| Case | Given / When                                                                                                                            | Then                                                                                                                                                                     |
| ---- | --------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| G5.1 | Valid health settings; dispatch exactly `serve`; the HTTP runner returns normally.                                                      | Exit status is `0`. Construct once, run HTTP once, and shut down once, in that order. Local storage settings must not block this path.                                   |
| G5.2 | The HTTP runner signals that it started, then waits for context cancellation. Cancel after the start signal and let it return normally. | Dispatch returns `0` and closes telemetry once after the runner finishes. No sleep decides ordering.                                                                     |
| G5.3 | Health configuration is invalid. Use the missing-token case through `serve`; retain the existing invalid-port startup case.             | Return failure before the factory or HTTP runner is called. Do not call shutdown. Report the configuration error through the local logger without the credential marker. |
| G5.4 | The factory returns an error.                                                                                                           | Return failure. Do not start HTTP or call a nonexistent shutdown operation. Record the startup failure through the local logger.                                         |
| G5.5 | HTTP returns an error and shutdown succeeds.                                                                                            | Return failure and close telemetry once. Preserve the HTTP error.                                                                                                        |
| G5.6 | HTTP returns normally and shutdown fails.                                                                                               | Return failure. Preserve the cleanup error and emit the local cleanup-failure record.                                                                                    |
| G5.7 | HTTP and shutdown both fail.                                                                                                            | Preserve both errors through `errors.Is`. Close once. Emit the stopped record before the cleanup-failure record.                                                         |

Use the health startup function directly where the returned joined error is the observable result. Also exercise `dispatch(..., ["serve"], ...)` for command selection and exit-status mapping. Combine those checks without duplicating every lifecycle case at both levels. Do not test only the fake runner and infer that real command dispatch uses it.

Give the canceled case's log observer access to context cancellation state. If a terminal record is emitted, it must retain context values without a canceled context, as the existing health cleanup does. Capture only the fields needed by that case. Assert the complete ordered log-record list in the error cases; do not compare isolated matching messages.

### G6. Existing health behavior and launchers remain valid

Priority: P1. Locations: existing tests in `cli/main_test.go` and `cli/internal/telemetry/telemetry_test.go`.

- Retain the real-handler check for `GET /api/health`, including status, content type, exact response bytes, and ordered request logs.
- Retain CORS preflight, request-bound analytics, response-write failure, and configured HTTP timeout checks. The mode split must not bypass the real handler.
- Retain the existing telemetry tests for event identity, log fanout, and shutdown errors. Those tests cover deployed-health behavior. They are not local-isolation evidence.
- In G5.1, have the controlled runner exercise the server's real health handler. Check its response and the address derived from the configured port. This verifies the startup wiring rather than only `newServer` in isolation.
- Validate the existing Taskfile with its own tool's dry-run facility and check that its `run` task selects the explicit health command. Review the Dockerfile entrypoint against the same tested argument contract. Do not add a Go test that copies either configuration file or searches it for a string.
- If the execution environment supports a container check, build through the existing Dockerfile and run the default entrypoint with health credentials absent and runtime network disabled. Confirm a health-configuration failure, not the local usage result. This checks command selection without constructing clients. Report unavailable container checks as a verification gap; do not claim a successful deployment.

## Definition of Done Coverage

| Brief definition of done                                                                                   | Evidence required                                                                                                                                                                                                                                                                      |
| ---------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Local dispatch works with a token absent and present; neither constructs nor invokes an outbound exporter. | G1.1-G1.3, G3.1-G3.2, and G4.1-G4.3. Per-invocation sentinels observe construction, HTTP entry, exporting-log use, event sends, and shutdown through completed dispatch.                                                                                                               |
| No-argument and legacy dispatch have an explicit mode boundary.                                            | G3 covers no arguments, unknown commands, and rejected arguments. G4 covers all existing recovery command families. G5.1 proves that only explicit `serve` selects health startup. G6 checks launcher selection.                                                                       |
| Missing and invalid mode-specific values are checked at `config.Load`; callers use validated values.       | G1 and G2 cover the exported configuration boundary. G5.1 checks the configured address through startup. Lint and focused source review check that parsing, defaults, and raw environment reads remain in `config.Load`. Behavioral tests alone cannot prove the absence of raw reads. |
| Fake hook/MCP clients and startup, error, and shutdown tests prove isolation in changed local paths.       | G3-G4 exercise real dispatch with two distinct caller workflows and fail-on-use dependencies. G5 tests explicit health ownership and cleanup. No future adapter or real harness is required.                                                                                           |
| Backend lint/tests pass; recovery results and scoped deployed-health regressions remain covered.           | Run the configured lint and full race-enabled test tasks. G3 preserves the recovery wire contract, G4 preserves recovery effects, and G6 retains deployed-health regressions. Record all failures and unavailable checks.                                                              |

## Notes for Task Executor

### Sentinel design and proof limits

The factory is the construction boundary for the existing PostHog and OTLP clients. Pass its function value without calling it when dependencies are assembled. Local tests must fail on an attempted factory call even if no client or network request is produced. Install a fail-on-use HTTP runner as a separate guard against accidental health selection.

Keep observations in per-test objects. A forbidden callback can increment a counter and return a sentinel error. Assert the counters after dispatch returns. If a callback runs on a test goroutine, record there and assert on the owning test goroutine. Do not call `require.FailNow` from a worker goroutine. The fake runtime's logger, send operation if exposed by the chosen dependency, and shutdown operation must also record any use. Do not expand the production dependency contract just to expose a send counter. Zero construction is the primary guard when no runtime exists.

Review `main` and every changed local call path for direct `telemetry.New` calls, exporting loggers, or other client constructors that bypass the injected factory. Review the production factory to confirm that it owns both existing exporters. An injected factory cannot detect a new direct constructor elsewhere. Record this source-review limit rather than claim that a quiet fake proves all network traffic is absent.

Preserve requested Postgres recovery. `cli/internal/pgsnapshot/pgsnapshot.go:37` and `:109` deliberately connect to the selected database. The isolation claim excludes that user-requested operation; it forbids Actalog telemetry and implicit health startup. The cases above use invalid target input so no external database is contacted.

### Execution and checks

Start with the obsolete token requirement and the new mode-selection regressions. Confirm that each fails for the intended reason before its implementation change. An API-signature compile failure is not sufficient evidence of a behavioral regression. Use the existing APIs where possible, then adapt tests and callers to the new mode argument.

Reuse current assertions before adding another case. In particular, do not add separate hook/MCP tables that repeat the G3 or G4 inputs. Keep the existing wire-contract assertions separate from ordinary typed behavior checks.

Run focused checks from the current worktree:

```sh
go -C /Users/b-mendoza/.t3/worktrees/bedrock/t3-e9809c11-d017fe654de69c28/cli test ./internal/config
go -C /Users/b-mendoza/.t3/worktrees/bedrock/t3-e9809c11-d017fe654de69c28/cli test . ./internal/telemetry
```

After substantive changes, run the service's configured checks:

```sh
go -C /Users/b-mendoza/.t3/worktrees/bedrock/t3-e9809c11-d017fe654de69c28/cli tool task lint
go -C /Users/b-mendoza/.t3/worktrees/bedrock/t3-e9809c11-d017fe654de69c28/cli tool task test
```

`cli/Taskfile.yml:26-29` includes the race detector and coverage. The lint task includes the custom analyzers. Run these checks as configured; do not replace them with a weaker command or suppress a failed rule.

Do not run a live PostHog or OTLP endpoint to prove local isolation. Keep the existing real-client construction test separate from the local-isolation claims. Do not add a relay, adapter, OS service, remote deployment, or full-release audit to this task.

## Blockers / Ambiguities

None for this bounded specification. The `serve` spelling and no-argument usage behavior remain the plan's explicit proposal for task critique, not an existing CLI contract.

The hook and MCP stand-ins test the current dispatcher only. The production entrypoints do not yet exist at `cli/main.go:61-66`; later tasks and Task 11 own their integration proof. This specification does not invent those protocols or certify the full first-release runtime.

A source review is still required to rule out constructor calls outside the observed dependency. Runtime sentinels alone cannot prove that absence. Container execution and remote deployment also require separate evidence. Report them as unverified when the execution environment cannot perform the relevant check.
