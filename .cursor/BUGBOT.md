These rules apply to the whole repository.

## Review authority

- Follow [Review](../docs/agent/workflow.md#review) and
  [Simplicity](../docs/agent/workflow.md#simplicity).
- Keep this review advisory. Do not provide the only merge approval.
- For factual references, the code is the source of truth. If a factual reference
  and the code disagree, follow the code and report the stale reference.
- Read `frontend/docs/conventions.md` and `cli/docs/conventions.md` for each
  service's decided conventions. Require new and changed code to follow its
  service's conventions. Report a mismatch instead of copying code that
  disagrees.

## Deterministic checks

- Review only concerns that deterministic checks cannot enforce.
- Never waive, override, or discount a failing deterministic check.
- Do not review complexity limits, switch statements, class syntax, lookup-map
  structure, formatting, or other rules that deterministic checks own.
- Review each decided convention even when it names one of these constructs.

## Required tests

Report as a blocking bug.

- Use [Testing principles](../docs/agent/testing.md) to decide when a change
  needs a test and what that test must prove. A claim in the pull request
  description does not replace a required test.
- When the shared guide requires no new test, do not report a missing test for
  a diff that changes only these items:
  - Dependency versions or pins in `cli/go.mod`, `cli/go.sum`,
    `frontend/package.json`, `frontend/pnpm-lock.yaml`, or
    `frontend/pnpm-workspace.yaml`.
  - Image digests in Dockerfiles or action pins in `.github/`.
  - Markdown or test files.
  - Configuration in `.github/`, `.cursor/`, Dockerfiles, compose files,
    `vercel.json`, `renovate.json`, or `lefthook.yml` that does not change routing
    or wiring.
- When the shared guide requires a test, require the tests to reach the success
  result, each new or changed limit, and each new or changed failure result.
  Do not accept a success test alone when a limit or failure result is new or
  changed.
- Use these paths when the shared guide requires a test. Do not require a
  test because of the changed path alone.
  - Find browser tests in `frontend/e2e/`. For frontend HTTP route handlers,
    check HTTP request and response assertions there, not in a colocated test.
  - Find component and client logic unit tests next to the code. For changes
    to requests that browser client logic sends, check `frontend/e2e/` for the
    browser test.
  - Find tests for frontend server modules and middleware in colocated
    `*.server.test.ts` files. For `frontend/src/start.ts`, check
    `frontend/src/start.mod.server.test.ts`.
  - Find CLI package tests in `*_test.go` files in the same package. For the
    CLI entry point, check `dispatch` tests in `cli/main_test.go`.
  - Find Go lint rule fixtures in `cli/lint/<rule>/testdata/src/`. For a new
    analyzer, check its registration case in `cli/lint/cmd/analyzers/main_test.go`.
  - For frontend lint rules, follow the fixture practices in the
    [frontend conventions](../frontend/docs/conventions.md#lint-rules-and-checks).
    Find ESLint configuration tests in `frontend/eslint-config/*.test.ts`.
  - For the merge commit hook, check `scripts/test-reject-merge-commits.sh`.
    For another script, check its existing test if it has one.
- In each finding, report the changed path, the missing kind of test, and the
  test path that must change.

## Markdown language and documentation

For `**/*.md`, report a violation of this section as a non-blocking bug.

- Review Markdown for ASD-STE100 Simplified Technical English.
- Require short sentences in active voice. Require one idea in each sentence.
- Prefer the simplest word that keeps the meaning. Require one consistent word
  for one concept. Keep technical names, identifiers, commands, and code exact.
- Require general guides to describe general practices, not specific
  implementations.
- Accept factual references about architecture and known issues.
- Accept specific decided patterns in `frontend/docs/conventions.md` and
  `cli/docs/conventions.md` when two or more patterns are valid.
- In these convention files, require a reason for each choice. Verify that each
  identifier named in these convention files exists in the code.
- Reject versions, file inventories, and commands in these convention files.
- Require removal of conventions that lint rules enforce or that no longer match
  the project's choice.
- Keep command inventories in project manifests.

## Markdown design

- For `**/*.md`, review design intent, clarity, and simplicity.

## Review context

- [Repository guide](../AGENTS.md)
- [Backend guide](../cli/AGENTS.md)
- [Frontend guide](../frontend/AGENTS.md)
- [Code design](../docs/agent/code-design.md)
- [Testing principles](../docs/agent/testing.md)
- [Workflow and task scoping](../docs/agent/workflow.md)
- [Verification](../docs/agent/verification.md)
- [Frontend design practices](../frontend/docs/agent/code-conventions.md)
- [Decided frontend conventions](../frontend/docs/conventions.md)
- [Decided backend conventions](../cli/docs/conventions.md)
