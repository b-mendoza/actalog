# Review authority

Keep this review advisory. Do not provide the only merge approval. Review only what deterministic checks cannot enforce. Never waive a failing check.

Read [review requirements](../docs/agent/workflow.md#review), [evidence](../docs/agent/verification.md#task-evidence), [shared conventions](../docs/agent/conventions.md) and [testing](../docs/agent/testing.md). For service changes, read the [CLI](../cli/docs/agent/conventions.md) or [frontend](../frontend/docs/agent/conventions.md) conventions.

## Blocking

- Report missing [required tests](../docs/agent/testing.md#test-layers) for success, changed limits and failures. Decide from behavior, not the file path or a PR claim. Do not require tests for pins, documentation, tests or configuration alone when scope excludes them. Give the changed path, missing test layer and test path. Use the [test locations](#test-locations) to find it.
- For CLI and frontend source, check boundary contracts, explicit use cases and exception scope. Check the generic constraints in both services' conventions. Apply the CLI suppression rule and the frontend route and client-safe error rules only to their services.
- For Go analyzers and the frontend lint plugin, check [custom lint messages](../docs/agent/conventions.md#custom-lint-messages).

## Test locations

Use these paths to find a required test, not to require one because of the changed path alone.

- Browser behavior, frontend HTTP route handlers and requests from browser client logic: `frontend/e2e/`.
- Frontend components and client logic: a unit test next to the code.
- Frontend server modules and middleware: a colocated `*.server.test.ts` file. For `frontend/src/start.ts`, use `frontend/src/start.mod.server.test.ts`.
- ESLint configuration: `frontend/eslint-config/*.test.ts`. For custom frontend lint rules, follow the [fixture practices](../frontend/docs/agent/conventions.md#custom-lint-rules).
- CLI packages: `*_test.go` in the same package. For the CLI entry point, use the `dispatch` tests in `cli/main_test.go`.
- Go lint rules: `cli/lint/<rule>/testdata/src/`. For a new analyzer, also check its registration case in `cli/lint/cmd/analyzers/main_test.go`.
- Scripts: the existing test for the script, if it has one.

## Non-blocking

- Check [typed test payloads](../docs/agent/testing.md#typed-test-payloads) and [call assertions](../docs/agent/testing.md#assertions).
- Check [documentation ownership](../docs/agent/workflow.md#documentation). Report stale facts about real APIs, not illustrative local names.
