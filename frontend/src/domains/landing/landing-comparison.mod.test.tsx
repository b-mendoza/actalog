import { screen } from "@testing-library/react";
import { expect, test } from "vitest";

import { LandingComparison } from "#/domains/landing/landing-comparison.mod";
import { renderComponent } from "#/tests/utils/renderers/renderers.mod";

test("updates the comparison link and limit for the same strength", () => {
  const row = {
    id: "local",
    name: <a href="/first">First tool</a>,
    strength: "Local restore",
    limit: "One file",
    need: "Optional",
  };
  const { rerender, unmount } = renderComponent(
    <LandingComparison rows={[row]} />,
  );
  expect(screen.getByRole("link", { name: "First tool" })).toHaveAttribute(
    "href",
    "/first",
  );
  expect(screen.getByRole("cell", { name: "One file" })).toBeVisible();
  rerender(
    <LandingComparison
      rows={[
        { ...row, name: <a href="/second">Second tool</a>, limit: "Two files" },
        { ...row, id: "remote", name: "Remote tool" },
      ]}
    />,
  );
  expect(screen.getByRole("link", { name: "Second tool" })).toHaveAttribute(
    "href",
    "/second",
  );
  expect(screen.getByRole("cell", { name: "Two files" })).toBeVisible();

  rerender(
    <LandingComparison
      rows={[{ ...row, id: "backup", strength: "Full restore" }]}
    />,
  );
  expect(
    screen.queryByRole("link", { name: "Second tool" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("cell", { name: "Local restore" }),
  ).not.toBeInTheDocument();

  unmount();
  renderComponent(<LandingComparison />);
  expect(screen.getByRole("link", { name: "Git" })).toHaveAttribute(
    "href",
    "https://git-scm.com/docs/git",
  );
  expect(
    screen.getByRole("cell", { name: "Versions code you commit." }),
  ).toBeVisible();
  expect(
    screen.queryByRole("link", { name: "Second tool" }),
  ).not.toBeInTheDocument();
});
