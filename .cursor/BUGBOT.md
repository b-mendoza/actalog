These rules apply to the whole repository.

## Review authority

- Follow [Review](../docs/agent/workflow.md#review) and
  [Simplicity](../docs/agent/workflow.md#simplicity).
- Keep this review advisory. Do not provide the only merge approval.
- For factual references, the code is the source of truth. If a factual reference
  and the code disagree, follow the code and report the stale reference.
- Read the [frontend conventions](../frontend/docs/conventions.md) and
  [CLI conventions](../cli/docs/conventions.md) for each service's decided
  conventions. Require new and changed code to follow its service's conventions.
  Report a mismatch instead of copying code that disagrees.

Guides: [Repository](../AGENTS.md), [CLI](../cli/AGENTS.md), [Frontend](../frontend/AGENTS.md).

Review context: [Code design](../docs/agent/code-design.md),
[Verification](../docs/agent/verification.md),
[Workflow](../docs/agent/workflow.md),
[Frontend design practices](../frontend/docs/agent/code-conventions.md).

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
- When the shared guide requires a test, require coverage of success, each new or
  changed limit, and each new or changed failure.
- Use these paths to find required tests, not to require a test because of the changed path alone.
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

## Markdown

For `**/*.md`, review design intent, clarity, and simplicity.

For `**/*.md`, report violations of the following rules as non-blocking bugs:

- Require ASD-STE100 Simplified Technical English. Require short sentences in
  active voice. Require one idea in each sentence.
- Prefer the simplest word that keeps the meaning. Require one consistent word
  for one concept. Keep technical names, identifiers, commands, and code exact.
- Require general guides to describe general practices, not specific
  implementations. Accept factual references about architecture and known issues.
- Accept specific decided patterns in `frontend/docs/conventions.md` and
  `cli/docs/conventions.md` when two or more patterns are valid. Require a
  reason for each choice in these files.
- Verify that each identifier in these convention files exists in the code.
  Reject versions, file inventories, and command inventories in these files.
  Accept a command as the concrete example of a convention.
- Require removal of conventions that lint rules enforce or that no longer match
  the project's choice.
- Keep command inventories in project manifests.

## Shared CLI and frontend rules

This section applies only to changed files in `cli/**` or `frontend/src/**`.
Each service's `BUGBOT.md` adds the rules for that service.

Report as a blocking bug.

- **Boundary contracts:** Do not accept silent coercion, default values, or
  dropped input. Prefer construction that removes invalid states.
- **Specific application code:** Require specific and explicit application code
  for each use case. Do not accept one general function for many use cases.
  Require deletion of a helper that only avoids repeated code. Require the code
  at each call site instead. Accept duplication in application code.
- **Generic constraints:** Require every generic type parameter to declare an
  explicit, meaningful constraint.
- **Failed checks:** Require a fix for the cause of a failed check. Accept a
  narrow exception with a stated reason. Reject broad exceptions.

Report as a non-blocking bug.

- **Test payloads:** Require each test to build request and response payloads
  from the concrete typed contracts at the call site. Require serialization at
  that call site and a check of each error. Accept raw wire literals only in
  dedicated wire-contract tests.
- **Partial call assertions:** Review test call assertions. Do not require an
  exact full-structure assertion unless the code controls the complete value.
- **Design intent and simplicity:** Report unclear or needless abstractions.
- **Names:** Review names for clear domain meaning beyond any deterministic
  denylist. Accept short conventional names that the language community uses.
