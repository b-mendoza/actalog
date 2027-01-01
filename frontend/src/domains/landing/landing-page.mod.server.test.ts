import { renderToStream } from "@solidjs/web";
import { createComponent } from "solid-js";
import manifest from "virtual:solid-manifest";
import { expect, test } from "vitest";

import { LandingPage } from "#/domains/landing/landing-page.mod";

test("the completed server render includes both lazy forms", async () => {
  const view = await renderToStream(
    () =>
      createComponent(LandingPage, {
        contactUrl: "https://cal.com/actalog/intro",
        privacyContactEmail: "owner@actalog.test",
      }),
    { manifest },
  );

  expect(view).toContain('id="design-partner"');
  expect(view).toContain('id="waitlist"');
});
