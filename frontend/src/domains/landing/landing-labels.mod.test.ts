import { expect, test } from "vitest";

import {
  COVERAGE_NAV_LABEL,
  EARLY_ACCESS_STORED_STATUS,
  EARLY_ACCESS_UNAVAILABLE_STATUS,
  FOUNDER_LINKEDIN_HREF,
  FOUNDER_X_HREF,
  HERO_HEADING,
  HERO_LEAD,
  HERO_STATUS,
  HERO_VARIANT,
  PRIMARY_CTA_LABEL,
  PRIMARY_CTA_X_LABEL,
  PRODUCT_NAME,
  readPrimaryCtaHref,
  readPrimaryCtaLabel,
  readPrivacyRemovalLine,
  SECONDARY_CTA_LABEL,
} from "#/domains/landing/landing-labels.mod";

test("public labels name Actalog and keep one primary CTA", () => {
  expect(PRODUCT_NAME).toBe("Actalog");
  expect(PRIMARY_CTA_LABEL).toBe("Talk about your last incident");
  expect(PRIMARY_CTA_X_LABEL).toBe("Talk about your last incident on X");
  expect(readPrimaryCtaHref("")).toBe(FOUNDER_X_HREF);
  expect(readPrimaryCtaLabel("")).toBe(PRIMARY_CTA_X_LABEL);
  expect(readPrimaryCtaHref("https://cal.com/actalog/intro")).toBe(
    "https://cal.com/actalog/intro",
  );
  expect(readPrimaryCtaLabel("https://cal.com/actalog/intro")).toBe(
    PRIMARY_CTA_LABEL,
  );
  expect(SECONDARY_CTA_LABEL).toBe("Join the waitlist");
  expect(HERO_HEADING).toBe("Undo for your AI agents.");
  expect(HERO_LEAD).toContain("We're building");
  expect(HERO_LEAD).toContain("small teams");
  expect(HERO_LEAD).not.toContain("We build");
  expect(HERO_LEAD).not.toContain("in design");
  expect(EARLY_ACCESS_UNAVAILABLE_STATUS).toBe(
    "Early access is not open yet. Reach us on X or LinkedIn.",
  );
  expect(HERO_STATUS).toContain("Early stage");
  expect(HERO_STATUS).toContain("in design");
  expect(HERO_VARIANT).toBe("control");
  expect(EARLY_ACCESS_STORED_STATUS).toContain("early access list");
  expect(FOUNDER_X_HREF).toBe("https://x.com/beMendoza_");
  expect(FOUNDER_LINKEDIN_HREF).toBe("https://linkedin.com/in/bemendoza");
  expect(PRIMARY_CTA_LABEL).not.toContain("Bedrock");
  expect(HERO_HEADING).not.toContain("Bedrock");
  expect(COVERAGE_NAV_LABEL).toBe("Coverage");
  expect(COVERAGE_NAV_LABEL).not.toContain("Bedrock");
});

test("privacy removal falls back to X and LinkedIn when no email is set", () => {
  expect(readPrivacyRemovalLine("")).toBe(
    "Write to us on X or LinkedIn to be removed.",
  );
  expect(readPrivacyRemovalLine("owner@actalog.test")).toBe(
    "Write to owner@actalog.test to be removed.",
  );
});
