# Agent guide for Actalog

Follow [product decisions](docs/product-decisions.md) for product intent, scope, and product text. [Planned design](docs/design.md) defines technical requirements, not current behavior. The [hot-swap database demo](docs/hot-swap-database-demo.md) is a planned local demo. It is not current behavior. See [architecture](docs/architecture.md) for the current code layout.

## Work

- Review the request before acting. Explain wrong premises and give a reason for each objection. Propose a simpler approach when one exists. Help the user learn. Follow the request when no objection remains.
- Before service edits, read that service's `AGENTS.md` and `docs/conventions.md`. Follow its conventions. Report conflicts instead of copying them.
- Read the relevant shared guide: [code design](docs/agent/code-design.md), [testing](docs/agent/testing.md), [workflow](docs/agent/workflow.md), or [verification](docs/agent/verification.md).
- Choose commands from `frontend/package.json` or `cli/Taskfile.yml`. Use each service's lint configuration as its style standard.
- Run the affected service's lint check after substantive changes and its test suite before a commit. Follow the verification guide. Escalate doubts about correctness. Do not claim success while doubt remains.
- Commit, push, open pull requests, or create issues only when the user asks. Stage only task paths.
- Update branches with `git rebase`, not merge commits. After a rebase, use `git push --force-with-lease` only on your own branch.

## Writing

Use ASD-STE100 in user messages and Markdown edits. Write short, active sentences with one idea each. Use simple, consistent words. Keep technical names, identifiers, commands, and code exact.
- Treat code as the authority for factual references, not requirements. Check references against code and update wrong facts.
- Use general guides for general practices, not specific use cases, code patterns, or implementations.
- Keep service conventions in `<service>/docs/conventions.md`. Record each chosen pattern and its reason; a rejected alternative is optional. Check that named identifiers exist. Exclude versions, file inventories, and commands. Remove conventions that lint enforces or the project changes.
- Keep command and environment inventories in their manifests and schemas, not guides.
- Keep guidance only when it changes agent behavior. Turn observed failures into general practices or decided conventions. Remove duplicate guidance. Remove case-specific fixes that state neither a general practice nor a decided convention. Tie each line to an action. Prefer required actions; use standalone prohibitions for repeated failures.

## Code

- Write each use case explicitly. Keep duplication at application call sites. Delete application helpers that only remove duplication. In each test file, allow one local setup helper that builds the code under test. Call that code explicitly in each test.
- Make custom lint messages identify the problem, explain it, and give the fix. Do not explain how to silence or bypass the rule.
- Fix failed-check causes. Keep exceptions at the narrowest supported scope and state the reason. Do not add broad file or scope exceptions.
- Build test request and response payloads from concrete typed contracts at each call site. Serialize there and check each error. Use raw wire literals only in dedicated wire-contract tests.
- Define environment variables only in the [frontend schema](frontend/src/shared/config/env/environment.mod.server.ts) or [backend schema](cli/internal/config/config.go). Reject missing or invalid values there.
- Read raw environment values only in frontend app-bindings middleware or backend `config.Load()`. Pass validated values through `getAppBindings()`, parameters, or request bindings. Add no later checks, defaults, or fallbacks.
- Send safe values to the browser only through server data. Tests may set environment values to test schemas. Vite build constants such as `import.meta.env.DEV` and `import.meta.env.SSR` are permitted.

## Subagents

- Delegate broad searches, multi-file audits, self-contained investigations, parallel subtasks, and tasks that require delegation. Keep intermediate file dumps out of the main thread and conclusions in it. Give each agent a bounded goal, definition of done, scope, and result format. Ask before dispatch when unsure.
- In T3 Code, use `orchestrator_capabilities` to select available providers and models for `delegate_task`.
- After the first blocked fetch, delegate the read. Do not try other URLs, user agents, or scrapers to get past the block. Require quotes to come from retrieved content.
- Use `codex` for blocked web pages. Use `grok` with `grok-4.6` for X posts, not `grok-4.7`.
- Set `reasoningEffort` in `target.options` for these child tasks. Choose `low`, `medium`, or `high` to fit the task. Never exceed `high`.
