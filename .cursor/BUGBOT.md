# Repository review

Follow [Review](../docs/agent/workflow.md#review), [Verification](../docs/agent/verification.md) and the [repository guide](../AGENTS.md). Review is advisory, never the only merge approval. Review only what deterministic checks cannot enforce, including uncovered parts of conventions. Never waive a failed check.

## Required tests

Use [Testing principles](../docs/agent/testing.md) to decide whether a test is required, not the changed path or the PR description. Report missing required coverage as blocking. Check success, changed limits and failure paths. Name the changed path, missing test kind and test path. For scripts, check the existing test if present.

Do not request missing tests for pin-only, Markdown-only, test-only or configuration-only changes when the guide requires none. Check configuration for routing and wiring changes first.

## Review routes

- For CLI and frontend source, block violations of [construction and boundary checks](../docs/agent/code-design.md#construction-over-validation), [explicit use cases and generic constraints](../docs/conventions.md#explicit-use-cases) and [failed checks and exceptions](../docs/conventions.md#failed-checks-and-exceptions).
- Report [typed payload](../docs/conventions.md#typed-test-payloads), [call assertion](../docs/agent/testing.md#assertions) and [scope](../docs/agent/workflow.md#scope-control) issues as non-blocking.
- Check Markdown against [documentation maintenance](../docs/agent/workflow.md#documentation-maintenance). Report stale facts and inaccurate example identifiers as non-blocking. Allow marked illustrations.
- Use the [CLI guide](../cli/AGENTS.md) and [frontend guide](../frontend/AGENTS.md). For frontend lint changes, check the [fixture policy](../frontend/docs/conventions.md#lint-rules-and-checks) and `frontend/eslint-config/*.test.ts`.
