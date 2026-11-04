import { LandingAnalyticsConfigContext } from "#/domains/landing/landing-analytics-config.mod";
import type { LandingBrowserAnalyticsConfig } from "#/shared/config/posthog/posthog-browser-config.mod.server";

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
