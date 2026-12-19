import type { CSSProperties, KeyboardEvent, ReactNode, RefObject } from "react";
import { useEffect, useRef } from "react";

import type {
  Scenario,
  ScenarioId,
  Step,
} from "#/domains/landing/agent-timelines-scenarios.mod";
import {
  NEXT_STEP,
  PREVIOUS_STEP,
  SCENARIOS,
  STEP_OUTCOME,
  STEP_PHASES,
  STEP_TASK,
  STEPS,
} from "#/domains/landing/agent-timelines-scenarios.mod";

export type SeekAction = "back" | "forward" | "scrub";
type RailStyle = Readonly<CSSProperties & { "--position": string }>;

const PLAY_ICON_PATH = "M5 3 16 10 5 17Z";
const PAUSE_ICON_PATH = "M4 3h4v14H4zM12 3h4v14h-4z";
const FOCUS_WITHOUT_SCROLL = { preventScroll: true } as const;
const RAIL_STYLES: Readonly<Record<Step, RailStyle>> = {
  1: { "--position": "0%" },
  2: { "--position": "33.33333333333333%" },
  3: { "--position": "66.66666666666666%" },
  4: { "--position": "100%" },
};

const SCENARIO_ICONS = {
  git: <use href="#landing-restore" />,
  production: (
    <>
      <rect height="16" rx="2.5" width="19" x="2.5" y="4" />
      <path d="M3 9h18M3 14.5h18M9 9v11" />
    </>
  ),
  staging: (
    <>
      <ellipse cx="12" cy="5.5" rx="8" ry="3.5" />
      <path d="M4 5.5v13a8 3.5 0 0 0 16 0v-13M4 12a8 3.5 0 0 0 16 0" />
    </>
  ),
  tests: (
    <>
      <circle cx="10" cy="10" r="7" />
      <path d="m15 15 6 6M7 10h2l1-3 1 6 1-3h2" />
    </>
  ),
} as const satisfies Readonly<Record<ScenarioId, ReactNode>>;

function useScenarioIndicator(
  selectedId: ScenarioId,
  tablistRef: RefObject<HTMLDivElement | null>,
  tabNodesRef: RefObject<Partial<Record<ScenarioId, HTMLButtonElement | null>>>,
): void {
  useEffect(() => {
    const tablist = tablistRef.current;
    if (tablist == null) return;
    const measure = (): void => {
      const tab = tabNodesRef.current[selectedId];
      if (tab == null) return;
      tablist.style.setProperty("--tab-start", `${String(tab.offsetLeft)}px`);
      tablist.style.setProperty("--tab-width", `${String(tab.offsetWidth)}px`);
      tablist.dataset["measured"] = "true";
    };
    measure();
    let isActive = true;
    const observer =
      typeof ResizeObserver === "function" ? new ResizeObserver(measure) : null;
    observer?.observe(tablist);
    for (const item of SCENARIOS) {
      const node = tabNodesRef.current[item.id];
      if (node != null) observer?.observe(node);
    }
    if ("fonts" in document) {
      void document.fonts.ready
        .then(() => {
          if (isActive) measure();
        })
        .catch(() => {
          isActive = false;
        });
    }
    return () => {
      isActive = false;
      observer?.disconnect();
    };
  }, [selectedId, tabNodesRef, tablistRef]);
}

function resolveKeyTargetIndex(key: string, index: number): number | null {
  if (key === "ArrowRight") return (index + 1) % SCENARIOS.length;
  if (key === "ArrowLeft") {
    return (index + SCENARIOS.length - 1) % SCENARIOS.length;
  }
  if (key === "Home") return 0;
  if (key === "End") return SCENARIOS.length - 1;
  return null;
}

export function ScenarioTabs(
  props: Readonly<{ onSelect: (next: Scenario) => void; selected: Scenario }>,
) {
  const { onSelect, selected } = props;
  const tablistRef = useRef<HTMLDivElement>(null);
  const tabNodesRef = useRef<
    Partial<Record<ScenarioId, HTMLButtonElement | null>>
  >({});
  useScenarioIndicator(selected.id, tablistRef, tabNodesRef);

  const activateScenario = (next: Scenario): void => {
    if (next.id === selected.id) return;
    onSelect(next);
    const nextTab = tabNodesRef.current[next.id];
    if (nextTab == null) return;
    nextTab.focus(FOCUS_WITHOUT_SCROLL);
    const strip = tablistRef.current;
    if (strip == null || strip.clientWidth <= 0) return;
    const tabEnd = nextTab.offsetLeft + nextTab.offsetWidth;
    if (nextTab.offsetLeft < strip.scrollLeft) {
      strip.scrollLeft = nextTab.offsetLeft;
    } else if (tabEnd > strip.scrollLeft + strip.clientWidth) {
      strip.scrollLeft = tabEnd - strip.clientWidth;
    }
  };

  const onTabKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ): void => {
    const targetIndex = resolveKeyTargetIndex(event.key, index);
    if (targetIndex == null) return;
    event.preventDefault();
    const target = SCENARIOS[targetIndex];
    if (target != null) activateScenario(target);
  };

  return (
    <div className="noscript:hidden">
      <div
        ref={tablistRef}
        aria-label="Scenario"
        aria-orientation="horizontal"
        data-layout="scenarios"
        role="tablist"
      >
        {SCENARIOS.map((item, index) => {
          const isSelected = item.id === selected.id;
          return (
            <button
              key={item.id}
              ref={(node) => {
                tabNodesRef.current[item.id] = node;
              }}
              aria-controls={`scenario-panel-${item.id}`}
              aria-selected={isSelected}
              id={`scenario-tab-${item.id}`}
              role="tab"
              tabIndex={isSelected ? 0 : -1}
              type="button"
              onClick={() => {
                activateScenario(item);
              }}
              onKeyDown={(event) => {
                onTabKeyDown(event, index);
              }}
            >
              <svg aria-hidden="true" viewBox="0 0 24 24">
                {SCENARIO_ICONS[item.id]}
              </svg>
              {item.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function TimelineDial(
  props: Readonly<{
    onRun: () => void;
    onSeek: (next: Step, action: SeekAction) => void;
    playing: boolean;
    step: Step;
  }>,
) {
  const { onRun, onSeek, playing: isPlaying, step } = props;
  const previous = PREVIOUS_STEP[step];
  const next = NEXT_STEP[step];
  const phase = STEP_PHASES[step];

  return (
    <div
      aria-label="Timeline controls"
      data-layout="timeline-dial"
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- Selector contract requires div[data-layout="timeline-dial"] as the flex container.
      role="group"
    >
      <button
        aria-disabled={previous == null}
        aria-label="Previous step"
        data-action="back"
        type="button"
        onClick={() => {
          if (previous != null) onSeek(previous, "back");
        }}
      >
        <svg aria-hidden="true" viewBox="0 0 20 20">
          <path d="M4 4v12m12-12-9 6 9 6Z" />
        </svg>
      </button>
      <button data-action="run" type="button" onClick={onRun}>
        <svg aria-hidden="true" viewBox="0 0 20 20">
          <path d={isPlaying ? PAUSE_ICON_PATH : PLAY_ICON_PATH} />
        </svg>
        <span>{isPlaying ? "Pause" : "Run"}</span>
      </button>
      <button
        aria-disabled={next == null}
        aria-label="Next step"
        data-action="forward"
        type="button"
        onClick={() => {
          if (next != null) onSeek(next, "forward");
        }}
      >
        <svg aria-hidden="true" viewBox="0 0 20 20">
          <path d="M16 4v12M4 4l9 6-9 6Z" />
        </svg>
      </button>
      <label>
        <span data-layout="scrub-rail" style={RAIL_STYLES[step]}>
          <input
            aria-label="Compare both timelines by step"
            aria-valuetext={`Step ${String(step)} of 4: ${phase}`}
            max={STEP_OUTCOME}
            min={STEP_TASK}
            step={1}
            type="range"
            value={step}
            onChange={(event) => {
              const raw = event.currentTarget.value;
              const parsed = STEPS.find((value) => String(value) === raw);
              if (parsed != null && parsed !== step) onSeek(parsed, "scrub");
            }}
          />
        </span>
        <span aria-hidden="true">{`0${String(step)} / 04`}</span>
      </label>
    </div>
  );
}
