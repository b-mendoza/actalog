import posthog from "posthog-js";
import { expect, test, vi } from "vitest";

import { trackLandingEvent } from "#/domains/landing/landing-analytics.mod";

test("the tracker sends the event name and properties to the PostHog singleton", () => {
  const capture = vi
    .spyOn(posthog, "capture")
    .mockImplementation(vi.fn<typeof posthog.capture>());

  trackLandingEvent({
    name: "form_error",
    properties: {
      error_type: "invalid_email",
      form: "waitlist",
    },
  });

  expect(capture).toHaveBeenCalledExactlyOnceWith("form_error", {
    error_type: "invalid_email",
    form: "waitlist",
  });
});
