# `tsrs` TypeScript 7 checker limits

> **Factual reference.** This file records an observed tool issue. Update it when its evidence changes. The code is the source of truth. If this document and the code disagree, the code wins.

## Summary

Open. The project uses two TypeScript checker versions. `lint:types` and the type-aware Oxlint rules use TypeScript 7.1 in `tsrs`. The type-aware ESLint rules use `typescript@6.0.3`.

`tsrs` is a Rust port of the TypeScript 7 compiler and language server. It also supplies `tsrs-lint`, the backend for the type-aware Oxlint rules. The project does not install `oxlint-tsgolint`.

## Evaluated versions

The evaluation used these versions.

| Package             | Version    | Result                                   |
| ------------------- | ---------- | ---------------------------------------- |
| `tsrs`              | `7.1.0`    | Installed and evaluated.                 |
| `oxlint`            | `1.99.0`   | Installed and evaluated.                 |
| `oxlint-tsgolint`   | `7.1.2000` | Compared with `tsrs-lint`, then removed. |
| `typescript`        | `6.0.3`    | Installed and evaluated.                 |
| `typescript-eslint` | `8.76.0`   | Installed and evaluated.                 |
| `eslint`            | `10.17.0`  | Installed and evaluated.                 |
| Node.js             | `26.15.1`  | Used for local and container checks.     |

`tsrs --version` reports:

```text
Version 7.1.2 (tsrs 7.1.0, microsoft/TypeScript@715a8bf8d11b)
```

## Current setup

### Checker split

`frontend/package.json` sets `lint:types` to `tsrs --build --pretty`.

The ESLint configuration enables type-aware rules and `projectService`. The ESLint parser resolves `typescript@6.0.3`. The installed `typescript-eslint` package declares the TypeScript peer range `>=4.8.4 <6.1.0`.

The two checker versions can report different results for the same code. No such difference appeared on the current code. This evaluation does not prove that the checkers give the same results on other code.

### Type-aware Oxlint rules

`frontend/.oxlintrc.json` sets `typeAware` to `true`. Oxlint 1.92.0 and later select `tsrs-lint` when `tsrs` is installed. A process list during `lint:oxlint` showed `tsrs --lint headless`.

### Editor

`.vscode/settings.json` sets `oxc.path.tsgolint` to `./frontend/node_modules/.bin/tsrs-lint`. The Oxc extension passes this path to Oxlint in `OXLINT_TSGOLINT_PATH`.

The setting is necessary because the workspace root does not contain `node_modules`. Without the path, the Oxlint language server started from the repository root showed this error and reported no type-aware findings:

```text
Failed to initialize type-aware linting:
Failed to find type-aware linter executable. You may need to add the `tsrs` or `oxlint-tsgolint` package to your project?
```

The workspace does not configure `tsrs` as the TypeScript language server.

### Platforms and fallback

`tsrs@7.1.0` has native packages for macOS, Windows, and Linux on `x64` and `arm64`. The Linux packages cover glibc and musl.

`typescript@6.0.3` remains installed. The fallback `pnpm exec tsc --build --pretty` checked the current project with exit code `0`. It uses the older checker version.

The fallback rewrites build-info files in `frontend/node_modules/.cache/`. These files did not hide a type-error probe from a later `lint:types` run.

## Revisit criteria

Recheck this reference when one of these changes occurs:

- `typescript-eslint` supports TypeScript 7.x.
- Oxlint changes how it selects the type-aware backend.
- The Oxc extension finds `tsrs-lint` without a configured path.
