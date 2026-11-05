import type { PostHog } from "posthog-js";

export const posthogBrowser = {
  instance: null as PostHog | null,
};

export function setPostHogBrowserInstance(instance: PostHog | null): void {
  posthogBrowser.instance = instance;
}

export function getPostHogBrowserInstance(): PostHog | null {
  return posthogBrowser.instance;
}
