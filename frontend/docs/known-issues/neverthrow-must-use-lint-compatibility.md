# `neverthrow` must-use lint compatibility

> **Factual reference.** This file records an observed tool issue. Update it when its evidence changes. The code is the source of truth. If this document and the code disagree, the code wins.

## Summary

The project uses `neverthrow@8.2.0`.

We evaluated `eslint-plugin-neverthrow@1.1.4` and rejected it. Its published must-use rule failed against the ESLint API in that evaluation. The project does not install that plugin.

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

`actalog/no-result-unwrap` checks how code uses a result. It reports calls to `match()`, `unwrapOr()`, `_unsafeUnwrap()`, and `_unsafeUnwrapErr()` on neverthrow results. Use `isErr()` instead. The rule does not report calls when it cannot identify the receiver type.

## Revisit criteria

Recheck this reference when its evidence or dependencies change.
