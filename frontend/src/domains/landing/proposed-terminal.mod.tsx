import { createSignal, createUniqueId, For } from "solid-js";

import { trackLandingEvent } from "#/domains/landing/landing-analytics.mod";

const PANEL_TAB_INDEX = 0;
// Each value starts at column 12. Both bodies have the same number
// of lines to limit height changes on a switch.
const PANELS = [
  {
    analyticsTab: "terminal",
    label: "Terminal",
    caption: "Example of a planned check.",
    output: () => (
      <>
        <span class="text-terminal-muted">{"  task"}</span>
        {"     Delete old staging rows\n"}
        <span class="text-terminal-muted">{"  plan"}</span>
        {"     Delete a production table\n"}
        <span aria-hidden="true" class="text-terminal-error">
          {"● "}
        </span>
        <span class="text-terminal-error">check</span>
        {"    Flagged: outside the task\n"}
        {"           Likely result: data loss\n"}
        <span aria-hidden="true" class="text-terminal-muted">
          {"↳ "}
        </span>
        <span class="text-terminal-muted">agent</span>
        {"    Gets both reasons\n"}
        {"           First delete did not run\n"}
        <span class="text-terminal-muted">{"  new plan"}</span>
        {" Delete old staging rows\n"}
        <span aria-hidden="true" class="text-terminal-accent">
          {"● "}
        </span>
        <span class="text-terminal-accent">check</span>
        {"    Passed: matches the task\n"}
        {"           Likely result: only staging rows go\n"}
        <span aria-hidden="true" class="text-terminal-accent">
          {"✓ "}
        </span>
        <span class="text-terminal-accent">runs</span>
        {"     Old staging rows deleted\n"}
        <span aria-hidden="true" class="text-terminal-snapshot">
          {"↺ "}
        </span>
        <span class="text-terminal-snapshot">recovery</span>
        {" Planned where supported\n"}
        {"           Only if needed"}
      </>
    ),
  },
  {
    analyticsTab: "record",
    label: "Log",
    caption: "Example of a planned signed log.",
    output: () => (
      <>
        <span class="text-terminal-muted">task</span>
        {"       Delete old staging rows\n"}
        <span class="text-terminal-muted">plan</span>
        {"       Delete a production table\n"}
        <span class="text-terminal-muted">task match</span>
        {" No\n"}
        <span class="text-terminal-muted">outcome</span>
        {"    Likely data loss\n"}
        <span class="text-terminal-error">result</span>
        {"     Flagged, not run\n"}
        <span class="text-terminal-muted">feedback</span>
        {"   Both reasons to the agent\n"}
        <span class="text-terminal-muted">new plan</span>
        {"   Delete old staging rows\n"}
        <span class="text-terminal-muted">task match</span>
        {" Yes\n"}
        <span class="text-terminal-muted">outcome</span>
        {"    Likely only staging rows go\n"}
        <span class="text-terminal-accent">result</span>
        {"     Passed, ran\n"}
        <span class="text-terminal-snapshot">recovery</span>
        {"   Not needed\n"}
        <span class="text-terminal-signed">signature</span>
        {"  Planned"}
      </>
    ),
  },
] as const;

export function ProposedTerminal() {
  const [activePanel, setActivePanel] = createSignal<(typeof PANELS)[number]>(
    PANELS[0],
  );
  const captionId = createUniqueId();

  return (
    <figure
      aria-labelledby={captionId}
      class="border-terminal-border bg-terminal-bg text-terminal-text overflow-hidden rounded-[12px] border"
    >
      <div class="border-terminal-border flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
        <p class="font-geist-mono text-terminal-muted text-[length:0.875rem] leading-[1.57]">
          Illustrative mock, not real output.
        </p>
        <fieldset class="flex gap-1 border-0 p-0">
          <legend class="sr-only">Proposed output</legend>
          <For each={PANELS}>
            {(panel) => (
              <button
                aria-pressed={activePanel() === panel ? "true" : "false"}
                class="landing-focusable font-geist-mono text-terminal-muted aria-pressed:border-terminal-accent aria-pressed:text-terminal-text inline-flex min-h-6 min-w-6 items-center justify-center border-b-2 border-transparent px-3 text-[length:0.875rem] leading-[1.57] aria-pressed:underline"
                data-landing-terminal-tab=""
                type="button"
                onClick={() => {
                  if (activePanel() === panel) return;
                  setActivePanel(panel);
                  trackLandingEvent("terminal_tab_changed", {
                    tab: panel.analyticsTab,
                  });
                }}
              >
                {panel.label}
              </button>
            )}
          </For>
        </fieldset>
      </div>
      <section
        aria-label={activePanel().label}
        class="landing-focusable-terminal min-h-[12rem] overflow-x-auto p-4"
        tabindex={PANEL_TAB_INDEX}
      >
        <pre class="font-geist-mono text-terminal-text text-[length:0.875rem] leading-[1.57]">
          {activePanel().output()}
        </pre>
      </section>
      <figcaption
        class="font-geist-sans text-terminal-muted px-4 pb-3 text-[length:0.875rem] leading-[1.43]"
        id={captionId}
      >
        {activePanel().caption}
      </figcaption>
    </figure>
  );
}
