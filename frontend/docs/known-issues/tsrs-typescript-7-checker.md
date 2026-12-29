# `tsrs` TypeScript 7 checker limits

> **Factual reference.** This file records an observed tool issue. Update it when its evidence changes. The code is the source of truth. If this document and the code disagree, the code wins.

## Summary

Open. The project uses two TypeScript checker versions. `lint:types` uses TypeScript 7.1 in `tsrs`. The type-aware ESLint rules use `typescript@6.0.3`.

`tsrs` is a Rust port of the TypeScript 7 compiler and language server.

## Evaluated versions

The evaluation used these versions.

| Package             | Version   | Result                               |
| ------------------- | --------- | ------------------------------------ |
| `tsrs`              | `7.1.0`   | Installed and evaluated.             |
| `typescript`        | `6.0.3`   | Installed and evaluated.             |
| `typescript-eslint` | `8.76.0`  | Installed and evaluated.             |
| `eslint`            | `10.17.0` | Installed and evaluated.             |
| Node.js             | `26.15.1` | Used for local and container checks. |

`tsrs --version` reports:

```text
Version 7.1.2 (tsrs 7.1.0, microsoft/TypeScript@715a8bf8d11b)
```

## Current setup

### Checker split

`frontend/package.json` sets `lint:types` to `tsrs --build --pretty`.

The ESLint configuration enables type-aware rules and `projectService`. The ESLint parser resolves `typescript@6.0.3`. The installed `typescript-eslint` package declares the TypeScript peer range `>=4.8.4 <6.1.0`.

The two checker versions can report different results for the same code. No such difference appeared on the current code. This evaluation does not prove that the checkers give the same results on other code.

### Platforms and fallback

`tsrs@7.1.0` has native packages for macOS, Windows, and Linux on `x64` and `arm64`. The Linux packages cover glibc and musl.

`typescript@6.0.3` remains installed. The fallback `pnpm exec tsc --build --pretty` checked the current project with exit code `0`. It uses the older checker version.

The fallback rewrites build-info files in `frontend/node_modules/.cache/`. These files did not hide a type-error probe from a later `lint:types` run.

### Evaluation evidence

- A frozen install passed. A clean `lint:types` run returned exit code `0`.
- Type-error probes in the app, node, and lint-plugin projects each returned exit code `2`. Each check reported `TS2322` for its probe.
- Full `pnpm run lint` returned exit code `0`.
- A `linux/arm64` container with Node.js `26.15.1` passed a fresh frozen install. Its clean `lint:types` run returned exit code `0`. Its type-error probe returned exit code `2`.

### Not verified

- Behavior on Windows or Intel macOS.
- GitHub Actions CI on `linux/amd64`.
- Watch mode.
- Equal checker results beyond the current code and recorded probes.

## Revisit criteria

Recheck this reference when one of these changes occurs:

- `typescript-eslint` supports TypeScript 7.x.
