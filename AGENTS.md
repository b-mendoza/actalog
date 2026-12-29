# Agent guide for Actalog

Actalog aims to validate agent actions before execution, record what happened and support recovery.

## Where to start

| When                                      | Read                                                                                                                                                                                                              |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Product scope                             | [Product decisions](docs/product-decisions.md)                                                                                                                                                                    |
| Product terms                             | [Glossary](GLOSSARY.md)                                                                                                                                                                                           |
| Planned behavior                          | [Design](docs/design.md)                                                                                                                                                                                          |
| Current architecture                      | [Architecture](docs/architecture.md). Check the code and report stale references.                                                                                                                                 |
| Any code edit                             | [Shared conventions](docs/conventions.md) and [code design](docs/agent/code-design.md). Report conflicts instead of copying them.                                                                                 |
| CLI edit                                  | [CLI guide](cli/AGENTS.md) and [Go conventions](cli/docs/conventions.md)                                                                                                                                          |
| Frontend edit                             | [Frontend guide](frontend/AGENTS.md) and [frontend conventions](frontend/docs/conventions.md)                                                                                                                     |
| Task scope                                | [Workflow](docs/agent/workflow.md)                                                                                                                                                                                |
| Tests                                     | [Testing](docs/agent/testing.md)                                                                                                                                                                                  |
| Review                                    | [Review](docs/agent/workflow.md#review), [review routes and required tests](.cursor/BUGBOT.md) and the affected service’s conventions                                                                             |
| Verification                              | [Verification](docs/agent/verification.md)                                                                                                                                                                        |
| Pull request                              | [Template](.github/pull_request_template.md) and [evidence instructions](docs/conventions.md#pull-request-evidence). Read all template comments before checks or evidence capture. Remove them before publishing. |
| Changing a limit or architecture decision | [Shared requirements](docs/nfr/requirements.md), [decisions](docs/adr/) and the affected service’s records                                                                                                        |
| Editing documentation                     | [Documentation maintenance](docs/agent/workflow.md#documentation-maintenance)                                                                                                                                     |

## Documentation map

- `docs/`: Short-lived references and conventions, updated often.
- `docs/agent/`: Long-lived practices. No paths or links except links to other guides in the same directory.
- `docs/adr/`: Development decisions made to meet non-functional requirements.
- `docs/nfr/`: Constraints and goals the system must meet.
- Root files cover all services. Each service owns its guide, language rules, conventions, idiomatic patterns, `docs/adr/` and `docs/nfr/`.

## Hard rules

- Project guides take precedence over skills. Code determines current behavior. Product decisions take precedence over design for scope.
- Run the affected service’s lint after substantive changes and its tests before a commit. Complete [verification](docs/agent/verification.md) before reporting completion. Escalate unresolved correctness doubts. Do not claim success while doubts remain.
- Commit, push, open pull requests or create issues only on request, except for [verification issues](docs/agent/verification.md#verification-issues). Use the [issue title form](docs/conventions.md#issue-titles). Stage only task paths.
- For defects or gaps in skills with `source` equal to `b-mendoza/agent-skills` in [the skill lock](skills-lock.json), use `reporting-skill-issues` instead. Do not file here. Keep the skill’s approval step.
- Update branches with `git rebase`, not merge commits. After a rebase, use `git push --force-with-lease` only on your own branch.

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

- When the harness does not offer `claude-haiku-5-5`, use `gemini-4-neon` at `low` effort.
- `CLAUDE_CODE_SUBAGENT_MODEL` sets the default to `gpt-6.3-astra[1m]`. A model in the agent definition overrides the default. A `model` argument overrides the definition.
- Do not use `fork`. For `Explore`, set `model` to `haiku`. Do not use `Plan`. When you omit `model`, `Plan` inherits the orchestrator model, and `model` has no alias for `gpt-6.3-astra`. Give planning work to a definition with no model, such as `general-purpose`.
- Omit `reasoningEffort` for Antigravity because it rejects that option. Tell each `gemini-4-neon` child in the brief to do the task itself and to start no subagent. The orchestrator selects the model and effort level for each child task. Treat an `executedModel` value that appends the level, such as `gemini-4-neon-medium`, as the requested model at that level, not a different model.

### Effort and escalation

Set `effort` for each `Agent` child task and `thought_level` in `target.options` for each `gemini-4-neon` child task. Do not inherit a level or use a default. Use only these levels:

- `low`: Mechanical work with one correct result, such as a search, a read, or a rename.
- `medium`: Work that needs judgment. Start here when you are not sure.
- `high`: Work that needs long reasoning, many tool calls, or many self-checks.

When a model does not solve a task, follow these steps in order:

1. Give the model a way to verify its work, such as a test, a build, or a script.
2. Raise the effort level one step. Stop at `high`.
3. Move to the next model in the table at `medium`.

When you ask `gpt-6.3-astra` for a plan, state the scope in the brief. Ask for a complete written plan with the simplest design that satisfies the requirements, also for a long-horizon task. Send a plan back to `gpt-6.3-astra` when it leaves a gap or a decision to the implementer. A design decision selects an architecture, a service or module boundary, a data model, or a migration strategy. Approve a plan when it leaves no gap and passes each required review. Then select a model for each task of the plan by the table.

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
- **Adjudication:** For a verdict on a judgment dispute between the orchestrator and a subagent, use `gpt-6.2-astra` in Codex or `grok-4.7` with `fast` set to `"true"` in Grok.
