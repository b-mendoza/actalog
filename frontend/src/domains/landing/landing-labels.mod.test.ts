import { expect, test } from "vitest";

import {
  FOUNDER_X_HREF,
  PRIMARY_CTA_LABEL,
  PRIMARY_CTA_X_LABEL,
  readPrimaryCtaHref,
  readPrimaryCtaLabel,
  readPrivacyRemovalLine,
} from "#/domains/landing/landing-labels.mod";

test("the primary CTA goes to the founder X profile when no contact URL is set", () => {
  expect(readPrimaryCtaHref("")).toBe(FOUNDER_X_HREF);
  expect(readPrimaryCtaLabel("")).toBe(PRIMARY_CTA_X_LABEL);
});

test("the primary CTA goes to the contact URL when one is set", () => {
  expect(readPrimaryCtaHref("https://cal.com/actalog/intro")).toBe(
    "https://cal.com/actalog/intro",
  );
  expect(readPrimaryCtaLabel("https://cal.com/actalog/intro")).toBe(
    PRIMARY_CTA_LABEL,
  );
});

test("privacy removal falls back to X and LinkedIn when no email is set", () => {
  expect(readPrivacyRemovalLine("")).toBe(
    "Write to us on X or LinkedIn to be removed.",
  );
  expect(readPrivacyRemovalLine("owner@actalog.test")).toBe(
    "Write to owner@actalog.test to be removed.",
  );
});
