import { screen, within } from "@testing-library/react";
import { expect, test } from "vitest";

import { LandingLimits } from "#/domains/landing/landing-limits.mod";
import { renderComponent } from "#/tests/utils/renderers/renderers.mod";

test("updates the status of a supplied action", () => {
  const row = { id: "local", name: "Restore a folder", status: "Planned" };
  const { rerender, unmount } = renderComponent(<LandingLimits rows={[row]} />);
  expect(
    screen.getByRole("rowheader", { name: "Restore a folder" }),
  ).toBeVisible();
  expect(screen.getByRole("cell", { name: "Planned" })).toBeVisible();
  rerender(
    <LandingLimits
      rows={[
        { ...row, status: "Available" },
        { ...row, id: "remote", status: "Pending" },
      ]}
    />,
  );
  expect(screen.getByRole("cell", { name: "Available" })).toBeVisible();

  rerender(
    <LandingLimits
      rows={[
        { id: "database", name: "Restore a database", status: "Available" },
      ]}
    />,
  );
  expect(
    screen.queryByRole("rowheader", { name: "Restore a folder" }),
  ).not.toBeInTheDocument();

  unmount();
  renderComponent(<LandingLimits />);
  const defaultRow = screen.getByRole("row", { name: "Git state Planned" });
  expect(
    within(defaultRow).getByRole("cell", { name: "Planned" }),
  ).toBeVisible();
  expect(
    screen.queryByRole("rowheader", { name: "Restore a folder" }),
  ).not.toBeInTheDocument();
});
