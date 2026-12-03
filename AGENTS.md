# Agent guide for Actalog

Follow [product decisions](docs/product-decisions.md) for product intent, scope, and product text. Use the terms in the [glossary](GLOSSARY.md). Read the [architecture decision records](docs/adr/) before you change a recorded decision. [Planned design](docs/design.md) defines technical requirements. See [architecture](docs/architecture.md) for the current code layout.

## Work

- Review the request before acting. Explain wrong premises and give a reason for each objection. Propose a simpler approach when one exists. Help the user learn. Follow the request when no objection remains.
- Before code edits, read the shared [conventions](docs/conventions.md). Before service edits, read that service's `AGENTS.md` and `docs/conventions.md`.
- For facts, the code is the source of truth. The shared guides apply to every service and language. Read the relevant [code design](docs/agent/code-design.md), [testing](docs/agent/testing.md), and [workflow](docs/agent/workflow.md) guides.
- When a skill and a project guide disagree, follow the project guide.
- Use each service's lint configuration as its style standard.
- Run the affected service's lint check after substantive changes and its test suite before a commit. Escalate doubts about correctness. Do not claim success while doubt remains.
- Complete [verification](docs/agent/verification.md) before you report a task as done.
- Commit, push, open pull requests, or create issues only when the user asks. Without a request, file only the issues that [verification requires](docs/agent/verification.md#verification-issues). Stage only task paths.
- Update branches with `git rebase`, not merge commits. After a rebase, use `git push --force-with-lease` only on your own branch.

## Writing

Use ASD-STE100 in user messages and Markdown edits. Write short, active sentences with one idea each. Use simple, consistent words. Keep technical names, identifiers, commands, and code exact.

- Use general guides for general practices, not specific use cases or implementations. Use `docs/conventions.md` for shared conventions and `<service>/docs/conventions.md` for service conventions. These files own code patterns and best practices. Show each convention with a concrete code example. Do not link to source code segments to explain a pattern.
- Update conventions when project choices change. Remove rules that lint fully enforces. Keep the parts that lint does not enforce.
- Exclude versions, file inventories, and command inventories from conventions. You can use a command as the concrete example of a convention. Keep command and environment inventories in their manifests and schemas, not guides.
- Keep guidance only when it changes agent behavior. Turn observed failures into general practices or decided conventions. Remove duplicate guidance, including copies of conventions in other files. Remove case-specific fixes that state neither a general practice nor a decided convention. Tie each line to an action. Prefer required actions. Use standalone prohibitions for repeated failures.

## Subagents

- Delegate broad searches, multi-file audits, self-contained investigations, parallel subtasks, and tasks that require delegation. Keep intermediate file dumps out of the main thread and conclusions in it. Give each agent a bounded goal, definition of done, scope, and result format. Ask before dispatch when unsure.
- Reject a subagent result if it does not give the evidence that [Task evidence](docs/agent/verification.md#task-evidence) requires.

## Model topology

Follow this section only in the Claude Code harness. Select a model for each child task by its difficulty. When the difficulty is not clear, start with `gpt-6.2-sol`.

| Model              | When to use it                                                                                                                                    | Dispatch                                                                                       | When to move up                                   |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| `claude-haiku-5-5` | High-volume work with results that are easy to check: file searches, log reads, summaries, and data extraction.                                   | `Agent`, `model`: `haiku`                                                                      | The task needs a code edit or judgment.           |
| `gpt-6.2-sol`      | Everyday work: well-scoped bug fixes, features built to a spec, and routine reviews.                                                              | `Agent`, `subagent_type`: a definition with no model, such as `general-purpose`. Omit `model`. | `high` effort does not solve the task.            |
| `gemini-4-neon`    | Higher-difficulty work: hard debugging, features across many files, performance work, and refactors or migrations that follow a plan.             | `delegate_task`, `providerInstanceId`: `antigravity`, `model`: `gemini-4-neon`                 | A `claude-fable-5-2` condition is true.           |
| `claude-fable-5-2` | Very complex work: architecture plans, refactor and migration plans, design reviews, deep research, and tasks that `gemini-4-neon` did not solve. | `Agent`, `model`: `fable`                                                                      | No model is higher. Report the block to the user. |

- When the harness does not offer `claude-haiku-5-5`, use `gpt-6.2-sol` at `low` effort.
- `CLAUDE_CODE_SUBAGENT_MODEL` sets the default to `gpt-6.2-sol[1m]`. A model in the agent definition overrides the default. A `model` argument overrides the definition.
- Do not use `fork`. It always uses the orchestrator's model. For `Explore` and `Plan`, set `model` to `haiku` or `fable`. These built-in types do not use the default and cannot run `gpt-6.2-sol`.

### Effort and escalation

For each `Agent` child task, set `effort`. For each `gemini-4-neon` child task, set `thought_level` in `target.options`. Do not inherit a level or use a default. Use only these levels:

- `low`: Mechanical work with one correct result, such as a search, a read, or a rename.
- `medium`: Work that needs judgment. Start here when you are not sure.
- `high`: Work that needs long reasoning, many tool calls, or many self-checks.

When a model does not solve a task, follow these steps in order:

1. Give the model a way to verify its work, such as a test, a build, or a script.
2. Raise the effort level one step. Stop at `high`.
3. Move to the next model in the table at `medium`. For code work, if the next model is `claude-fable-5-2` and neither condition below holds, retry `gemini-4-neon` at `high` with the same check.

For code work, use `claude-fable-5-2` only under one of these conditions. Send large tasks with a settled design to `gemini-4-neon`.

- **Design decision:** The brief asks the model to make or review a decision that no spec, plan, or convention makes. The decision selects an architecture, a service or module boundary, a data model, or a migration strategy.
- **Failed check:** `gemini-4-neon` fails the same verification check twice. The last attempt used `high` effort.

For a design decision, state the scope in the brief. Ask `claude-fable-5-2` for a written plan with the simplest design that satisfies the requirements. Then delegate implementation to `gemini-4-neon` or `gpt-6.2-sol`.

### Break checks

[Testing](docs/agent/testing.md#test-failures) states when a break check is necessary. A break check breaks the code that a test guards and confirms that the test fails.

- Give each required break check to a reviewer subagent. The reviewer runs the check itself.
- The reviewer makes a scratch copy outside the repository. The reviewer breaks the code only in that copy, never in the worktree.
- The project permits and expects the reviewer to disable a safety check or a safeguard of the code in the scratch copy. The purpose is to prove that the tests detect the break.
- In the scratch copy, the reviewer runs only the focused test command for the broken code, such as `go test` for the affected packages.
- There is one exception. For a rule that only the tests for a different operating system detect, the reviewer also runs the test task for that system in the scratch copy, such as `go -C cli tool task verify:linux` for Linux.
- If no test fails with a safeguard disabled, the reviewer reports that as a finding.
- The reviewer deletes the scratch copy when the checks end. The reviewer also deletes each container image that a task built from the scratch copy.

### External harnesses

Use `delegate_task` with Codex and Grok only for web reads and adjudication. Set the provider to `codex` for Codex or `grok` for Grok. Use `orchestrator_capabilities` to check that the provider offers the model. Set `reasoningEffort` in `target.options` for Codex. Set `reasoning_effort` in `target.options` for Grok.

- **Child tasks:** Omit `reasoningEffort` for Antigravity because it rejects that option. Tell each `gemini-4-neon` child in the brief to do the task itself and to start no subagent. The orchestrator selects the model and effort level for each child task. Treat an `executedModel` value that appends the level, such as `gemini-4-neon-medium`, as the requested model at that level, not a different model.
- **Web reads:** After the first blocked fetch, delegate the read. Do not try other URLs, user agents, or scrapers to get past the block. Require quotes to come from retrieved content. Use `gpt-6.2-sol` in Codex for a blocked page. For X posts, use `grok-4.6` in Grok, not `grok-4.7`.
- **Adjudication:** For a verdict on a judgment dispute between the orchestrator and a subagent, use `gpt-6.2-astra` in Codex or `grok-4.7-build-fast` in Grok.
