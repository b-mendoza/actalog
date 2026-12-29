# `neverthrow` must-use lint compatibility

## Summary

**Open compatibility issue.** The earlier evaluation reported an ESLint API failure in the must-use rule of `eslint-plugin-neverthrow@1.1.4`. The original diagnostic and exact cause are not recorded here. The project does not install that plugin.

The project uses `@ninoseki/eslint-plugin-neverthrow`. ESLint runs its `must-use-result` rule with an `isErr()` repair message. [package.json](../../package.json) pins the dependency version.

## Evaluated versions

These versions were used in the recorded evaluation. They do not list the current dependency versions.

| Package                    | Version  | Result                  |
| -------------------------- | -------- | ----------------------- |
| `neverthrow`               | `8.2.0`  | Evaluated.              |
| `eslint`                   | `9.39.5` | Evaluated.              |
| `typescript-eslint`        | `8.67.0` | Evaluated.              |
| `oxlint`                   | `1.79.0` | Evaluated.              |
| `eslint-plugin-neverthrow` | `1.1.4`  | Evaluated and rejected. |

## Current lint coverage

`@typescript-eslint/no-floating-promises` with `checkThenables: true` catches a bare, unawaited `ResultAsync`.

Oxlint runs the active copy of this rule. `.oxlintrc.json` enables its `checkThenables` option.

`neverthrow/must-use-result` reports unchecked `Result` and `ResultAsync` values. It checks discarded calls to known constructors and user functions. It also checks stored results that code does not handle.

The plugin skips calls with an immediate TypeScript wrapper. The ESLint adapter checks discarded calls under `as`, `satisfies`, non-null assertions, and angle-bracket assertions. It also checks these wrappers with `await` or unary `void`. It uses the same rule ID and repair message. It adds no report if the plugin already reports the call or its call chain.

See [result handling](../../eslint-plugin-actalog/README.md#result-handling) for the separate unwrap check and its [limits](../../eslint-plugin-actalog/README.md#known-limitations).
