# Review authority

Keep this review advisory. Do not provide the only merge approval. Review only what deterministic checks cannot enforce. Never waive a failing check.

Read [review requirements](../docs/agent/workflow.md#review), [evidence](../docs/agent/verification.md#task-evidence), [shared conventions](../docs/agent/conventions.md) and [testing](../docs/agent/testing.md). For service changes, read the [CLI](../cli/docs/agent/conventions.md) or [frontend](../frontend/docs/agent/conventions.md) conventions.

## Blocking

- Report missing [required tests](../docs/agent/testing.md#test-layers) for success, changed limits and failures. Decide from behavior, not the file path or a PR claim. Do not require tests for pins, documentation, tests or configuration alone when scope excludes them. Give the changed path, missing test layer and test path.
- For CLI and frontend source, check boundary contracts, explicit use cases and exception scope. Apply the CLI suppression rule and frontend route, generic and client-safe error rules only to their services.
- For Go analyzers and the frontend lint plugin, check [custom lint messages](../docs/agent/conventions.md#custom-lint-messages).

## Non-blocking

- Check [typed test payloads](../docs/agent/testing.md#typed-test-payloads) and [call assertions](../docs/agent/testing.md#assertions).
- Check [documentation ownership](../docs/agent/workflow.md#documentation). Report stale facts about real APIs, not illustrative local names.
