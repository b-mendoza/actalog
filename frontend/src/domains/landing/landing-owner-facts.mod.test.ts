import { expect, test } from "vitest";

import {
  OWNER_FACT_PLACEHOLDER,
  OWNER_PENDING_FACTS,
} from "#/domains/landing/landing-owner-facts.mod";

test("owner fact placeholders stay in code and off the page", () => {
  expect(OWNER_FACT_PLACEHOLDER).toBe("pending-bryan");
  expect(OWNER_PENDING_FACTS.approvedFounderBio).toBe("pending-bryan");
  expect(OWNER_PENDING_FACTS.cliQuickstart).toBe("pending-bryan");
  expect(OWNER_PENDING_FACTS.demoVideoUrl).toBe("pending-bryan");
  expect(OWNER_PENDING_FACTS.license).toBe("pending-bryan");
  expect(OWNER_PENDING_FACTS.signedRecordMeaning).toBe("pending-bryan");
  expect(OWNER_PENDING_FACTS.supportedDatabases).toBe("pending-bryan");
});
