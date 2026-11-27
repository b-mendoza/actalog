# Agent guide for Actalog

Follow [product decisions](docs/product-decisions.md) for product intent, scope, and product text. Use the terms in the [glossary](GLOSSARY.md). Read the [architecture decision records](docs/adr/) before you change a recorded decision. [Planned design](docs/design.md) defines technical requirements. See [architecture](docs/architecture.md) for the current code layout.

## Work

- Review the request before acting. Explain wrong premises and give a reason for each objection. Propose a simpler approach when one exists. Help the user learn. Follow the request when no objection remains.
- Before code edits, read the shared [conventions](docs/conventions.md). Before service edits, read that service's `AGENTS.md` and `docs/conventions.md`.
- For facts, the code is the source of truth. The shared guides apply to every service and language. Read the relevant [code design](docs/agent/code-design.md), [testing](docs/agent/testing.md), and [workflow](docs/agent/workflow.md) guides.
- When a skill and a project guide disagree, follow the project guide.
- Use each service's lint configuration as its style standard.
- Run the affected service's lint check after substantive changes and its test suite before a commit. Escalate doubts about correctness. Do not claim success while doubt remains.
- Complete [verification](docs/agent/verification.md) before you report a task as done. Do the [runtime check](docs/agent/verification.md#runtime-checks). Put the [evidence](docs/agent/verification.md#pull-request-evidence) in each pull request description that you write.
- Commit, push, open pull requests, or create issues only when the user asks. The exceptions are an [environment gap issue](docs/agent/verification.md#environment-gaps) and a [lint rule defect issue](docs/agent/verification.md#lint-rule-defects). File these without a request. Stage only task paths.
- Update branches with `git rebase`, not merge commits. After a rebase, use `git push --force-with-lease` only on your own branch.

## Writing

Use ASD-STE100 in user messages and Markdown edits. Write short, active sentences with one idea each. Use simple, consistent words. Keep technical names, identifiers, commands, and code exact.

- Use general guides for general practices, not specific use cases or implementations. Put code patterns and their code examples in conventions files.
- Keep shared conventions in `docs/conventions.md`. Keep service conventions in `<service>/docs/conventions.md`. Use these files as the canonical source for conventions, patterns, and best practices. Delete copies from other files. Check that named identifiers exist. Exclude versions, file inventories, and commands. Remove rules that lint fully enforces. Keep the parts that lint does not enforce. Update conventions when project choices change.
- Show each convention with a concrete code example. Do not link to source code segments to explain a pattern.
- Keep command and environment inventories in their manifests and schemas, not guides.
- Keep guidance only when it changes agent behavior. Turn observed failures into general practices or decided conventions. Remove duplicate guidance. Remove case-specific fixes that state neither a general practice nor a decided convention. Tie each line to an action. Prefer required actions; use standalone prohibitions for repeated failures.

## Subagents

- Delegate broad searches, multi-file audits, self-contained investigations, parallel subtasks, and tasks that require delegation. Keep intermediate file dumps out of the main thread and conclusions in it. Give each agent a bounded goal, definition of done, scope, and result format. Ask before dispatch when unsure.
- Reject a subagent result if it does not give the evidence that [Task evidence](docs/agent/verification.md#task-evidence) requires.

## Model topology

Follow this section only in the Claude Code harness. The `Agent` tool and its parameters belong to that harness.

The orchestrator selects a model and an effort level for each child task. Match the model to the task difficulty. When the difficulty is not clear, start with `gpt-6.2-sol`.

|                   | `claude-haiku-5-5`                                       | `gpt-6.2-sol`                                                        | `gpt-6.2-astra`                                                                                              | `claude-fable-5-2`                                                                                                            |
| ----------------- | -------------------------------------------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| **Use for**       | High-volume work with results that are easy to check     | Everyday work                                                        | Higher-difficulty work                                                                                       | Very complex work                                                                                                             |
| **Typical tasks** | File searches, log reads, summaries, and data extraction | Well-scoped bug fixes, features built to a spec, and routine reviews | Hard debugging, features across many files, performance work, and refactors or migrations that follow a plan | Architecture plans, refactor and migration plans, design reviews, deep research, and tasks that `gpt-6.2-astra` did not solve |
| **Move up when**  | The task needs a code edit or a judgment call            | `high` effort does not solve the task                                | A `claude-fable-5-2` condition is true                                                                       | No model is higher. Report the block to the user.                                                                             |

When the harness does not offer `claude-haiku-5-5`, use `gpt-6.2-sol` at `low` effort.

### Dispatch

- Use the native `Agent` tool for each model in the table, not `delegate_task`.
- For `claude-haiku-5-5` and `claude-fable-5-2`, set the `model` parameter to `haiku` or `fable`.
- For `gpt-6.2-astra` and `gpt-6.2-sol`, do not set the `model` parameter. The `model` parameter does not accept these models.
- For `gpt-6.2-astra`, set `subagent_type` to `gpt-6.2-astra`. The `gpt-6.2-astra` agent definition sets the model. A `model` value replaces the model of the definition.
- For `gpt-6.2-sol`, use a `subagent_type` whose definition sets no `model`, such as `general-purpose`. The `CLAUDE_CODE_SUBAGENT_MODEL` environment variable makes `gpt-6.2-sol` the default subagent model. A `model` in the agent definition replaces the default. Do not use `fork`, because a fork always runs on the model of the orchestrator's thread.
- For the built-in `Explore` and `Plan` agent types, set the `model` parameter to `haiku` or `fable`. These types do not use the default subagent model. They cannot run `gpt-6.2-sol` or `gpt-6.2-astra`.
- Use the Codex and Grok harnesses only for web reads and adjudication.

### Effort

- Set the effort level on each child task to fit the task. Use the `effort` parameter of the `Agent` tool. Do not rely on an inherited or default level.
- Use only `low`, `medium`, and `high`. Never use a higher level.
- Use `low` for mechanical work that has one correct result, such as a search, a read, or a rename.
- Use `medium` for work that needs judgment. Start here when you are not sure.
- Use `high` for work that needs long reasoning, many tool calls, or many self-checks.

### Escalation

When a model does not solve a task, do these steps in order.

1. Give the model a way to verify its work, such as a test, a build, or a script.
2. Raise the effort level one step. Stop at `high`.
3. Move to the next model in the table. Start that model at `medium`.

For code work, if step 3 leads to `claude-fable-5-2` and no `claude-fable-5-2` condition is true, run `gpt-6.2-astra` again at `high` effort with the same verification check.

### `claude-fable-5-2` conditions

For code work, use `claude-fable-5-2` only when one of these conditions is true.

- **Design decision:** The brief must ask the model to make or review a design decision, and no spec, plan, or convention makes that decision. A design decision selects an architecture, a service or module boundary, a data model, or a migration strategy.
- **Failed check:** `gpt-6.2-astra` fails the same verification check two times, and the last attempt used `high` effort.

Send a large task that has a settled design to `gpt-6.2-astra`.

For a design decision, do these steps in order.

1. Ask `claude-fable-5-2` for a written plan. State the scope in the brief, and ask for the simplest design that satisfies the requirements.
2. Delegate the implementation of the plan to `gpt-6.2-astra` or `gpt-6.2-sol`.

### Web reads

- After the first blocked fetch, delegate the read. Do not try other URLs, user agents, or scrapers to get past the block. Require quotes to come from retrieved content.
- For a blocked web page, use `gpt-6.2-sol` in the Codex harness. For X posts, use `grok-4.6` in the Grok harness, not `grok-4.7`.

### Adjudication

- An adjudication is a verdict on a judgment dispute between the orchestrator and a subagent.
- In the Codex harness, use `gpt-6.2-astra` for an adjudication.
- In the Grok harness, use `grok-4.7-build-fast` for an adjudication.

### T3 Code

- Use `delegate_task` only for web reads and adjudication. The provider is `codex` for the Codex harness and `grok` for the Grok harness.
- Use `orchestrator_capabilities` to make sure that the provider offers the model.
- Set the effort level in `target.options`. The option is `reasoningEffort`.
