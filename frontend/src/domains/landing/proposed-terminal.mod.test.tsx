import { screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";

import {
  configureLandingAnalytics,
  resetLandingAnalytics,
} from "#/domains/landing/landing-analytics.mod";
import {
  RECORD_TAB_LABEL,
  TERMINAL_CAPTION,
  TERMINAL_TAB_LABEL,
} from "#/domains/landing/landing-labels.mod";
import { ProposedTerminal } from "#/domains/landing/proposed-terminal.mod";
import { renderComponent } from "#/tests/utils/renderers/renderers.mod";

afterEach(() => {
  resetLandingAnalytics();
});

function listenLandingEvents() {
  const sink = { capture: vi.fn() };
  configureLandingAnalytics({
    debug: false,
    debugWrite: null,
    projectToken: "phc_test_public_token",
    sink,
  });
  return sink;
}

const PRACTICE_TEXT = "pays the electric bill";
const RECORD_TEXT = "Paid the electric bill";

test("the proposed terminal starts on the practice panel", () => {
  renderComponent(<ProposedTerminal />);

  expect(screen.getByText(TERMINAL_CAPTION)).toBeVisible();
  expect(
    screen.getByRole("button", { name: TERMINAL_TAB_LABEL }),
  ).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByText(PRACTICE_TEXT, { exact: false })).toBeVisible();
  const emptyMatchCount = 0;
  expect(screen.getAllByText(TERMINAL_CAPTION).length).toBeGreaterThan(
    emptyMatchCount,
  );
  expect(screen.getByText("A walk-through of a practice run.")).toBeVisible();
});

test("a selected terminal tab does not emit again", async () => {
  const sink = listenLandingEvents();
  const { user } = renderComponent(<ProposedTerminal />);

  await user.click(screen.getByRole("button", { name: TERMINAL_TAB_LABEL }));

  expect(sink.capture).not.toHaveBeenCalled();
});

test("the record panel replaces the practice text", async () => {
  const sink = listenLandingEvents();
  const { user } = renderComponent(<ProposedTerminal />);

  await user.click(screen.getByRole("button", { name: RECORD_TAB_LABEL }));

  expect(
    screen.getByRole("button", { name: RECORD_TAB_LABEL }),
  ).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByText(RECORD_TEXT, { exact: false })).toBeVisible();
  const emptyMatchCount = 0;
  expect(
    screen.getAllByText("Made-up example", { exact: false }).length,
  ).toBeGreaterThan(emptyMatchCount);
  expect(
    screen.queryByText(PRACTICE_TEXT, { exact: false }),
  ).not.toBeInTheDocument();
  expect(sink.capture).toHaveBeenCalledExactlyOnceWith("terminal_tab_changed", {
    tab: "record",
  });
});
