import { screen } from "@testing-library/react";
import posthog from "posthog-js";
import { expect, test, vi } from "vitest";

import { ProposedTerminal } from "#/domains/landing/proposed-terminal.mod";
import { renderComponent } from "#/tests/utils/renderers/renderers.mod";

test("terminal panels switch in both directions without events for the selected tab", async () => {
  const capture = vi
    .spyOn(posthog, "capture")
    .mockImplementation(vi.fn<typeof posthog.capture>());
  const { user } = renderComponent(<ProposedTerminal />);
  const terminal = screen.getByRole("button", { name: "Terminal" });
  const log = screen.getByRole("button", { name: "Log" });
  expect(screen.getByText("Illustrative mock, not real output.")).toBeVisible();
  expect(terminal).toHaveAttribute("aria-pressed", "true");
  expect(
    screen.getByRole("region", {
      name: "Walkthrough of the planned wrap, snapshot, and undo.",
    }),
  ).toHaveAttribute("tabindex", "0");
  await user.click(terminal);
  expect(capture).not.toHaveBeenCalled();

  await user.click(log);
  expect(log).toHaveAttribute("aria-pressed", "true");
  expect(
    screen.getByRole("region", {
      name: "Walkthrough of the planned signed log.",
    }),
  ).toBeVisible();
  expect(
    screen.queryByRole("region", {
      name: "Walkthrough of the planned wrap, snapshot, and undo.",
    }),
  ).not.toBeInTheDocument();
  expect(capture).toHaveBeenCalledExactlyOnceWith("terminal_tab_changed", {
    tab: "record",
  });
  await user.click(log);
  expect(capture).toHaveBeenCalledExactlyOnceWith("terminal_tab_changed", {
    tab: "record",
  });

  await user.click(terminal);
  expect(terminal).toHaveAttribute("aria-pressed", "true");
  expect(
    screen.getByRole("region", {
      name: "Walkthrough of the planned wrap, snapshot, and undo.",
    }),
  ).toBeVisible();
  expect(
    screen.queryByRole("region", {
      name: "Walkthrough of the planned signed log.",
    }),
  ).not.toBeInTheDocument();
  expect(capture.mock.calls).toStrictEqual([
    ["terminal_tab_changed", { tab: "record" }],
    ["terminal_tab_changed", { tab: "terminal" }],
  ]);
});
