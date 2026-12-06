import { screen, within } from "@testing-library/react";
import posthog from "posthog-js";
import { expect, test, vi } from "vitest";

import { ProposedTerminal } from "#/domains/landing/proposed-terminal.mod";
import { renderComponent } from "#/tests/utils/renderers/renderers.mod";

const CAPTION_SELECTOR = ":scope > figcaption:last-child";
const NON_WHITESPACE = /\S/v;

test("terminal panels switch in both directions without events for the selected tab", async () => {
  const capture = vi
    .spyOn(posthog, "capture")
    .mockImplementation(vi.fn<typeof posthog.capture>());
  const { user } = renderComponent(<ProposedTerminal />);
  const terminal = screen.getByRole("button", { name: "Terminal" });
  const log = screen.getByRole("button", { name: "Log" });
  expect(terminal).toHaveAttribute("aria-pressed", "true");
  expect(log).toHaveAttribute("aria-pressed", "false");
  const figure = screen.getByRole("figure");
  const terminalRegion = screen.getByRole("region", { name: "Terminal" });
  const terminalText = terminalRegion.textContent;
  expect(terminalText.trim()).not.toBe("");
  expect(terminalRegion).toHaveAttribute("tabindex", "0");
  expect(terminalRegion).toHaveAccessibleName("Terminal");
  expect(terminalRegion).not.toHaveAccessibleDescription();
  const terminalCaption = within(figure).getByText(NON_WHITESPACE, {
    selector: CAPTION_SELECTOR,
  });
  expect(terminalCaption).toBeVisible();
  const terminalCaptionText = terminalCaption.textContent;
  expect(figure).toHaveAccessibleName(terminalCaptionText);

  await user.click(log);
  expect(log).toHaveAttribute("aria-pressed", "true");
  expect(terminal).toHaveAttribute("aria-pressed", "false");
  const logRegion = screen.getByRole("region", { name: "Log" });
  expect(logRegion).toBeVisible();
  expect(logRegion).toHaveAccessibleName("Log");
  expect(logRegion).not.toHaveAccessibleDescription();
  const logCaption = within(figure).getByText(NON_WHITESPACE, {
    selector: CAPTION_SELECTOR,
  });
  expect(logCaption).toBeVisible();
  const logCaptionText = logCaption.textContent;
  expect(figure).toHaveAccessibleName(logCaptionText);
  expect(logCaptionText).not.toBe(terminalCaptionText);
  expect(logRegion).toHaveTextContent(NON_WHITESPACE);
  expect(logRegion).not.toHaveTextContent(
    terminalText.replaceAll(/\s+/gv, " ").trim(),
  );
  expect(
    screen.queryByRole("region", { name: "Terminal" }),
  ).not.toBeInTheDocument();
  await user.click(log);

  await user.click(terminal);
  expect(terminal).toHaveAttribute("aria-pressed", "true");
  expect(log).toHaveAttribute("aria-pressed", "false");
  const restoredRegion = screen.getByRole("region", { name: "Terminal" });
  expect(restoredRegion).toBeVisible();
  expect(restoredRegion.textContent).toBe(terminalText);
  expect(screen.queryByRole("region", { name: "Log" })).not.toBeInTheDocument();
  expect(capture.mock.calls).toStrictEqual([
    ["terminal_tab_changed", { tab: "record" }],
    ["terminal_tab_changed", { tab: "terminal" }],
  ]);
});
