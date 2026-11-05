import { screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";

import type { LandingAnalyticsConfig } from "#/domains/landing/landing-analytics.mod";
import {
  configureLandingAnalytics,
  resetLandingAnalytics,
} from "#/domains/landing/landing-analytics.mod";
import { ProposedTerminal } from "#/domains/landing/proposed-terminal.mod";
import { renderComponent } from "#/tests/utils/renderers/renderers.mod";

afterEach(() => {
  resetLandingAnalytics();
});

function listenLandingEvents() {
  const sink = {
    capture: vi.fn<NonNullable<LandingAnalyticsConfig["capture"]>>(),
  };
  configureLandingAnalytics({
    debug: false,
    capture: sink.capture,
  });
  return sink;
}

const TERMINAL_COMMAND_TEXT = "actalog run -- claude";
const RECORD_ID_TEXT = "run_7f3a";

test("the proposed terminal starts on the command panel", () => {
  renderComponent(<ProposedTerminal />);

  expect(screen.getByText("Illustrative mock, not real output.")).toBeVisible();
  expect(screen.getByRole("button", { name: "Terminal" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(
    screen.getByText(TERMINAL_COMMAND_TEXT, { exact: false }),
  ).toBeVisible();
  const emptyMatchCount = 0;
  expect(
    screen.getAllByText("Illustrative mock, not real output.").length,
  ).toBeGreaterThan(emptyMatchCount);
  expect(
    screen.getByRole("region", {
      name: "Walkthrough of the planned wrap, snapshot, and undo.",
    }),
  ).toHaveAttribute("tabindex", "0");
});

test("a selected terminal tab does not emit again", async () => {
  const sink = listenLandingEvents();
  const { user } = renderComponent(<ProposedTerminal />);

  await user.click(screen.getByRole("button", { name: "Terminal" }));

  expect(sink.capture).not.toHaveBeenCalled();
});

test("the log panel replaces the command text", async () => {
  const sink = listenLandingEvents();
  const { user } = renderComponent(<ProposedTerminal />);

  await user.click(screen.getByRole("button", { name: "Log" }));

  expect(screen.getByRole("button", { name: "Log" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(screen.getByText(RECORD_ID_TEXT, { exact: false })).toBeVisible();
  expect(
    screen.getByRole("region", {
      name: "Walkthrough of the planned signed log.",
    }),
  ).toBeVisible();
  const emptyMatchCount = 0;
  expect(
    screen.getAllByText("illustrative mock", { exact: false }).length,
  ).toBeGreaterThan(emptyMatchCount);
  expect(
    screen.queryByText(TERMINAL_COMMAND_TEXT, { exact: false }),
  ).not.toBeInTheDocument();
  expect(sink.capture).toHaveBeenCalledExactlyOnceWith("terminal_tab_changed", {
    tab: "record",
  });
});
