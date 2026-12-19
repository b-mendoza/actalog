import { act, fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import posthog from "posthog-js";
import { afterEach, expect, test, vi } from "vitest";

import { AgentTimelines } from "#/domains/landing/agent-timelines.mod";
import { renderComponent } from "#/tests/utils/renderers/renderers.mod";

const STEP_INTERVAL_MS = 1450;
const BEFORE_TICK_MS = 1449;
const IDLE_CHECK_MS = 5000;
const SECOND = 2;
const THIRD = 3;
const FOURTH = 4;
const FIFTH = 5;
const TAB_START = 8;
const TAB_WIDTH = 160;
const STRIP_WIDTH = 358;
const FOURTH_SCROLL = TAB_START + FOURTH * TAB_WIDTH - STRIP_WIDTH;

const SCENARIOS = [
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
] as const;

afterEach(() => vi.useRealTimers());

const spyCapture = () =>
  vi
    .spyOn(posthog, "capture")
    .mockImplementation(vi.fn<typeof posthog.capture>());
const byAttribute =
  (attribute: string, value: string) =>
  (_content: string, element: Element | null) =>
    element?.getAttribute(attribute) === value;
const getButton = (name: string) => screen.getByRole("button", { name });
const getTab = (name: string) => screen.getByRole("tab", { name });
const getSlider = () => screen.getByRole<HTMLInputElement>("slider");
const getDetails = (scope: HTMLElement | null = null) => {
  const details = (scope == null ? screen : within(scope)).getByText(
    (_content, element) => element?.tagName === "DETAILS",
  );
  expect.assert(details instanceof HTMLDetailsElement);
  return details;
};
const advance = (ms: number): void => {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
};
const control = (action: string, scenario: string, step: number) => [
  "timeline_control_used",
  { action, scenario, step },
];
const callsFor = (capture: ReturnType<typeof spyCapture>, eventName: string) =>
  capture.mock.calls.filter(([name]) => name === eventName);

function stubReducedMotion() {
  let isReduced = false;
  const target = new EventTarget();
  const query = Object.defineProperties(target, {
    matches: { configurable: true, get: () => isReduced },
    media: { configurable: true, value: "(prefers-reduced-motion: reduce)" },
    onchange: { configurable: true, value: null, writable: true },
  });
  vi.stubGlobal("matchMedia", () => query);
  return (isNextReduced: boolean) => {
    isReduced = isNextReduced;
    act(() => {
      target.dispatchEvent(
        Object.assign(new Event("change"), { matches: isNextReduced }),
      );
    });
  };
}

function setupTimedUser() {
  vi.useFakeTimers({ toFake: ["clearTimeout", "setTimeout"] });
  const advanceTimers = (ms: number) => vi.advanceTimersByTime(ms);
  vi.stubGlobal("jest", { advanceTimersByTime: advanceTimers });
  return userEvent.setup({ advanceTimers, delay: null });
}

function scrubRange(slider: HTMLInputElement, value: string): void {
  const descriptor = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value",
  );
  expect.assert(descriptor?.set != null);
  descriptor.set.call(slider, value);
  fireEvent(slider, new Event("input", { bubbles: true }));
}

test.each(SCENARIOS)(
  "renders exact copy, H2 tracks, tones, and five log pairs for $id",
  async (scenario) => {
    stubReducedMotion();
    const { user } = renderComponent(<AgentTimelines />);
    if (scenario.id !== "staging") await user.click(getTab(scenario.label));
    const panel = screen.getByRole("tabpanel", { name: scenario.label });
    const [left, right] = ["Without Actalog", "With Actalog (planned)"].map(
      (name) => {
        const region = within(panel).getByRole("region", { name });
        within(region).getByRole("heading", { level: 2, name });
        return region;
      },
    );
    expect.assert(left != null && right != null);
    const details = getDetails(panel);
    expect(details.open).toBe(false);
    await user.click(within(panel).getByText("Planned signed log"));
    expect(details.open).toBe(true);
    expect(screen.getByRole("status")).toHaveTextContent(
      `Without Actalog: ${scenario.left}. With Actalog: ${scenario.right}.`,
    );
    expect(panel).toHaveTextContent(scenario.task);
    expect(panel).toHaveTextContent(scenario.proposal);
    expect(left).toHaveTextContent(scenario.without);
    expect(right).toHaveTextContent(`${scenario.verdict} ${scenario.action}`);
    const isOutcome = byAttribute("data-layout", "timeline-outcome");
    const leftBar = within(left).getByText(isOutcome);
    const rightBar = within(right).getByText(isOutcome);
    expect(leftBar).toHaveTextContent(scenario.left);
    expect(leftBar.dataset["tone"]).toBe(scenario.leftTone);
    expect(rightBar).toHaveTextContent(scenario.right);
    expect(rightBar.dataset["tone"]).toBe(scenario.rightTone);
    const defs = within(details).getAllByRole("definition");
    const pairs = within(details)
      .getAllByRole("term")
      .map((term, index) => [term.textContent, defs[index]?.textContent]);
    expect(pairs).toStrictEqual([
      ["Task", scenario.task],
      ["Agent proposes", scenario.proposal],
      [scenario.verdict, scenario.action],
      ["Result", scenario.detail],
      ["Signature", "planned"],
    ]);
  },
);

test("initial markers, roving tabs, wrap, Home/End, strip scroll, indicator observer, and same-tab no-op", async () => {
  stubReducedMotion();
  const capture = spyCapture();
  const observed: Element[] = [];
  const disconnect = vi.fn();
  vi.stubGlobal(
    "ResizeObserver",
    // oxlint-disable-next-line prefer-arrow-callback -- ResizeObserver is constructed with new.
    vi.fn(function () {
      return {
        disconnect,
        observe: (element: Element) => {
          observed.push(element);
        },
        unobserve: vi.fn(),
      };
    }),
  );
  const { unmount, user } = renderComponent(<AgentTimelines />);
  const figure = screen.getByRole("figure", { name: "Two timelines" });
  expect(figure.id).toBe("comparison");
  expect(figure.dataset["landingSection"]).toBe("timelines");
  expect(figure.dataset["layout"]).toBe("timelines");
  expect(figure).toHaveAccessibleDescription(
    "Illustrative example of planned behavior. No commands run.",
  );
  expect(getSlider()).toHaveValue("4");
  expect(getSlider()).toHaveAttribute("aria-valuetext", "Step 4 of 4: Outcome");
  expect(screen.getByRole("status")).toHaveTextContent("");
  const flags = SCENARIOS.filter((item) => item.rightTone === "flag");
  expect(flags.map((item) => item.id)).toStrictEqual(["production"]);

  const tablist = screen.getByRole("tablist", { name: "Scenario" });
  const tabs = screen.getAllByRole("tab");
  const panels = screen.getAllByRole("tabpanel", { hidden: true });
  expect(tablist).toHaveAttribute("aria-orientation", "horizontal");
  expect(tablist.dataset["measured"]).toBe("true");
  expect(tabs).toHaveLength(FOURTH);
  expect(observed).toContain(tablist);
  Object.defineProperty(tablist, "clientWidth", {
    configurable: true,
    value: STRIP_WIDTH,
  });
  for (const [index, tab] of tabs.entries()) {
    const scenario = SCENARIOS.at(index);
    expect.assert(scenario != null);
    expect(observed).toContain(tab);
    Object.defineProperties(tab, {
      offsetLeft: { configurable: true, value: TAB_START + index * TAB_WIDTH },
      offsetWidth: { configurable: true, value: TAB_WIDTH },
    });
    const panelId = `scenario-panel-${scenario.id}`;
    expect(tab.id).toBe(`scenario-tab-${scenario.id}`);
    expect(tab).toHaveAttribute("aria-controls", panelId);
    expect(panels[index]?.id).toBe(panelId);
    expect(panels[index]).toHaveAttribute("aria-labelledby", tab.id);
  }

  const [firstTab, secondTab, , fourthTab] = tabs;
  const [firstPanel, secondPanel] = panels;
  expect.assert(firstTab != null && secondTab != null && fourthTab != null);
  expect.assert(firstPanel != null && secondPanel != null);

  await user.click(firstTab);
  expect(capture).not.toHaveBeenCalled();
  const focusSpy = vi.spyOn(secondTab, "focus");
  firstTab.focus();
  await user.keyboard("{ArrowRight}");
  expect(secondTab).toHaveAttribute("aria-selected", "true");
  expect(secondTab.tabIndex).toBe(0);
  expect(firstTab.tabIndex).toBe(-1);
  expect(secondTab).toHaveFocus();
  expect(focusSpy).toHaveBeenCalledWith({ preventScroll: true });
  expect(screen.getByRole("status")).toHaveTextContent(SCENARIOS[1].proposal);
  expect(secondPanel.tabIndex).toBe(0);
  expect(firstPanel.hidden).toBe(true);
  const css = (property: string) => tablist.style.getPropertyValue(property);
  expect(css("--tab-start")).toBe(`${String(TAB_START + TAB_WIDTH)}px`);
  expect(css("--tab-width")).toBe(`${String(TAB_WIDTH)}px`);

  await user.keyboard("{ArrowDown}{ArrowUp}{End}");
  expect(fourthTab).toHaveAttribute("aria-selected", "true");
  expect(tablist.scrollLeft).toBe(FOURTH_SCROLL);
  await user.keyboard("{End}");
  expect(capture).toHaveBeenCalledTimes(SECOND);
  await user.keyboard("{ArrowRight}");
  expect(firstTab).toHaveAttribute("aria-selected", "true");
  expect(tablist.scrollLeft).toBe(TAB_START);
  await user.keyboard("{ArrowLeft}");
  await user.click(screen.getByText("Planned signed log"));
  fourthTab.focus();
  await user.keyboard("{Home}");
  expect(firstTab).toHaveAttribute("aria-selected", "true");
  expect(getSlider()).toHaveValue("2");
  expect(getDetails().open).toBe(false);
  expect(callsFor(capture, "scenario_tab_changed")).toStrictEqual(
    ["tests", "production", "staging", "production", "staging"].map(
      (scenario) => ["scenario_tab_changed", { scenario }],
    ),
  );
  unmount();
  expect(disconnect).toHaveBeenCalled();
});

test("runs playback on 1450 ms intervals, pauses/resumes, replays from 4, handles manual seek, and cleans up", async () => {
  stubReducedMotion();
  const capture = spyCapture();
  const user = setupTimedUser();
  const { unmount } = renderComponent(<AgentTimelines />);
  const [back, next] = [getButton("Previous step"), getButton("Next step")];
  const slider = getSlider();
  const status = screen.getByRole("status");
  const card = screen.getByText(byAttribute("data-layout", "timeline-card"));
  const proposal = screen.getByText(byAttribute("data-step", "2"));
  const rail = screen.getByText(byAttribute("data-layout", "scrub-rail"));

  await user.click(next);
  expect(next).toHaveFocus();
  expect(capture).not.toHaveBeenCalled();
  await user.click(getButton("Run"));
  expect(slider).toHaveValue("1");
  expect(card.dataset["playing"]).toBe("true");
  expect(proposal).toHaveAttribute("aria-hidden", "true");
  expect(status).toHaveTextContent("");
  advance(BEFORE_TICK_MS);
  expect(slider).toHaveValue("1");
  advance(1);
  expect(slider).toHaveValue("2");
  expect(proposal.dataset["current"]).toBe("true");
  expect(status).toHaveTextContent("");

  await user.click(getButton("Pause"));
  expect(card.dataset["playing"]).toBeUndefined();
  advance(IDLE_CHECK_MS);
  expect(slider).toHaveValue("2");
  await user.click(getButton("Run"));
  advance(BEFORE_TICK_MS);
  expect(slider).toHaveValue("2");
  advance(1);
  expect(slider).toHaveValue("3");
  expect(status).toHaveTextContent("");
  advance(STEP_INTERVAL_MS);
  expect(slider).toHaveValue("4");
  expect(card.dataset["playing"]).toBeUndefined();
  expect(status).toHaveTextContent(
    "Without Actalog: Production orders lost. With Actalog: Staging cleaned up without an approval prompt.",
  );

  await user.click(screen.getByText("Planned signed log"));
  await user.click(back);
  expect(slider).toHaveValue("3");
  expect(getDetails().open).toBe(false);
  expect(status).toHaveTextContent(
    "Steered. Actalog would point the agent back to staging.",
  );
  await user.click(back);
  await user.click(back);
  expect(slider).toHaveValue("1");
  expect(slider).toHaveAttribute("aria-valuetext", "Step 1 of 4: Task");
  expect(rail.style.getPropertyValue("--position")).toBe("0%");
  expect(back).toHaveAttribute("aria-disabled", "true");
  expect(back).toHaveFocus();
  const countAtLimit = capture.mock.calls.length;
  await user.click(back);
  expect(capture).toHaveBeenCalledTimes(countAtLimit);

  await user.click(getButton("Run"));
  await user.click(next);
  advance(IDLE_CHECK_MS);
  expect(slider).toHaveValue("2");
  scrubRange(slider, "2");
  const beforeScrub = capture.mock.calls.length;
  scrubRange(slider, "3");
  expect(capture).toHaveBeenCalledTimes(beforeScrub + 1);
  slider.focus();
  scrubRange(slider, "4");
  expect(rail.style.getPropertyValue("--position")).toBe("100%");
  await user.click(getButton("Run"));
  expect(slider).toHaveValue("1");
  advance(STEP_INTERVAL_MS);
  expect(slider).toHaveValue("2");

  expect(callsFor(capture, "timeline_control_used")).toStrictEqual(
    "run:1,pause:2,run:2,back:3,back:2,back:1,run:1,forward:2,scrub:3,scrub:4,run:1"
      .split(",")
      .map((entry) => {
        const [action = "", step = "0"] = entry.split(":", SECOND);
        return control(action, "staging", Number(step));
      }),
  );
  unmount();
  expect(vi.getTimerCount()).toBe(0);
});

test("planned log and reduced motion finalize step 4, repeat keyed announcements, and ignore stale toggles", async () => {
  const setReduced = stubReducedMotion();
  const capture = spyCapture();
  const user = setupTimedUser();
  const { unmount } = renderComponent(<AgentTimelines />);
  await user.click(getTab("Trace a test failure"));
  await user.click(getButton("Run"));
  const details = getDetails();
  const summary = screen.getByText("Planned signed log");
  await user.click(summary);
  expect(details.open).toBe(true);
  expect(getSlider()).toHaveValue("4");
  expect(vi.getTimerCount()).toBe(0);
  const expected =
    "Without Actalog: Cause found. With Actalog: Cause found without an approval prompt.";
  const status = screen.getByRole("status");
  const firstChild = within(status).getByText(expected);

  fireEvent(details, new Event("toggle"));
  await user.click(summary);
  expect(details.open).toBe(false);
  await user.click(summary);
  expect(screen.getByRole("status")).toBe(status);
  expect(within(status).getByText(expected)).not.toBe(firstChild);

  await user.click(getTab("Recover local edits"));
  details.open = true;
  fireEvent(details, new Event("toggle"));
  const opened = ["planned_log_opened", { scenario: "tests" }];
  expect(callsFor(capture, "planned_log_opened")).toStrictEqual([
    opened,
    opened,
  ]);
  expect(capture).toHaveBeenCalledTimes(FIFTH);
  unmount();
  capture.mockClear();
  setReduced(true);
  renderComponent(<AgentTimelines />);
  expect(screen.getByRole("status")).toHaveTextContent("");
  await user.click(screen.getByText("Planned signed log"));
  expect(getDetails().open).toBe(true);
  await user.click(getTab("Recover local edits"));
  expect(getDetails().open).toBe(false);
  expect(getSlider()).toHaveValue("4");
  expect(screen.getByRole("status")).toHaveTextContent(
    "Without Actalog: Local edits lost. With Actalog: Local edits recovered after a failed test.",
  );
  await user.click(getButton("Previous step"));
  expect(getSlider()).toHaveValue("3");
  await user.click(getButton("Run"));
  expect(getSlider()).toHaveValue("4");
  expect(vi.getTimerCount()).toBe(0);
  setReduced(false);
  await user.click(getButton("Run"));
  expect(getSlider()).toHaveValue("1");
  setReduced(true);
  expect(getSlider()).toHaveValue("4");
  expect(vi.getTimerCount()).toBe(0);
  setReduced(false);
  advance(IDLE_CHECK_MS);
  expect(getSlider()).toHaveValue("4");
  expect(capture.mock.calls).toStrictEqual([
    ["planned_log_opened", { scenario: "staging" }],
    ["scenario_tab_changed", { scenario: "git" }],
    control("back", "git", THIRD),
    control("run", "git", FOURTH),
    control("run", "git", 1),
  ]);
});

test("selecting another tab stops playback", async () => {
  stubReducedMotion();
  const user = setupTimedUser();
  renderComponent(<AgentTimelines />);
  await user.click(getButton("Run"));
  await user.click(getTab("Trace a test failure"));
  expect(getButton("Run")).toBeInTheDocument();
  advance(STEP_INTERVAL_MS);
  expect(getSlider()).toHaveValue("2");
  expect(vi.getTimerCount()).toBe(0);
});
