import { expect, test } from "vitest";

import {
  OWNER_FACT_PLACEHOLDER,
  OWNER_PENDING_FACTS,
} from "#/domains/landing/landing-owner-facts.mod";
import { LandingPage } from "#/domains/landing/landing-page.mod";
import { renderComponent } from "#/tests/utils/renderers/renderers.mod";

test("owner facts and their placeholder stay off the landing page", () => {
  const { container } = renderComponent(
    <LandingPage contactUrl="" isEarlyAccessAvailable privacyContactEmail="" />,
  );

  expect(container).not.toHaveTextContent(OWNER_FACT_PLACEHOLDER);
  for (const fact of Object.values(OWNER_PENDING_FACTS)) {
    expect(container).not.toHaveTextContent(fact);
  }
});
