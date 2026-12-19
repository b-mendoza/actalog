import { useCallback, useEffect, useState } from "react";

import type { SeekAction } from "#/domains/landing/agent-timelines-controls.mod";
import {
  ScenarioTabs,
  TimelineDial,
} from "#/domains/landing/agent-timelines-controls.mod";
import type {
  Scenario,
  ScenarioId,
  Step,
} from "#/domains/landing/agent-timelines-scenarios.mod";
import {
  formatSummary,
  NEXT_STEP,
  SCENARIOS,
  STEP_ACTION,
  STEP_OUTCOME,
  STEP_PROPOSAL,
  STEP_TASK,
} from "#/domains/landing/agent-timelines-scenarios.mod";
import { trackLandingEvent } from "#/domains/landing/landing-analytics.mod";

const PLAYBACK_INTERVAL_MS = 1450;
const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

type TimelineState = Readonly<{
  announcementKey: number;
  announcementText: string;
  isLogOpen: boolean;
  isPlaying: boolean;
  scenario: Scenario;
  step: Step;
}>;

const INITIAL_STATE: TimelineState = {
  announcementKey: 0,
  announcementText: "",
  isLogOpen: false,
  isPlaying: false,
  scenario: SCENARIOS[0],
  step: STEP_OUTCOME,
};

const isReducedMotionPreferred = (): boolean =>
  typeof matchMedia === "function" && matchMedia(REDUCED_MOTION_QUERY).matches;

function useReducedMotionPreference(onReduceEnabled: () => void): void {
  useEffect(() => {
    if (typeof matchMedia !== "function") return;
    const query = matchMedia(REDUCED_MOTION_QUERY);
    const onChange = (event: MediaQueryListEvent): void => {
      if (typeof event.matches === "boolean" ? event.matches : query.matches) {
        onReduceEnabled();
      }
    };
    query.addEventListener("change", onChange);
    return () => {
      query.removeEventListener("change", onChange);
    };
  }, [onReduceEnabled]);
}

function useTimelinePlayback(
  playback: Readonly<{
    isPlaying: boolean;
    scenarioId: ScenarioId;
    step: Step;
  }>,
  onAdvance: (expectedScenarioId: ScenarioId, expectedStep: Step) => void,
): void {
  const { isPlaying, scenarioId, step } = playback;
  useEffect(() => {
    if (!isPlaying || step >= STEP_OUTCOME) return;
    const timeoutId = setTimeout(() => {
      onAdvance(scenarioId, step);
    }, PLAYBACK_INTERVAL_MS);
    return () => {
      clearTimeout(timeoutId);
    };
  }, [isPlaying, onAdvance, scenarioId, step]);
}

function readTrackView(side: "with" | "without", scenario: Scenario) {
  if (side === "with") {
    return {
      cx: "18",
      d: "M18 15v-3c0-5-12-1-12-9M18 3v3",
      eventNode: (
        <span>
          <b>{scenario.verdict}</b> <span>{scenario.action}</span>
        </span>
      ),
      iconHref:
        scenario.rightTone === "flag" ? "#landing-alert" : "#landing-ok",
      id: "timeline-track-with",
      label: (
        <span>
          With Actalog <small>(planned)</small>
        </span>
      ),
      outcome: scenario.right,
      tone: scenario.rightTone,
    };
  }
  return {
    cx: "6",
    d: "M6 15v-3c0-5 12-1 12-9M6 3v3",
    eventNode: <span>{scenario.without}</span>,
    iconHref: scenario.leftTone === "flag" ? "#landing-alert" : "#landing-ok",
    id: "timeline-track-without",
    label: "Without Actalog",
    outcome: scenario.left,
    tone: scenario.leftTone,
  };
}

const currentAttribute = (isPlaying: boolean, step: Step, target: Step) =>
  isPlaying && step === target ? "true" : undefined;

const futureAttribute = (step: Step, target: Step) =>
  step < target ? "true" : undefined;

function TimelineTrack(
  props: Readonly<{
    playing: boolean;
    scenario: Scenario;
    side: "with" | "without";
    step: Step;
  }>,
) {
  const { playing: isPlaying, scenario, side, step } = props;
  const view = readTrackView(side, scenario);
  return (
    <section aria-labelledby={view.id} data-layout="timeline-track">
      <h2 id={view.id}>
        <svg aria-hidden="true" viewBox="0 0 24 24">
          <circle cx={view.cx} cy="18" r="3" />
          <path d={view.d} />
        </svg>
        {view.label}
      </h2>
      <p
        aria-hidden={futureAttribute(step, STEP_ACTION)}
        data-current={currentAttribute(isPlaying, step, STEP_ACTION)}
        data-layout="timeline-event"
        data-step="3"
      >
        {view.eventNode}
      </p>
      <p
        aria-hidden={futureAttribute(step, STEP_OUTCOME)}
        data-current={currentAttribute(isPlaying, step, STEP_OUTCOME)}
        data-layout="timeline-outcome"
        data-step="4"
        data-tone={view.tone}
      >
        <svg aria-hidden="true" viewBox="0 0 24 24">
          <use href={view.iconHref} />
        </svg>
        <span>{view.outcome}</span>
      </p>
    </section>
  );
}

function PlannedLog(
  props: Readonly<{
    onToggle: (isOpen: boolean) => void;
    open: boolean;
    scenario: Scenario;
  }>,
) {
  const { onToggle, open: isOpen, scenario } = props;
  return (
    <div data-layout="timeline-log">
      <p id="example">
        <svg aria-hidden="true" viewBox="0 0 24 24">
          <use href="#landing-alert" />
        </svg>
        Illustrative example of planned behavior. No commands run.
      </p>
      <details
        open={isOpen}
        onToggle={(event) => {
          const details = event.currentTarget;
          if (!details.isConnected || details.open === isOpen) return;
          onToggle(details.open);
        }}
      >
        <summary>
          <svg aria-hidden="true" viewBox="0 0 24 24">
            <use href="#landing-lock" />
          </svg>
          Planned signed log
        </summary>
        <dl>
          <dt>Task</dt>
          <dd>{scenario.task}</dd>
          <dt>Agent proposes</dt>
          <dd>{scenario.proposal}</dd>
          <dt>{scenario.verdict}</dt>
          <dd>{scenario.action}</dd>
          <dt>Result</dt>
          <dd>{scenario.detail}</dd>
          <dt>Signature</dt>
          <dd>planned</dd>
        </dl>
      </details>
    </div>
  );
}

const OPEN_LOG_OPTIONS = { isLogOpen: true } as const;

const settleStep = (
  current: TimelineState,
  step: Step,
  options?: Readonly<{ isLogOpen?: boolean; scenario?: Scenario }>,
): TimelineState => {
  const nextScenario = options?.scenario ?? current.scenario;
  return {
    announcementKey: current.announcementKey + 1,
    announcementText: formatSummary(nextScenario, step),
    isLogOpen:
      options?.isLogOpen ?? (step === STEP_OUTCOME && current.isLogOpen),
    isPlaying: false,
    scenario: nextScenario,
    step,
  };
};

function advanceTimelineState(
  current: TimelineState,
  expectedScenarioId: ScenarioId,
  expectedStep: Step,
): TimelineState {
  if (
    !current.isPlaying ||
    current.scenario.id !== expectedScenarioId ||
    current.step !== expectedStep
  ) {
    return current;
  }
  const nextStep = NEXT_STEP[current.step];
  if (nextStep == null) return { ...current, isPlaying: false };
  return nextStep === STEP_OUTCOME
    ? settleStep(current, STEP_OUTCOME)
    : { ...current, announcementText: "", isPlaying: true, step: nextStep };
}

export function AgentTimelines() {
  const [state, setState] = useState<TimelineState>(INITIAL_STATE);
  const {
    announcementKey,
    announcementText,
    isLogOpen,
    isPlaying,
    scenario,
    step,
  } = state;

  const advanceStep = useCallback(
    (expectedScenarioId: ScenarioId, expectedStep: Step): void => {
      setState((current) =>
        advanceTimelineState(current, expectedScenarioId, expectedStep),
      );
    },
    [],
  );

  const handleReducedMotionEnabled = useCallback((): void => {
    setState((current) =>
      !current.isPlaying && current.step === STEP_OUTCOME
        ? current
        : settleStep(current, STEP_OUTCOME),
    );
  }, []);

  useTimelinePlayback(
    { isPlaying, scenarioId: scenario.id, step },
    advanceStep,
  );
  useReducedMotionPreference(handleReducedMotionEnabled);

  const handleSelectScenario = (next: Scenario): void => {
    if (next.id === scenario.id) return;
    const nextStep = isReducedMotionPreferred() ? STEP_OUTCOME : STEP_PROPOSAL;
    setState((current) =>
      settleStep(current, nextStep, { isLogOpen: false, scenario: next }),
    );
    trackLandingEvent("scenario_tab_changed", { scenario: next.id });
  };

  const handleSeek = (nextStep: Step, action: SeekAction): void => {
    if (nextStep === step) return;
    setState((current) => settleStep(current, nextStep));
    trackLandingEvent("timeline_control_used", {
      action,
      scenario: scenario.id,
      step: nextStep,
    });
  };

  const handleRun = (): void => {
    if (isPlaying) {
      setState((current) => ({ ...current, isPlaying: false }));
      trackLandingEvent("timeline_control_used", {
        action: "pause",
        scenario: scenario.id,
        step,
      });
      return;
    }
    if (isReducedMotionPreferred()) {
      setState((current) => settleStep(current, STEP_OUTCOME));
      trackLandingEvent("timeline_control_used", {
        action: "run",
        scenario: scenario.id,
        step: STEP_OUTCOME,
      });
      return;
    }
    const nextStep = step === STEP_OUTCOME ? STEP_TASK : step;
    setState((current) => ({
      ...current,
      announcementText: "",
      isLogOpen: false,
      isPlaying: true,
      step: nextStep,
    }));
    trackLandingEvent("timeline_control_used", {
      action: "run",
      scenario: scenario.id,
      step: nextStep,
    });
  };

  const handleLogToggle = (isNextOpen: boolean): void => {
    if (isNextOpen === isLogOpen) return;
    if (isNextOpen) {
      setState((current) =>
        settleStep(current, STEP_OUTCOME, OPEN_LOG_OPTIONS),
      );
      trackLandingEvent("planned_log_opened", { scenario: scenario.id });
      return;
    }
    setState((current) => ({ ...current, isLogOpen: false }));
  };

  return (
    <figure
      aria-describedby="example"
      aria-label="Two timelines"
      className="landing-shell"
      data-landing-section="timelines"
      data-layout="timelines"
      id="comparison"
    >
      <ScenarioTabs selected={scenario} onSelect={handleSelectScenario} />
      {SCENARIOS.map((item) => {
        const isSelected = item.id === scenario.id;
        return (
          <div
            key={item.id}
            aria-labelledby={`scenario-tab-${item.id}`}
            hidden={!isSelected}
            id={`scenario-panel-${item.id}`}
            role="tabpanel"
            // eslint-disable-next-line jsx-a11y-x/no-noninteractive-tabindex -- Active tabpanel starts with noninteractive content and must be focusable per WAI-ARIA tabs pattern.
            tabIndex={isSelected ? 0 : undefined}
          >
            {isSelected ? (
              <>
                <p className="text-actalog-text-secondary text-landing-control mb-2 hidden font-medium noscript:block">
                  {item.label}
                </p>
                <div
                  data-layout="timeline-card"
                  data-playing={isPlaying ? "true" : undefined}
                >
                  <div data-layout="timeline-brief">
                    <dl>
                      <dt>Task</dt>
                      <dd>{item.task}</dd>
                      <dt>Agent proposes</dt>
                      <dd
                        aria-hidden={futureAttribute(step, STEP_PROPOSAL)}
                        data-current={currentAttribute(
                          isPlaying,
                          step,
                          STEP_PROPOSAL,
                        )}
                        data-step="2"
                      >
                        <span>{item.proposal}</span>
                      </dd>
                    </dl>
                    <div className="noscript:hidden">
                      <TimelineDial
                        playing={isPlaying}
                        step={step}
                        onRun={handleRun}
                        onSeek={handleSeek}
                      />
                    </div>
                  </div>
                  <div data-layout="timelines-pair">
                    <TimelineTrack
                      playing={isPlaying}
                      scenario={item}
                      side="without"
                      step={step}
                    />
                    <TimelineTrack
                      playing={isPlaying}
                      scenario={item}
                      side="with"
                      step={step}
                    />
                  </div>
                </div>
                <PlannedLog
                  open={isLogOpen}
                  scenario={item}
                  onToggle={handleLogToggle}
                />
              </>
            ) : null}
          </div>
        );
      })}
      <output className="sr-only">
        {announcementText === "" ? null : (
          <span key={announcementKey}>{announcementText}</span>
        )}
      </output>
    </figure>
  );
}
