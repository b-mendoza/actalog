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
  expect(PRIMARY_CTA_LABEL).toBe("I want my agent to own it");
  expect(PRIMARY_CTA_X_LABEL).toBe("Tell us on X you want this");
  expect(readPrimaryCtaHref("")).toBe(FOUNDER_X_HREF);
  expect(readPrimaryCtaLabel("")).toBe(PRIMARY_CTA_X_LABEL);
  expect(readPrimaryCtaHref("https://cal.com/actalog/intro")).toBe(
    "https://cal.com/actalog/intro",
  );
  expect(readPrimaryCtaLabel("https://cal.com/actalog/intro")).toBe(
    PRIMARY_CTA_LABEL,
  );
  expect(SECONDARY_CTA_LABEL).toBe("Join the waitlist");
  expect(HERO_HEADING).toBe("Let your agent own the real work.");
  expect(HERO_LEAD).toContain("We're building");
  expect(HERO_LEAD).toContain("practice world");
  expect(HERO_LEAD).toContain("each agent and each job");
  expect(HERO_LEAD).toContain("on its own");
  expect(HERO_LEAD).toContain("changes when the job changes");
  expect(HERO_LEAD).toContain("pays the bill");
  expect(HERO_LEAD).toContain("take it back");
  expect(HERO_LEAD).toContain("locked record");
  expect(HERO_LEAD).not.toContain("bedrock.yaml");
  expect(HERO_LEAD).not.toContain("We build");
  expect(HERO_LEAD).not.toContain("in design");
  expect(HERO_LEAD).not.toContain("small teams");
  expect(HERO_LEAD).not.toContain("snapshot");
  expect(HERO_LEAD).not.toContain("coding agents");
  expect(HERO_LEAD).not.toContain("monitor");
  expect(HERO_LEAD).not.toContain("supervision");
  expect(EARLY_ACCESS_UNAVAILABLE_STATUS).toBe(
    "Early access is not open yet. Reach us on X or LinkedIn.",
  );
  expect(HERO_STATUS).toContain("Early stage");
  expect(HERO_STATUS).toContain("in design");
  expect(HERO_STATUS).not.toContain("undo layer");
  expect(HERO_VARIANT).toBe("control");
  expect(EARLY_ACCESS_STORED_STATUS).toContain("early access list");
  expect(FOUNDER_X_HREF).toBe("https://x.com/beMendoza_");
  expect(FOUNDER_LINKEDIN_HREF).toBe("https://linkedin.com/in/bemendoza");
  expect(PRIMARY_CTA_LABEL).not.toContain("Bedrock");
  expect(HERO_HEADING).not.toContain("Bedrock");
  expect(COVERAGE_NAV_LABEL).toBe("What we cover");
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
