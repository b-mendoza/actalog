import { createContext } from "react";

import type { LandingBrowserAnalyticsConfig } from "#/shared/config/posthog/posthog-browser-config.mod.server";

export const LandingAnalyticsConfigContext =
  createContext<LandingBrowserAnalyticsConfig | null>(null);
LandingAnalyticsConfigContext.displayName = "LandingAnalyticsConfigContext";
