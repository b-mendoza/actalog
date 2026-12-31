# `tsrs` TypeScript 7 checker limits

**Open.** `lint:types` and type-aware Oxlint rules use TypeScript 7 in `tsrs@7.1.0`. Type-aware ESLint rules use `typescript@6.0.3` by default. The `typescript-eslint@8.77.0` peer range excludes TypeScript 7. The checkers can disagree. The evaluation found no difference in application diagnostics.

Keep `oxc.path.tsgolint` in [the workspace settings](../../../.vscode/settings.json). In a direct test from the repository root, the Oxlint 1.99.0 language server could not find `tsrs-lint` without an explicit path. It reported no type-aware findings. The suspected cause is that the repository root has no `node_modules`. With the configured path, it reported `typescript/no-floating-promises` on the test file. The test did not cover the Oxc extension.

Recheck the checker versions when the `typescript-eslint` peer range includes TypeScript 7.

Retest the language server if Oxlint changes how it selects the backend or if Oxc finds `tsrs-lint` without the setting.
