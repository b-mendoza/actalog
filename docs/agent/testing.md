# Testing principles

Use these general test practices in every service and language. For facts, the code is the source of truth.

## Test scope

- Test the decisions that application code makes. Cover branching logic, routing, wiring, and code-owned transformations. A change needs a test when it adds or changes a decision, or when [Test layers](#test-layers) requires a test for the surface that it changes.
- A change needs no new test when it adds or changes no decision and Test layers requires none. A pass-through, a getter, and a guarantee from the type system are not decisions.
- Make the test input reach the branch under test. Satisfy all other guards so that only the condition under test decides the result.
- Test current behavior. Do not test possible future logic.
- Add a test case only if it detects at least one plausible regression that all other cases miss.
- Do not test a dependency's contracts or internals. The dependency's maintainers own those tests. Do not assert that code returns a value supplied by a mock when the code passes that value through without a change. That test checks a direct return instead of an application decision. Do not make test infrastructure copy a library's internal structure. Such tests break after an internal library change even when application behavior stays the same. Validate a configuration file for an external tool with that tool's validator or with the behavior that the configuration produces. The validator can be a lint, check, or dry-run command. Do not copy the configuration contents into a test.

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

## Assertions

- Import production constants when testing their use. For each constant whose wiring can change cost, behavior, or a contract without an error, check its exact wiring through the code that uses it.
- Use inline literals for simple test data. Use a builder or factory when several tests share non-trivial setup. A builder or factory adds indirection without value in other cases.

## Test failures

- Write the required test first. Run it. Confirm that it fails for the expected reason. Then write the code.
- If the code exists before its test, break or revert the change. For a bug fix, run the test without the fix. Confirm that the test fails for the expected reason.
- Before a refactor, use [Test layers](#test-layers) to find the layers that the affected behavior requires. If it requires none, run the existing suites. Otherwise, break the code that you will change. Confirm that a test fails at each required layer. If no test fails at a required layer, add one at that layer and repeat the check before you refactor.
- Before you keep or delete a test, break the code that it claims to guard. Confirm that the test fails.
- Run each temporary check in a scratch copy outside the shared worktree.
- If the test is wrong, change it in a separate step and explain that change.

## Test organization

- Classify a test by its effect on application behavior. A test for one of two branches in core logic covers core behavior. Place it with the core behavior tests. Do not classify it as an "edge case".
