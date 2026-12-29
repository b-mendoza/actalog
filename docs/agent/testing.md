# Testing principles

## Test scope

- Test the decisions that application code makes. A change needs a test if it adds or changes an application decision or if [Test layers](#test-layers) requires one for the changed surface. Otherwise, it needs no new test. Decisions include branching logic, routing, wiring, and code-owned transformations. A pass-through, a getter, and a guarantee from the type system are not decisions.
- Make the test input reach the branch under test. Satisfy all other guards so that only the condition under test decides the result.
- Test current behavior. Do not test possible future logic.
- Add a test case only if it detects at least one plausible regression that all other cases miss.
- Classify each test by its effect on application behavior. Place a test for one of two branches in core logic with the core behavior tests. It is not an edge case. An edge case is an input or a state at a limit of what the code accepts.
- Do not test a dependency's contracts or internals. The dependency's maintainers own those tests. Do not assert that code returns a value supplied by a mock when the code passes that value through without a change. That test checks a direct return instead of an application decision. Do not make test infrastructure copy a library's internal structure. Such tests break after an internal library change even when application behavior stays the same. Validate a configuration file for an external tool with that tool's validator or with the behavior that the configuration produces. The validator can be a lint, check, or dry-run command. Do not copy the configuration contents into a test.

## Test the source

Make a test read the behavior from its source. A generated copy or a cache can supply the same behavior. Then the test passes after the source loses it. Remove the other path from the test, or break the source and confirm that the test fails.

The suite loads the source configuration. Each case checks one path:

```ts
const linter = createSyntaxLinter(SYNTAX_RULE_IDS);

expect(await linter.isPathIgnored(filePath)).toBe(true);
```

## Test layers

- Select each test layer from the surface that the change affects. A test in a different layer does not replace the required layer.
- For a browser surface, add or change an end-to-end test when a change adds or changes an interaction, a state, a conditional result, navigation, a page or a section, or layout that depends on the viewport or the theme. Make the test drive a browser. Also test the decisions inside a component with unit tests.
- A change to text only, or to appearance with none of those effects, needs no new end-to-end case. Run the existing end-to-end suite.
- For a command surface, test the command at its entry point when a change alters its arguments, flags, output, exit status, or effects. Assert the output, the exit status, and the effects. When the command drives an external tool, use the real tool in a temporary location. A command change needs no browser test.
- For a server surface, test the change at its boundary, as the service conventions decide. Add an end-to-end test only when the change alters what a browser receives in a user flow.
- When a change alters a contract that another service reads, change the tests of both services.
- Test each changed decision of a custom lint rule with code that the rule accepts and code that the rule rejects, as the service conventions decide.
- Keep the layer of the existing tests for the changed code. Do not replace a real process, repository, or browser with a fake.

## Test environment

- Run each test in the runtime that runs the code in production.
- Make each test pass alone and in any order. Share no state between tests. Assert each test's result in that test.

## Local end-to-end tests

- Make the application testable end to end on a local machine without a push or deploy. Run the built binaries and other build outputs for components such as the CLI, relay, app, and MCP server.
- Use Docker where possible to match the production environment.
- Build binaries for multiple platforms, such as Linux and macOS.
- Hide unreleased features behind feature flags so you can test them without making them available to all users.
- Recommendation: Use PostHog feature flags to hide unreleased features.

  ```ts
  const isEnabled = posthog.isFeatureEnabled("session-timeline") === true;
  ```

- Do not add workarounds or extra infrastructure to force local coverage. Some behavior needs a push and deploy before you can test it.

## Assertions

- Import production constants when testing their use. For each constant whose wiring can change cost, behavior, or a contract without an error, check its exact wiring through the code that uses it.
- Use inline literals for simple test data. Use a builder or factory when several tests share non-trivial setup. A builder or factory adds indirection without value in other cases.
- For a call argument with fields outside the code’s control, match only the controlled fields. Compare an ordered log as a complete list of the fields selected for the test.

## Typed test payloads

Build test request and response payloads from concrete typed contracts at each call site. Serialize there and check each error. Use raw wire literals only in dedicated wire-contract tests.

```go
request := Request{Version: Version, Method: MethodSubmitEvent, Event: &event}
body, err := json.Marshal(request)
require.NoError(t, err)
```

## Test failures

- Write the required test first. Run it. Confirm that it fails for the expected reason. Then write the code.
- If the code exists before its test, break or revert the change. For a bug fix, run the test without the fix. Confirm that the test fails for the expected reason.
- Before a refactor, use [Test layers](#test-layers) to find the layers that the affected behavior requires. If it requires none, run the existing suites. Otherwise, break the code that you will change. Confirm that a test fails at each required layer. If no test fails at a required layer, add one at that layer and repeat the check before you refactor.
- Before you keep or delete a test, break the code that it claims to guard. Confirm that the test fails.
- Run each temporary check in a scratch copy outside the shared worktree.
- If the test is wrong, change it in a separate step and explain that change.
