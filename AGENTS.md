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
- Claude Code sessions follow [model topology](docs/agent/model-topology.md). `CLAUDE.md` loads it automatically.
