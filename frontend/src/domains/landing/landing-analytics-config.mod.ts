import { createContext } from "react";

import type { LandingBrowserAnalyticsConfig } from "#/shared/config/posthog/landing-browser-analytics-config.mod";

export const LandingAnalyticsConfigContext =
  createContext<LandingBrowserAnalyticsConfig | null>(null);
LandingAnalyticsConfigContext.displayName = "LandingAnalyticsConfigContext";
