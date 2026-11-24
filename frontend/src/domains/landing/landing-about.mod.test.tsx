import { screen } from "@testing-library/react";
import { expect, test } from "vitest";

import { LandingAbout } from "#/domains/landing/landing-about.mod";
import { renderComponent } from "#/tests/utils/renderers/renderers.mod";

test("updates a question and its open answer", async () => {
  const question = {
    id: "storage",
    question: "Where is the archive?",
    answer: "On disk.",
  };
  const { user, rerender, unmount } = renderComponent(
    <LandingAbout questions={[question]} />,
  );
  await user.click(screen.getByText("Where is the archive?"));
  expect(screen.getByText("On disk.")).toBeVisible();
  rerender(
    <LandingAbout
      questions={[
        { ...question, question: "Where is the copy?", answer: "In memory." },
      ]}
    />,
  );
  expect(screen.getByText("Where is the copy?")).toBeVisible();
  expect(screen.getByText("In memory.")).toBeVisible();

  unmount();
  const { user: defaultUser } = renderComponent(<LandingAbout />);
  await defaultUser.click(
    screen.getByText("My framework already has checkpoints."),
  );
  expect(
    screen.getByText("Use them. Check their limits first", { exact: false }),
  ).toBeVisible();
  expect(screen.queryByText("Where is the copy?")).not.toBeInTheDocument();
});
