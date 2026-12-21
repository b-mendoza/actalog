import { createElement } from "react";
import { renderToReadableStream } from "react-dom/server";
import { expect, test } from "vitest";

import { LandingPage } from "#/domains/landing/landing-page.mod";

const EXPECTED_OFF_MAILTO_SPLITS = 5;
const EXPECTED_SYMBOLS =
  "landing-alert,landing-arrow,landing-cube,landing-glyph,landing-grid,landing-lock,landing-mark,landing-ok,landing-plate,landing-restore,landing-right".split(
    ",",
  );

async function serializeHtml(isArmed: boolean) {
  const view = await renderToReadableStream(
    createElement(LandingPage, {
      heroExperimentArmed: isArmed,
      privacyContactEmail: "owner@actalog.test",
    }),
  );
  await view.allReady;
  return new Response(view).text();
}

test("completed SSR renders off and armed hero states, shared sprite, anchors, and both forms", async () => {
  const offHtml = await serializeHtml(false);
  const requiredSnippets = [
    'data-hero-art="off"',
    'id="waitlist"',
    'id="cta"',
    'id="partners"',
    'id="waitlist-form"',
    'id="design-partner"',
    ...EXPECTED_SYMBOLS.map((id) => `id="${id}"`),
  ];
  for (const snippet of requiredSnippets) {
    expect(offHtml).toContain(snippet);
  }
  expect(offHtml).not.toContain('data-layout="hero-art"');
  expect(offHtml).not.toContain('id="landing-ready"');
  expect(offHtml.split('href="mailto:owner@actalog.test"')).toHaveLength(
    EXPECTED_OFF_MAILTO_SPLITS,
  );
  const armedHtml = await serializeHtml(true);
  expect(armedHtml).toContain('data-layout="hero-art"');
  expect(armedHtml).toContain('data-hero-art="pending"');
  expect(armedHtml).not.toContain('data-hero-art="off"');
});
