import { useState } from "react";

import { trackLandingEvent } from "#/domains/landing/landing-analytics.mod";

const PRE_TAB_INDEX = 0;
const TERMINAL_PANEL = "terminal";
const RECORD_PANEL = "record";
const TERMINAL_WALKTHROUGH_CAPTION =
  "Walkthrough of the planned wrap, snapshot, and undo.";
const RECORD_WALKTHROUGH_CAPTION = "Walkthrough of the planned signed log.";

export function ProposedTerminal() {
  const [panel, setPanel] = useState(TERMINAL_PANEL);
  const isRecord = panel === RECORD_PANEL;
  const captionId = isRecord ? "record-caption" : "terminal-caption";
  const walkthroughCaption = isRecord
    ? RECORD_WALKTHROUGH_CAPTION
    : TERMINAL_WALKTHROUGH_CAPTION;

  const onShowTerminal = (): void => {
    showTerminalPanel(TERMINAL_PANEL, panel, setPanel);
  };

  const onShowRecord = (): void => {
    showTerminalPanel(RECORD_PANEL, panel, setPanel);
  };

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <figure className="border-terminal-border bg-terminal-bg text-terminal-text overflow-hidden rounded-[12px] border">
        <div className="border-terminal-border flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
          <p className="font-geist-mono text-terminal-muted text-[length:0.875rem] leading-[1.57]">
            Illustrative mock, not real output.
          </p>
          <fieldset className="flex gap-1 border-0 p-0">
            <legend className="sr-only">Proposed output</legend>
            <button
              aria-pressed={!isRecord}
              className={terminalTabClass(!isRecord)}
              type="button"
              onClick={onShowTerminal}
            >
              Terminal
            </button>
            <button
              aria-pressed={isRecord}
              className={terminalTabClass(isRecord)}
              type="button"
              onClick={onShowRecord}
            >
              Log
            </button>
          </fieldset>
        </div>
        <figcaption
          className="font-geist-sans text-terminal-muted px-4 pt-3 text-[length:0.875rem] leading-[1.43]"
          id={captionId}
        >
          {walkthroughCaption}
        </figcaption>
        <section
          aria-labelledby={captionId}
          className="landing-focusable-terminal min-h-[12rem] overflow-x-auto p-4"
          tabIndex={PRE_TAB_INDEX}
        >
          <pre className="font-geist-mono text-terminal-text text-[length:0.875rem] leading-[1.57]">
            {isRecord ? (
              <code>
                <span className="text-terminal-signed">run_7f3a</span>
                {
                  "\naction      a risky write\nresult      illustrative mock\nsignature   planned"
                }
              </code>
            ) : (
              <code>
                <span className="text-terminal-muted">
                  $ actalog run -- claude
                </span>
                {"\n"}
                <span className="text-terminal-snapshot">● snapshot</span>
                {"  snap_01  before a risky write\n"}
                <span className="text-terminal-error">✗ agent</span>
                {"     a write that should be undone\n"}
                <span className="text-terminal-muted">
                  $ actalog undo snap_01
                </span>
                {"\n"}
                <span className="text-terminal-accent">↺ rollback</span>
                {"  snap_01\n"}
                <span className="text-terminal-muted">· log</span>
                {"       illustrative mock"}
              </code>
            )}
          </pre>
        </section>
      </figure>
    </div>
  );
}

function showTerminalPanel(
  nextPanel: typeof RECORD_PANEL | typeof TERMINAL_PANEL,
  currentPanel: string,
  setPanel: (panel: typeof RECORD_PANEL | typeof TERMINAL_PANEL) => void,
): void {
  if (nextPanel === currentPanel) {
    return;
  }
  setPanel(nextPanel);
  trackLandingEvent({
    name: "terminal_tab_changed",
    properties: { tab: nextPanel },
  });
}

function terminalTabClass(isSelected: boolean): string {
  if (isSelected) {
    return "landing-focusable landing-terminal-tab-selected inline-flex min-h-6 min-w-6 items-center justify-center border-b-2 border-terminal-accent px-3 font-geist-mono text-[length:0.875rem] leading-[1.57] text-terminal-text underline";
  }
  return "landing-focusable inline-flex min-h-6 min-w-6 items-center justify-center border-b-2 border-transparent px-3 font-geist-mono text-[length:0.875rem] leading-[1.57] text-terminal-muted";
}
