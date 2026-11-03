import { screen } from "@testing-library/react";
import { expect, test } from "vitest";

import {
  NOT_FOUND_HEADING,
  PRODUCT_NAME,
} from "#/domains/landing/landing-labels.mod";
import { LandingNotFound } from "#/domains/landing/landing-not-found.mod";
import { renderComponent } from "#/tests/utils/renderers/renderers.mod";

test("the not-found page links back to Actalog and does not name Bedrock", () => {
  const { container } = renderComponent(<LandingNotFound />);

  expect(
    screen.getByRole("heading", { level: 1, name: NOT_FOUND_HEADING }),
  ).toBeVisible();
  expect(screen.getByRole("main")).toHaveAccessibleName(NOT_FOUND_HEADING);
  expect(
    screen.getByRole("link", { name: `Back to ${PRODUCT_NAME}` }),
  ).toHaveAttribute("href", "/");
  expect(container).toHaveTextContent(PRODUCT_NAME);
  expect(container).not.toHaveTextContent("Bedrock");
});
