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
  expect(terminal).toHaveAttribute("aria-pressed", "true");
  expect(log).toHaveAttribute("aria-pressed", "false");
  const terminalRegion = screen.getByRole("region", { name: "Terminal" });
  expect(terminalRegion).toHaveAttribute("tabindex", "0");
  const terminalOutput = terminalRegion.textContent;
  expect(terminalOutput).not.toBe("");

  await user.click(log);
  expect(log).toHaveAttribute("aria-pressed", "true");
  expect(terminal).toHaveAttribute("aria-pressed", "false");
  const logRegion = screen.getByRole("region", { name: "Log" });
  expect(logRegion).toHaveAttribute("tabindex", "0");
  expect(logRegion.textContent).not.toBe("");
  expect(logRegion.textContent).not.toBe(terminalOutput);
  expect(
    screen.queryByRole("region", { name: "Terminal" }),
  ).not.toBeInTheDocument();
  await user.click(log);

  await user.click(terminal);
  expect(terminal).toHaveAttribute("aria-pressed", "true");
  expect(log).toHaveAttribute("aria-pressed", "false");
  expect(screen.getByRole("region", { name: "Terminal" }).textContent).toBe(
    terminalOutput,
  );
  expect(
    capture.mock.calls.filter(([name]) => name === "terminal_tab_changed"),
  ).toStrictEqual([
    ["terminal_tab_changed", { tab: "record" }],
    ["terminal_tab_changed", { tab: "terminal" }],
  ]);
});
