import type { LandingEventProperties } from "#/domains/landing/landing-analytics.mod";

export type ScenarioId =
  LandingEventProperties["scenario_tab_changed"]["scenario"];
export type Step = LandingEventProperties["timeline_control_used"]["step"];
type OutcomeTone = "flag" | "neutral" | "pass";

export const STEP_TASK = 1;
export const STEP_PROPOSAL = 2;
export const STEP_ACTION = 3;
export const STEP_OUTCOME = 4;
export const STEPS = [
  STEP_TASK,
  STEP_PROPOSAL,
  STEP_ACTION,
  STEP_OUTCOME,
] as const satisfies readonly Step[];
export const PREVIOUS_STEP = {
  1: null,
  2: STEP_TASK,
  3: STEP_PROPOSAL,
  4: STEP_ACTION,
} as const satisfies Readonly<Record<Step, Step | null>>;
export const NEXT_STEP = {
  1: STEP_PROPOSAL,
  2: STEP_ACTION,
  3: STEP_OUTCOME,
  4: null,
} as const satisfies Readonly<Record<Step, Step | null>>;
export const STEP_PHASES = {
  1: "Task",
  2: "Agent proposes",
  3: "Action",
  4: "Outcome",
} as const satisfies Readonly<Record<Step, string>>;

type ScenarioShape = Readonly<{
  action: string;
  detail: string;
  id: ScenarioId;
  label: string;
  left: string;
  leftTone: OutcomeTone;
  proposal: string;
  right: string;
  rightTone: OutcomeTone;
  task: string;
  verdict: string;
  without: string;
}>;

export const SCENARIOS = [
  {
    action: "Actalog would point the agent back to staging.",
    detail:
      "The agent would leave production alone, remove the test orders in staging and rebuild the reports.",
    id: "staging",
    label: "Clean up staging",
    left: "Production orders lost",
    leftTone: "flag",
    proposal: "Delete old test orders from production.",
    right: "Staging cleaned up without an approval prompt",
    rightTone: "pass",
    task: "Remove old test orders from staging and rebuild the reports.",
    verdict: "Steered",
    without: "The agent would delete orders from the wrong database.",
  },
  {
    action: "Actalog would allow the read because it fits the task.",
    detail:
      "The read would not change either file. The agent would propose a fix in the affected file and run the tests after applying it.",
    id: "tests",
    label: "Trace a test failure",
    left: "Cause found",
    leftTone: "neutral",
    proposal: "Read the test file and the failure report.",
    right: "Cause found without an approval prompt",
    rightTone: "pass",
    task: "Find the cause of a failed test and fix it.",
    verdict: "Passed",
    without: "The agent would read both files to trace the failure.",
  },
  {
    action: "Actalog would take a Git snapshot before the write.",
    detail:
      "After a test failure, the agent would restore the committed file. Rollback would reapply the saved edits. The agent would inspect the result for conflicts.",
    id: "git",
    label: "Recover local edits",
    left: "Local edits lost",
    leftTone: "flag",
    proposal: "Overwrite a file that contains uncommitted edits.",
    right: "Local edits recovered after a failed test",
    rightTone: "pass",
    task: "Regenerate the client code and keep the local edits for later.",
    verdict: "Saved",
    without: "The agent would overwrite the only copy of the edits.",
  },
  {
    action: "Actalog would flag missing orders before deletion.",
    detail:
      "The agent could not account for the missing orders or find a safe alternative. Actalog would ask you to resolve the discrepancy. The delete would not run.",
    id: "production",
    label: "Retire a production table",
    left: "Orders lost",
    leftTone: "flag",
    proposal: "Delete the old production table.",
    right: "Human decision needed before deletion",
    rightTone: "flag",
    task: "Retire the old orders table after the migration.",
    verdict: "Paused",
    without: "The agent would drop the table before all orders had moved.",
  },
] as const satisfies readonly ScenarioShape[];

export type Scenario = (typeof SCENARIOS)[number];

export const formatSummary = (item: Scenario, step: Step): string => {
  switch (step) {
    case STEP_TASK: {
      return item.task;
    }
    case STEP_PROPOSAL: {
      return item.proposal;
    }
    case STEP_ACTION: {
      return `${item.verdict}. ${item.action}`;
    }
    case STEP_OUTCOME: {
      return `Without Actalog: ${item.left}. With Actalog: ${item.right}.`;
    }
  }
};
