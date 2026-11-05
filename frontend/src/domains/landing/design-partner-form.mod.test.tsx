import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";

import { DesignPartnerForm } from "#/domains/landing/design-partner-form.mod";
import type {
  EarlyAccessInput,
  EarlyAccessResult,
} from "#/domains/landing/early-access.mod";
import { requestEarlyAccess } from "#/domains/landing/early-access.mod";
import {
  EMAIL_MAX_LENGTH,
  FRAMEWORK_MAX_LENGTH,
  INCIDENT_MAX_LENGTH,
} from "#/domains/landing/early-access-form.mod";
import type { LandingAnalyticsConfig } from "#/domains/landing/landing-analytics.mod";
import {
  configureLandingAnalytics,
  resetLandingAnalytics,
} from "#/domains/landing/landing-analytics.mod";
import {
  EARLY_ACCESS_SAVE_FAILED_STATUS,
  EARLY_ACCESS_STORED_STATUS,
  EARLY_ACCESS_UNAVAILABLE_STATUS,
  EMAIL_EMPTY_ERROR,
  EMAIL_FIELD_LABEL,
  EMAIL_INVALID_ERROR,
  FRAMEWORK_EMPTY_ERROR,
  HONEYPOT_FIELD_LABEL,
  HONEYPOT_FIELD_NAME,
  LAST_INCIDENT_EMPTY_ERROR,
  LAST_INCIDENT_FIELD_LABEL,
  PRIMARY_CTA_LABEL,
  PRIMARY_CTA_X_LABEL,
} from "#/domains/landing/landing-labels.mod";
import { renderComponent } from "#/tests/utils/renderers/renderers.mod";

const ONE_EXTRA_CHARACTER = 1;

vi.mock(import("#/domains/landing/early-access.mod"), () => ({
  requestEarlyAccess: vi.fn(),
}));

afterEach(() => {
  resetLandingAnalytics();
  vi.mocked(requestEarlyAccess).mockReset();
});

function listenLandingEvents() {
  const sink = {
    capture: vi.fn<NonNullable<LandingAnalyticsConfig["capture"]>>(),
  };
  configureLandingAnalytics({
    debug: false,
    capture: sink.capture,
  });
  return sink;
}

const FRAMEWORK_FIELD_NAME = "Which agent or framework do you use? (required)";

test("an empty design-partner submit shows field errors and moves focus", async () => {
  const sink = listenLandingEvents();
  const { user } = renderComponent(
    <DesignPartnerForm contactUrl="" isAvailable privacyContactEmail="" />,
  );

  await user.click(screen.getByRole("button", { name: PRIMARY_CTA_LABEL }));

  expect(screen.getByText(EMAIL_EMPTY_ERROR)).toBeVisible();
  expect(screen.getByText(FRAMEWORK_EMPTY_ERROR)).toBeVisible();
  expect(screen.getByText(LAST_INCIDENT_EMPTY_ERROR)).toBeVisible();
  expect(
    screen.getByRole("textbox", { name: EMAIL_FIELD_LABEL }),
  ).toHaveFocus();
  expect(requestEarlyAccess).not.toHaveBeenCalled();
  expect(
    screen.queryByText(EARLY_ACCESS_UNAVAILABLE_STATUS),
  ).not.toBeInTheDocument();
  const eventNameIndex = 0;
  const propertiesIndex = 1;
  const formErrorOnce = 1;
  const formErrorCalls = sink.capture.mock.calls.filter(
    (call) => call[eventNameIndex] === "form_error",
  );
  expect(formErrorCalls).toHaveLength(formErrorOnce);
  expect(formErrorCalls[eventNameIndex]?.[propertiesIndex]).toStrictEqual({
    error_type: "empty_email",
    form: "design_partner",
  });
});

test("pending design-partner edits cannot change the saved values", async () => {
  const response = Promise.withResolvers<EarlyAccessResult>();
  vi.mocked(requestEarlyAccess).mockReturnValue(response.promise);
  const input: EarlyAccessInput = {
    email: "first@company.com",
    form: "design_partner",
    framework: "Claude Code",
    honeypot: "",
    incident: "The agent dropped a staging table.",
  };
  const { user } = renderComponent(
    <DesignPartnerForm contactUrl="" isAvailable privacyContactEmail="" />,
  );
  const email = screen.getByRole("textbox", { name: EMAIL_FIELD_LABEL });
  const framework = screen.getByRole("textbox", { name: FRAMEWORK_FIELD_NAME });
  const incident = screen.getByRole("textbox", {
    name: LAST_INCIDENT_FIELD_LABEL,
  });
  await user.type(email, input.email);
  await user.type(framework, input.framework);
  await user.type(incident, input.incident);
  await user.click(screen.getByRole("button", { name: PRIMARY_CTA_LABEL }));

  await user.type(email, "changed");
  await user.type(framework, "changed");
  await user.type(incident, "changed");
  expect(email).toHaveValue(input.email);
  expect(framework).toHaveValue(input.framework);
  expect(incident).toHaveValue(input.incident);
  expect(email).toHaveAttribute("readonly");
  expect(framework).toHaveAttribute("readonly");
  expect(incident).toHaveAttribute("readonly");
  expect(email).not.toBeDisabled();
  expect(framework).not.toBeDisabled();
  expect(incident).not.toBeDisabled();
  expect(requestEarlyAccess).toHaveBeenCalledExactlyOnceWith(input);

  await act(async () => {
    response.resolve({ stored: true });
    await response.promise;
  });

  expect(screen.getByRole("status")).toHaveTextContent(
    EARLY_ACCESS_STORED_STATUS,
  );
  expect(email).toHaveValue(input.email);
  expect(framework).toHaveValue(input.framework);
  expect(incident).toHaveValue(input.incident);
  expect(email).toHaveAttribute("readonly");
  expect(framework).toHaveAttribute("readonly");
  expect(incident).toHaveAttribute("readonly");
});

test.each([
  {
    field: EMAIL_FIELD_LABEL,
    value: `a@${"b".repeat(EMAIL_MAX_LENGTH - "a@.com".length + ONE_EXTRA_CHARACTER)}.com`,
    error: `Use an email address with ${EMAIL_MAX_LENGTH} characters or fewer.`,
  },
  {
    field: EMAIL_FIELD_LABEL,
    value: "name@@company.com",
    error: EMAIL_INVALID_ERROR,
  },
  {
    field: FRAMEWORK_FIELD_NAME,
    value: "x".repeat(FRAMEWORK_MAX_LENGTH + ONE_EXTRA_CHARACTER),
    error: `Use a framework name with ${FRAMEWORK_MAX_LENGTH} characters or fewer.`,
  },
  {
    field: LAST_INCIDENT_FIELD_LABEL,
    value: "x".repeat(INCIDENT_MAX_LENGTH + ONE_EXTRA_CHARACTER),
    error: `Use an incident description with ${INCIDENT_MAX_LENGTH} characters or fewer.`,
  },
  {
    field: FRAMEWORK_FIELD_NAME,
    value: " ".repeat(ONE_EXTRA_CHARACTER),
    error: FRAMEWORK_EMPTY_ERROR,
  },
])(
  "invalid design-partner $field value $value shows a field correction",
  async ({ field, value, error }) => {
    vi.mocked(requestEarlyAccess).mockResolvedValue({ stored: true });
    const { user } = renderComponent(
      <DesignPartnerForm contactUrl="" isAvailable privacyContactEmail="" />,
    );
    await user.type(
      screen.getByRole("textbox", { name: EMAIL_FIELD_LABEL }),
      "name@company.com",
    );
    await user.type(
      screen.getByRole("textbox", { name: FRAMEWORK_FIELD_NAME }),
      "Claude Code",
    );
    await user.type(
      screen.getByRole("textbox", { name: LAST_INCIDENT_FIELD_LABEL }),
      "The agent dropped a staging table.",
    );
    const input = screen.getByRole("textbox", { name: field });
    // eslint-disable-next-line testing-library/prefer-user-event -- A programmatic value can exceed maxLength, unlike keyboard input.
    fireEvent.change(input, { target: { value } });
    await user.click(screen.getByRole("button", { name: PRIMARY_CTA_LABEL }));

    expect(screen.getByText(error)).toBeVisible();
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAccessibleDescription(expect.stringContaining(error));
    expect(input).toHaveFocus();
    expect(requestEarlyAccess).not.toHaveBeenCalled();
  },
);

test("a stored design-partner submit counts as a conversion once", async () => {
  vi.mocked(requestEarlyAccess).mockResolvedValue({ stored: true });
  const sink = listenLandingEvents();
  const { user } = renderComponent(
    <DesignPartnerForm contactUrl="" isAvailable privacyContactEmail="" />,
  );

  await user.type(
    screen.getByRole("textbox", { name: EMAIL_FIELD_LABEL }),
    "name@company.com",
  );
  await user.type(
    screen.getByRole("textbox", { name: FRAMEWORK_FIELD_NAME }),
    "Claude Code",
  );
  await user.type(
    screen.getByRole("textbox", { name: LAST_INCIDENT_FIELD_LABEL }),
    "The agent dropped a staging table.",
  );
  await user.click(screen.getByRole("button", { name: PRIMARY_CTA_LABEL }));

  expect(screen.getByRole("status")).toHaveTextContent(
    EARLY_ACCESS_STORED_STATUS,
  );
  expect(requestEarlyAccess).toHaveBeenCalledExactlyOnceWith({
    email: "name@company.com",
    form: "design_partner",
    framework: "Claude Code",
    honeypot: "",
    incident: "The agent dropped a staging table.",
  });
  expect(sink.capture).toHaveBeenCalledWith("form_started", {
    form: "design_partner",
  });
  expect(sink.capture).toHaveBeenCalledWith("form_submitted", {
    form: "design_partner",
    framework: "claude_code",
  });
  expect(
    screen.getByRole("button", { name: PRIMARY_CTA_LABEL }),
  ).toHaveAttribute("aria-disabled", "true");
  await waitFor(() => {
    expect(screen.getByRole("status")).toHaveFocus();
  });
  expect(JSON.stringify(sink.capture.mock.calls)).not.toContain(
    "name@company.com",
  );
  expect(JSON.stringify(sink.capture.mock.calls)).not.toContain("Claude Code");
});

test("a rejected design-partner save fires form_error", async () => {
  vi.mocked(requestEarlyAccess).mockResolvedValue({
    reason: "server",
    stored: false,
  });
  const sink = listenLandingEvents();
  const { user } = renderComponent(
    <DesignPartnerForm contactUrl="" isAvailable privacyContactEmail="" />,
  );

  await user.type(
    screen.getByRole("textbox", { name: EMAIL_FIELD_LABEL }),
    "name@company.com",
  );
  await user.type(
    screen.getByRole("textbox", { name: FRAMEWORK_FIELD_NAME }),
    "Claude Code",
  );
  await user.type(
    screen.getByRole("textbox", { name: LAST_INCIDENT_FIELD_LABEL }),
    "The agent dropped a staging table.",
  );
  await user.click(screen.getByRole("button", { name: PRIMARY_CTA_LABEL }));

  expect(screen.getByRole("status")).toHaveTextContent(
    EARLY_ACCESS_SAVE_FAILED_STATUS,
  );
  expect(sink.capture).toHaveBeenCalledWith("form_error", {
    error_type: "server",
    form: "design_partner",
  });
  expect(sink.capture).not.toHaveBeenCalledWith(
    "form_submitted",
    expect.anything(),
  );
});

test("a network design-partner save fires form_error with network", async () => {
  vi.mocked(requestEarlyAccess).mockResolvedValue({
    reason: "network",
    stored: false,
  });
  const sink = listenLandingEvents();
  const { user } = renderComponent(
    <DesignPartnerForm contactUrl="" isAvailable privacyContactEmail="" />,
  );

  await user.type(
    screen.getByRole("textbox", { name: EMAIL_FIELD_LABEL }),
    "name@company.com",
  );
  await user.type(
    screen.getByRole("textbox", { name: FRAMEWORK_FIELD_NAME }),
    "Claude Code",
  );
  await user.type(
    screen.getByRole("textbox", { name: LAST_INCIDENT_FIELD_LABEL }),
    "The agent dropped a staging table.",
  );
  await user.click(screen.getByRole("button", { name: PRIMARY_CTA_LABEL }));

  expect(sink.capture).toHaveBeenCalledWith("form_error", {
    error_type: "network",
    form: "design_partner",
  });
});

test("an unavailable design-partner form does not pretend to accept", async () => {
  const sink = listenLandingEvents();
  const { user } = renderComponent(
    <DesignPartnerForm
      contactUrl=""
      isAvailable={false}
      privacyContactEmail=""
    />,
  );

  expect(screen.getByText(EARLY_ACCESS_UNAVAILABLE_STATUS)).toBeVisible();
  expect(
    screen.queryByRole("button", { name: PRIMARY_CTA_LABEL }),
  ).not.toBeInTheDocument();
  expect(sink.capture).not.toHaveBeenCalled();
  await user.click(screen.getByRole("link", { name: PRIMARY_CTA_X_LABEL }));
  expect(sink.capture).toHaveBeenCalledExactlyOnceWith("form_unavailable", {
    form: "design_partner",
  });
  expect(requestEarlyAccess).not.toHaveBeenCalled();
});

test("the design-partner honeypot stays out of the accessibility tree and tab order", () => {
  renderComponent(
    <DesignPartnerForm contactUrl="" isAvailable privacyContactEmail="" />,
  );

  expect(
    screen.queryByRole("textbox", { name: HONEYPOT_FIELD_LABEL }),
  ).not.toBeInTheDocument();
  expect(screen.getByLabelText(HONEYPOT_FIELD_LABEL)).toHaveAttribute(
    "tabindex",
    "-1",
  );
  expect(screen.getByLabelText(HONEYPOT_FIELD_LABEL)).toHaveAttribute(
    "name",
    HONEYPOT_FIELD_NAME,
  );
});

test("design-partner fields accept the limits and prevent further typing", async () => {
  vi.mocked(requestEarlyAccess).mockResolvedValue({ stored: true });
  const input: EarlyAccessInput = {
    email: `a@${"b".repeat(EMAIL_MAX_LENGTH - "a@.com".length)}.com`,
    form: "design_partner",
    framework: "x".repeat(FRAMEWORK_MAX_LENGTH),
    honeypot: "",
    incident: "x".repeat(INCIDENT_MAX_LENGTH),
  };
  const { user } = renderComponent(
    <DesignPartnerForm contactUrl="" isAvailable privacyContactEmail="" />,
  );
  const email = screen.getByRole("textbox", { name: EMAIL_FIELD_LABEL });
  const framework = screen.getByRole("textbox", { name: FRAMEWORK_FIELD_NAME });
  const incident = screen.getByRole("textbox", {
    name: LAST_INCIDENT_FIELD_LABEL,
  });
  await user.click(email);
  await user.paste(input.email);
  await user.type(email, "x");
  await user.click(framework);
  await user.paste(input.framework);
  await user.type(framework, "x");
  await user.click(incident);
  await user.paste(input.incident);
  await user.type(incident, "x");
  expect(email).toHaveValue(input.email);
  expect(framework).toHaveValue(input.framework);
  expect(incident).toHaveValue(input.incident);
  await user.click(screen.getByRole("button", { name: PRIMARY_CTA_LABEL }));

  expect(requestEarlyAccess).toHaveBeenCalledExactlyOnceWith(input);
  expect(screen.getByRole("status")).toHaveTextContent(
    EARLY_ACCESS_STORED_STATUS,
  );
});
