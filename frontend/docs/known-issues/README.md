# Known issues

> **Factual reference.** This file records observed dependency and tooling issues. Update it when its evidence changes. The code is the source of truth. If this document and the code disagree, the code wins.

This directory records dependency, tooling, and framework issues that affect local development or production builds. These entries do not prescribe implementation patterns.

## Issues

| Issue                                                                                         | Area         | Status                                                               | Workaround                                                                                                           |
| --------------------------------------------------------------------------------------------- | ------------ | -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| [`neverthrow@8.2.0` must-use lint compatibility](./neverthrow-must-use-lint-compatibility.md) | Lint tooling | The rejected plugin remains uninstalled.                             | ESLint checks for unchecked results and disallowed unwrap calls. Oxlint checks bare, unawaited `ResultAsync` values. |
| [`tsrs` TypeScript 7 checker limits](./tsrs-typescript-7-checker.md)                          | Type tooling | Open. Two checker versions remain. No Windows or Intel macOS binary. | `typescript@6.0.3` can check the project with the older checker.                                                     |
| [Happy DOM fetch network-error log](./happy-dom-fetch-network-error-log.md)                   | Test tooling | Open. Expected request failures print traces while tests pass.       | None. The project keeps the traces.                                                                                  |

## Entry format

Record the observed failure, the tested versions, and the evidence. Distinguish a confirmed cause from a suspected cause. Record the current status.
