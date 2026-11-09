# Refactoring Recommendation - ACT-6 Task 1: Survey all integration surfaces, starting with Grok Bot

## Verdict

No refactoring needed.

The brief, execution plan, and test specification match ACT-6 Task 1. The planned outputs are evidence records and disposable probes. They do not require a change to an existing service. No existing probe code was supplied for cleanup.

Task 1 TC1 and TC2 in `docs/ACT-6-task-1-decisions.md` revise the survey scope. TC1 resolves the earlier webhook traffic blocker through a narrow probe exception. Product SEC-1 stays unchanged. TC2 limits deep probes C01-C12, where relevant, to Grok Bot first and then Claude Code. Neither decision requires refactoring. The user approved the Jira playbook for Linear. This review makes no platform calls.

The execution plan's file-level strategy keeps probe code, isolated settings, and runtime files under `/tmp/actalog-ACT-6-task-1/<run-id>/`. Keep retained evidence separate from disposable files. This separation permits cleanup without deleting the observations needed for review.

References fetched: none. The verdict follows the selected-task scope and inspected local files. No external refactoring definition or named move is needed to decide it. Vendor URLs in the input artifacts remain execution leads, not retrieved evidence.

## Before Implementation

None. No production cleanup is a prerequisite for this survey.

Inspection of `cli/main.go` confirms that startup without arguments calls `run`, creates telemetry clients, and starts HTTP. `cli/internal/config/config.go` validates the existing service environment. Use standalone disposable probe entry points with explicit arguments or config files. Do not start or refactor the service to obtain a local probe runtime.

`cli/go.mod` and `frontend/package.json` describe the existing service dependencies. They do not establish which libraries are available on each probe host. At execution, inspect that host's installed tools and dependencies before writing protocol code. Follow the plan's library-selection checks. Record the reason if a minimal disposable fixture is necessary. Add no repository dependency or environment reader.

## During Implementation

None is required. New scratch probes are survey work, not a reason to refactor production code.

Keep each product's native schemas, typed fixtures, procedures, and observations in its planned evidence directory. Preserve native fields separately from proposed Actalog fields. Keep test calls and typed payload construction explicit at each call site. Limit reusable probe code to the transport and file mechanics already permitted by the plan. No shared adapter framework is needed for this task.

Keep all 13 rows. Run deep probes C01-C12, where relevant, only on Grok Bot first and then Claude Code. Use an official-source desk survey for the other 11 rows. Record product identity, documented events and fields, local integration, feedback, coverage, privacy, and proxy need. Include source URLs, retrieval dates, documented versions, and gaps. Mark unobserved behavior "not observed". Keep documented support separate from observed behavior.

Before an extra probe on a later surface, record a named shared-contract risk, an evidence goal, and a stop condition. Apply the other approval and traffic limits. Do not turn that focused probe into a full case suite. Tasks 12-19 must collect fresh native evidence.

If a probe change becomes necessary, rerun its focused behavior checks before using the new output. Retain the invocation, result, and limits. Remove run-owned executable files and temporary configuration only after evidence review and cleanup checks. Keep redacted evidence and the planning artifacts.

## Out of Scope

- Refactoring `cli/` or `frontend/`, including startup, telemetry, configuration, recovery code, and existing service tests. Observed production cleanup does not become Task 1 work.
- Building a production adapter, relay, MCP server, proxy, shared integration framework, permanent installer, or launch wrapper. Disposable local MCP and relay fixtures remain probes only. Record later ACT-61 needs without building them.
- Correcting conflicting product or design guidance here. Apply Decisions Log iterations 1 and 2 carried by the brief. Iteration 2 takes precedence over iteration 1 and conflicting product docs. Task 2 owns the narrow product correction. Task 11 owns final design and architecture alignment and the v1 contract.
- Adding judging, evaluation, validation, semantic task assignment, hold/resume, rewrite, or an approval UI. ACT-8 owns judging and related work. Supported blocking concerns one pending event. Actalog failures must permit progress and report gaps.
- Changing real harness settings, Bots, shared-computer settings, accounts, or data without the exact execution-time approval specified in the inputs. Cross-Bot and real lifecycle probes retain their separate approval gates. Real prompt, command, and file content retain separate opt-ins.
- Sending off-machine Actalog traffic outside the narrow Task 1 TC1 exception. That exception permits one user-approved test routine on the user's Bot. Issue a synthetic task ID before the Bot runs and use synthetic input. Send only from the user's machine to the approved xAI routine webhook URL. Use a fixed approved call count. Obtain separate execution-time approvals for the exact routine, synthetic payload and task ID, call count, and cleanup before the call. Bot setup approval alone does not approve it. Remove the temporary setup and retain cleanup evidence. Product SEC-1 stays unchanged. Send nothing to Actalog servers. No other off-machine Actalog traffic is permitted.
- Making purchases, sending emails, performing real-world actions, or running destructive commands against real projects or accounts. Use synthetic scratch actions.
- Retaining survey evidence in `docs/ACT-6-task-1-survey/` or transferring it off its probe machine without separate explicit approval. Default evidence stays in the local temporary root. OS cleanup can remove it.
- Changing service manifests, environment schemas, root MCP settings, skills, tracker state, or another task's artifacts. Staging and commits are not authorized.

## Impact on Existing Tests

No existing service test needs a change. This recommendation changes Markdown only. No service lint, service test suite, vendor check, or disposable probe ran during this review.

During execution, use the test specification's G1-G9 checks for the disposable probes. Preserve independent action traces, fail-open progress and loss evidence, explicit session/task binding, redaction checks, and cleanup comparisons. Run macOS and Linux checks separately. Use actual peer credentials for UID evidence. Label synthetic lifecycle and transport results as local simulations.

Apply the TC2 checks to the two deep-probe rows and the 11 desk-survey rows. Check the 13-row count, source fields, "not observed" labels, and any extra-probe gates. Do not create deep case suites for desk-survey rows. Their sources cannot replace fresh native evidence in Tasks 12-19.

Keep the TC1 real vendor check separate from local simulations. Check approvals, destination, payload, and count before sending. Reject redirects to another destination and retries beyond the approved count. Stop on a scope mismatch or possible real action. Retain independent delivery evidence and cleanup evidence. A successful HTTP response alone does not prove Bot delivery. This evidence proves trigger delivery only. It does not prove coverage of later actions.

Keep cooperative Grok Bot reports and deliberately skipped actions distinct. Skipped calls remain invisible to Actalog. Fixture results cannot prove native Claude Code events, Bot identity, vendor routine delivery, or complete coverage. Keep missing evidence and blocked acceptance checks visible. No passing scratch test clears a user approval gate or proves Task 1 complete.

## Blockers / Ambiguities

None prevents this refactoring recommendation.

Execution gates remain in force. Real harness and Bot setup await the specified approvals. Unknown product identity, missing access, unavailable OS environments, and unproved native linkage remain evidence gaps. Leave unproved CLI linkage unbound.

TC1 resolves the earlier routine-webhook traffic conflict. Separate execution-time approvals for the exact routine, synthetic payload and task ID, fixed call count, and cleanup remain pending. This review grants no probe approval and ran no vendor check. Missing required delivery or cleanup evidence prevents Task 1 completion. Task 1 can complete after all required evidence checks pass.

Missing proof of a complete Claude Code path or the approved cooperative Grok Bot path remains a release blocker. These limits do not justify production refactoring or a broader survey scope.
