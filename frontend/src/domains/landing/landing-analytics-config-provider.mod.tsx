import { LandingAnalyticsConfigContext } from "#/domains/landing/landing-analytics-config.mod";
import type { LandingBrowserAnalyticsConfig } from "#/shared/config/posthog/landing-browser-analytics-config.mod";

export function LandingAnalyticsConfigProvider(
  props: Readonly<{
    children: React.ReactNode;
    config: LandingBrowserAnalyticsConfig;
  }>,
) {
  return (
    <LandingAnalyticsConfigContext value={props.config}>
      {props.children}
    </LandingAnalyticsConfigContext>
  );
}
