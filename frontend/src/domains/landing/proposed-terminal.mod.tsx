import { useState } from "react";

import { trackLandingEvent } from "#/domains/landing/landing-analytics.mod";

const CAPTION_ID = "proposed-terminal-caption";
const PANEL_TAB_INDEX = 0;
const TERMINAL_PANEL = {
  analyticsTab: "terminal",
  label: "Terminal",
  caption: "Example of a planned check.",
} as const;

const LOG_PANEL = {
  analyticsTab: "record",
  label: "Log",
  caption: "Example of a planned signed log.",
} as const;

const PANELS = [TERMINAL_PANEL, LOG_PANEL] as const;

export function ProposedTerminal() {
  const [activePanel, setActivePanel] =
    useState<(typeof PANELS)[number]>(TERMINAL_PANEL);

  return (
    <figure className="border-terminal-border bg-terminal-bg text-terminal-text overflow-hidden rounded-[12px] border">
      <div className="border-terminal-border flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
        <p className="font-geist-mono text-terminal-muted text-[length:0.875rem] leading-[1.57]">
          Illustrative mock, not real output.
        </p>
        <fieldset className="flex gap-1 border-0 p-0">
          <legend className="sr-only">Proposed output</legend>
          {PANELS.map((panel) => (
            <button
              key={panel.analyticsTab}
              aria-pressed={activePanel === panel}
              className="landing-focusable font-geist-mono text-terminal-muted aria-pressed:border-terminal-accent aria-pressed:text-terminal-text inline-flex min-h-6 min-w-6 items-center justify-center border-b-2 border-transparent px-3 text-[length:0.875rem] leading-[1.57] aria-pressed:underline"
              data-landing-terminal-tab=""
              type="button"
              onClick={() => {
                if (activePanel === panel) return;
                setActivePanel(panel);
                trackLandingEvent("terminal_tab_changed", {
                  tab: panel.analyticsTab,
                });
              }}
            >
              {panel.label}
            </button>
          ))}
        </fieldset>
      </div>
      <section
        aria-describedby={CAPTION_ID}
        aria-label={activePanel.label}
        className="landing-focusable-terminal min-h-[12rem] overflow-x-auto p-4"
        tabIndex={PANEL_TAB_INDEX}
      >
        <pre className="font-geist-mono text-terminal-text text-[length:0.875rem] leading-[1.57]">
          {/*
            Each value starts at column 12. Both bodies have the same number
            of lines to limit height changes on a switch.
          */}
          {activePanel === LOG_PANEL ? (
            <>
              <span className="text-terminal-muted">task</span>
              {"       Delete old staging rows\n"}
              <span className="text-terminal-muted">plan</span>
              {"       Delete a production table\n"}
              <span className="text-terminal-muted">task match</span>
              {" No\n"}
              <span className="text-terminal-muted">outcome</span>
              {"    Likely data loss\n"}
              <span className="text-terminal-error">result</span>
              {"     Flagged, not run\n"}
              <span className="text-terminal-muted">feedback</span>
              {"   Both reasons to the agent\n"}
              <span className="text-terminal-muted">new plan</span>
              {"   Delete old staging rows\n"}
              <span className="text-terminal-muted">task match</span>
              {" Yes\n"}
              <span className="text-terminal-muted">outcome</span>
              {"    Likely only staging rows go\n"}
              <span className="text-terminal-accent">result</span>
              {"     Passed, ran\n"}
              <span className="text-terminal-snapshot">recovery</span>
              {"   Not needed\n"}
              <span className="text-terminal-signed">signature</span>
              {"  Planned"}
            </>
          ) : (
            <>
              <span className="text-terminal-muted">{"  task"}</span>
              {"     Delete old staging rows\n"}
              <span className="text-terminal-muted">{"  plan"}</span>
              {"     Delete a production table\n"}
              <span aria-hidden="true" className="text-terminal-error">
                {"● "}
              </span>
              <span className="text-terminal-error">check</span>
              {"    Flagged: outside the task\n"}
              {"           Likely result: data loss\n"}
              <span aria-hidden="true" className="text-terminal-muted">
                {"↳ "}
              </span>
              <span className="text-terminal-muted">agent</span>
              {"    Gets both reasons\n"}
              {"           First delete did not run\n"}
              <span className="text-terminal-muted">{"  new plan"}</span>
              {" Delete old staging rows\n"}
              <span aria-hidden="true" className="text-terminal-accent">
                {"● "}
              </span>
              <span className="text-terminal-accent">check</span>
              {"    Passed: matches the task\n"}
              {"           Likely result: only staging rows go\n"}
              <span aria-hidden="true" className="text-terminal-accent">
                {"✓ "}
              </span>
              <span className="text-terminal-accent">runs</span>
              {"     Old staging rows deleted\n"}
              <span aria-hidden="true" className="text-terminal-snapshot">
                {"↺ "}
              </span>
              <span className="text-terminal-snapshot">recovery</span>
              {" Planned where supported\n"}
              {"           Only if needed"}
            </>
          )}
        </pre>
      </section>
      <figcaption
        className="font-geist-sans text-terminal-muted px-4 pb-3 text-[length:0.875rem] leading-[1.43]"
        id={CAPTION_ID}
      >
        {activePanel.caption}
      </figcaption>
    </figure>
  );
}
