// Owner-only facts. Do not render these strings on the page.
// Bryan fills each value when the fact is known.
export const OWNER_PENDING_FACTS = {
  approvedFounderBio: "pending-bryan",
  cliQuickstart: "pending-bryan",
  demoVideoUrl: "pending-bryan",
  license: "pending-bryan",
  signedRecordMeaning: "pending-bryan",
  supportedDatabases: "pending-bryan",
} as const;

export const OWNER_FACT_PLACEHOLDER = OWNER_PENDING_FACTS.cliQuickstart;
