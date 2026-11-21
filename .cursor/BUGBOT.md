These rules apply to the whole repository.

## Review authority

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

- Decide this section from the diff. Do not read or require evidence in the
  pull request description. A claim in the description does not replace a
  required test.
- Do not apply this section to a diff that changes only these items:
  - Dependency versions or pins in `cli/go.mod`, `cli/go.sum`,
    `frontend/package.json`, `frontend/pnpm-lock.yaml`, or
    `frontend/pnpm-workspace.yaml`.
  - Image digests in Dockerfiles or action pins in `.github/`.
  - Markdown or test files.
  - Configuration in `.github/`, `.cursor/`, Dockerfiles, compose files,
    `vercel.json`, `renovate.json`, or `lefthook.yml`.
- Require a new or changed test assertion for changed behavior in the required
  layer. Require the assertion to reach the changed decision. Do not accept a
  test in a different layer or a test change that does not reach the changed
  decision. The presence of some test is not enough.
- Require tests that reach the success result, each new or changed limit, and
  each new or changed failure result. Do not accept a happy path test alone.
- Do not require a new test for a change that keeps behavior, such as a rename,
  a move, or a refactor. Follow the testing principles for scope.
- Lint checks the name and the location of each test file in `frontend/src/`.
  Do not review those checks. Report a changed decision that no test reaches,
  also when no test file exists.
- For frontend user interface changes, review `frontend/src/**/*.tsx`,
  `frontend/src/app.css`, page files in `frontend/src/routes/`, and
  `frontend/public/`. Do not apply this rule to HTTP route handlers.
  - Require a new or changed end-to-end test in `frontend/e2e/` when the diff
    adds or changes an interaction, a state, a conditional result, navigation,
    a page or a section, or layout that depends on the viewport or the theme.
  - When a component decision changes, also require an assertion in its
    colocated `*.test.tsx`.
  - Do not require a new end-to-end test for a change to text only, or to
    appearance with none of those effects.
- For frontend server changes, review `frontend/src/**/*.server.ts`,
  `frontend/src/start.ts`, `frontend/src/shared/middlewares/`, and each route
  handler that returns a response in `frontend/src/routes/`, including
  `frontend/src/routes/api/`.
  - For server modules and middleware, require an assertion in the colocated
    `*.server.test.ts`.
  - For `frontend/src/start.ts`, require an assertion in
    `frontend/src/start.mod.server.test.ts`.
  - For route handlers, require HTTP request and response assertions in
    `frontend/e2e/`. Do not require a colocated test file for a route handler.
  - Require a browser-driven end-to-end test in `frontend/e2e/` only when the
    change alters what a browser receives in a user flow.
- For frontend client logic without markup, review each `*.mod.ts` file that
  is not server code.
  - Require an assertion in the colocated `*.test.ts` or `*.test.tsx`.
  - Require an end-to-end test in `frontend/e2e/` when the change alters the
    requests that the browser sends.
- For command-line interface changes, review non-test files in `cli/**/*.go`
  except `cli/lint/`. Apply the lint rule requirements to `cli/lint/`.
  - When behavior changes, require a `*_test.go` assertion in the same package.
  - For a change to a command name, a flag, an argument count, output, or an
    exit code, require a `dispatch` test in `cli/main_test.go`.
  - When code drives Git or starts processes, require a test that uses a real
    Git repository or real processes, as the existing tests do.
  - Do not require an end-to-end test in `frontend/e2e/` or a browser test for
    a diff that changes only `cli/`.
- When the diff changes a response that the other service reads, require test
  changes in both services.
- For lint rule changes, require these tests:
  - A change in `cli/lint/<rule>/` requires accepted and rejected cases in
    that rule's `testdata/src/`.
  - A new analyzer requires a case in `cli/lint/cmd/analyzers/main_test.go`.
  - A change in `frontend/eslint-plugin-actalog/rules/` requires fixtures in
    `frontend/eslint-plugin-actalog/fixtures/<rule-id>/`. Check the directives
    against the [fixture conventions](../frontend/docs/conventions.md#lint-rules-and-checks).
  - A rule that reports every file in its scope has no fixtures. Require a
    check of its file scopes in `frontend/eslint-config/*.test.ts`.
  - A change to ESLint configuration behavior requires a change in
    `frontend/eslint-config/*.test.ts`.
- For a behavior change in a tooling script in `scripts/`, `frontend/scripts/`,
  `cli/scripts/`, or `.lefthook/`, require a case in the test of that script
  when a test exists. For the hook in `.lefthook/`, require a case in
  `scripts/test-reject-merge-commits.sh`. Do not require a new test file for a
  script that has no test.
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
