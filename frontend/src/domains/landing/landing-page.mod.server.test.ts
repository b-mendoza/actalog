import { createElement } from "react";
import { renderToReadableStream } from "react-dom/server";
import { expect, test } from "vitest";

import { LandingPage } from "#/domains/landing/landing-page.mod";

test("the completed server render includes both lazy forms", async () => {
  const view = await renderToReadableStream(
    createElement(LandingPage, {
      contactUrl: "https://cal.com/actalog/intro",
      heroExperimentArmed: false,
      privacyContactEmail: "owner@actalog.test",
    }),
  );
  await view.allReady;
  const html = await new Response(view).text();
  expect(html).toContain('id="design-partner"');
  expect(html).toContain('id="waitlist-form"');
});
