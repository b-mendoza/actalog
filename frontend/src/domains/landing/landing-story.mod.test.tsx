import { screen } from "@testing-library/react";
import { expect, test } from "vitest";

import { LandingStory } from "#/domains/landing/landing-story.mod";
import { renderComponent } from "#/tests/utils/renderers/renderers.mod";

test("updates the text of a supplied story event", () => {
  const event = {
    id: "archive",
    title: "Restore point",
    icon: "+",
    text: "Saved the archive.",
  };
  const { rerender, unmount } = renderComponent(
    <LandingStory events={[event]} />,
  );
  expect(screen.getByText("Restore point")).toBeVisible();
  expect(screen.getByText("Saved the archive.")).toBeVisible();
  rerender(
    <LandingStory
      events={[
        { ...event, text: "Restored the archive." },
        { ...event, id: "remote", text: "Copied the archive." },
      ]}
    />,
  );
  expect(screen.getByText("Restored the archive.")).toBeVisible();

  rerender(
    <LandingStory
      events={[
        {
          ...event,
          id: "review",
          title: "Review",
          text: "Verified the archive.",
        },
      ]}
    />,
  );
  expect(screen.queryByText("Restore point")).not.toBeInTheDocument();

  unmount();
  renderComponent(<LandingStory />);
  expect(screen.getByText("What happened")).toBeVisible();
  expect(
    screen.getByText("Data was deleted during a code freeze."),
  ).toBeVisible();
  expect(screen.queryByText("Restored the archive.")).not.toBeInTheDocument();
});
