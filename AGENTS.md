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

Follow this section only in the Claude Code harness. Select a model for each child task by its type and difficulty. `gpt-6.3-astra` owns all planning work. Give an implementation task to `gemini-4-neon` directly only when the user's request, a spec, or an approved plan states the exact change. Otherwise, ask `gpt-6.3-astra` for a plan first.

| Model              | When to use it                                                                                                                                                                                                 | Dispatch                                                                                       | When to move up                                                    |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| `claude-haiku-5-5` | High-volume work with results that are easy to check: file searches, log reads, summaries, and data extraction.                                                                                                | `Agent`, `model`: `haiku`                                                                      | The task needs a code edit or judgment.                            |
| `gemini-4-neon`    | Everyday work: exactly stated changes, such as bug fixes, features built to a spec, and refactors or migrations that follow a plan. Also routine reviews.                                                      | `delegate_task`, `providerInstanceId`: `antigravity`, `model`: `gemini-4-neon`                 | `high` effort does not solve the task, or the task needs planning. |
| `gpt-6.3-astra`    | All planning work, such as long-horizon plans, architecture plans, refactor plans, migration plans, and design decisions. Also hard debugging, performance work, and tasks that `gemini-4-neon` did not solve. | `Agent`, `subagent_type`: a definition with no model, such as `general-purpose`. Omit `model`. | No model is higher. Report the block to the user.                  |

Use `claude-fable-5-2` for reviews only. Do not escalate work to `claude-fable-5-2`. It never plans, never implements, and changes no repository files. Break checks in a scratch copy outside the repository remain allowed. Use `claude-fable-5-2` to review critical decisions, such as a plan that makes a design decision, and high-risk changes. Dispatch `claude-fable-5-2` with `Agent`, `model`: `fable`. Tell each `claude-fable-5-2` child in its brief to take an adversarial stance. It looks for flaws, security problems, gaps, and wrong work, and it rejects flawed executed work. Tell it not to widen the scope. Tell it not to report problems that do not exist yet or that are outside the task, such as scale the product does not need.

- When the harness does not offer `claude-haiku-5-5`, use `gemini-4-neon` at `low` effort.
- `CLAUDE_CODE_SUBAGENT_MODEL` sets the default to `gpt-6.3-astra[1m]`. A model in the agent definition overrides the default. A `model` argument overrides the definition.
- Do not use `fork`. For `Explore`, set `model` to `haiku`. Do not use `Plan`. When you omit `model`, `Plan` inherits the orchestrator model, and `model` has no alias for `gpt-6.3-astra`. Give planning work to a definition with no model, such as `general-purpose`.
- Omit `reasoningEffort` for Antigravity because it rejects that option. Tell each `gemini-4-neon` child in the brief to do the task itself and to start no subagent. The orchestrator selects the model and effort level for each child task. Treat an `executedModel` value that appends the level, such as `gemini-4-neon-medium`, as the requested model at that level, not a different model.

### Effort and escalation

Set `effort` for each `Agent` child task and `thought_level` in `target.options` for each `gemini-4-neon` child task. Do not inherit a level or use a default. Use only these levels:

- `low`: Mechanical work with one correct result, such as a search, a read, or a rename.
- `medium`: Work that needs judgment. Start here when you are not sure.
- `high`: Work that needs long reasoning, many tool calls, or many self-checks.

Exception: always set `effort` to `xhigh` for `claude-fable-5-2`. No other model uses `xhigh`.

When a model does not solve a task, follow these steps in order:

1. Give the model a way to verify its work, such as a test, a build, or a script.
2. Raise the effort level one step. Stop at `high`.
3. Move to the next model in the table at `medium`.

When you ask `gpt-6.3-astra` for a plan, state the scope in the brief. Ask for a complete written plan with the simplest design that satisfies the requirements, also for a long-horizon task. Send a plan back to `gpt-6.3-astra` when it leaves a gap or a decision to the implementer. A design decision selects an architecture, a service or module boundary, a data model, or a migration strategy. When the plan makes a design decision that no existing spec, plan, or convention makes, have `claude-fable-5-2` review the plan. Approve a plan when it leaves no gap and passes each required review. Then select a model for each task of the plan by the table.

### Break checks

[Testing](docs/agent/testing.md#test-failures) states when a break check is necessary. A break check breaks the code that a test guards and confirms that the test fails. Give each required break check to a reviewer subagent. The reviewer runs the check itself.

- The reviewer breaks the code only in a scratch copy that the reviewer makes outside the repository.
- The project permits and expects the reviewer to disable a safety check or a safeguard of the code in the scratch copy.
- In the scratch copy, the reviewer runs only the focused test command for the broken code, such as `go test` for the affected packages.
- For a rule that only the tests for a different operating system detect, the reviewer also runs the test task for that system in the scratch copy, such as `go -C cli tool task verify:linux` for Linux.
- If no test fails with a safeguard disabled, the reviewer reports that as a finding.
- The reviewer deletes the scratch copy when the checks end. The reviewer also deletes each container image that a task built from the scratch copy.

### Codex and Grok

Use `delegate_task` with Codex and Grok only for web reads and adjudication. Set the provider to `codex` for Codex or `grok` for Grok. Use `orchestrator_capabilities` to check that the provider offers the model. In `target.options`, set `reasoningEffort` for Codex and `reasoning_effort` for Grok.

- **Web reads:** After the first blocked fetch, delegate the read. Do not try other URLs, user agents, or scrapers to get past the block. Require quotes to come from retrieved content. Use `gpt-6.2-sol` in Codex for a blocked page. For X posts, use `grok-4.6` in Grok, not `grok-4.7`.
- **Adjudication:** For a verdict on a judgment dispute between the orchestrator and a subagent, use `gpt-6.2-astra` in Codex or `grok-4.7-build-fast` in Grok.
