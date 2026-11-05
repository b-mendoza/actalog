import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";

import type {
  EarlyAccessInput,
  EarlyAccessResult,
} from "#/domains/landing/early-access.mod";
import { requestEarlyAccess } from "#/domains/landing/early-access.mod";
import {
  EMAIL_MAX_LENGTH,
  FRAMEWORK_MAX_LENGTH,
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
  FOUNDER_X_LABEL,
  FRAMEWORK_FIELD_OPTIONAL_LABEL,
  HONEYPOT_FIELD_LABEL,
  HONEYPOT_FIELD_NAME,
  WAITLIST_SUBMIT_LABEL,
} from "#/domains/landing/landing-labels.mod";
import { WaitlistForm } from "#/domains/landing/waitlist-form.mod";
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

test("an empty waitlist submit shows the empty-email error and moves focus", async () => {
  const sink = listenLandingEvents();
  const { user } = renderComponent(
    <WaitlistForm isAvailable privacyContactEmail="" />,
  );

  await user.click(screen.getByRole("button", { name: WAITLIST_SUBMIT_LABEL }));

  expect(screen.getByText(EMAIL_EMPTY_ERROR)).toBeVisible();
  expect(
    screen.getByRole("textbox", { name: EMAIL_FIELD_LABEL }),
  ).toHaveAttribute("aria-invalid", "true");
  expect(
    screen.getByRole("textbox", { name: EMAIL_FIELD_LABEL }),
  ).toHaveFocus();
  expect(
    screen.queryByText(EARLY_ACCESS_UNAVAILABLE_STATUS),
  ).not.toBeInTheDocument();
  expect(requestEarlyAccess).not.toHaveBeenCalled();
  expect(sink.capture).toHaveBeenCalledWith("form_error", {
    error_type: "empty_email",
    form: "waitlist",
  });
});

test.each(["not-an-email", "name@@company.com"])(
  "an invalid waitlist email %s shows a correction hint",
  async (email) => {
    vi.mocked(requestEarlyAccess).mockResolvedValue({ stored: true });
    const { user } = renderComponent(
      <WaitlistForm isAvailable privacyContactEmail="" />,
    );

    await user.type(
      screen.getByRole("textbox", { name: EMAIL_FIELD_LABEL }),
      email,
    );
    await user.click(
      screen.getByRole("button", { name: WAITLIST_SUBMIT_LABEL }),
    );

    expect(screen.getByText(EMAIL_INVALID_ERROR)).toBeVisible();
    expect(requestEarlyAccess).not.toHaveBeenCalled();
  },
);

test("pending waitlist edits cannot change the saved values", async () => {
  const response = Promise.withResolvers<EarlyAccessResult>();
  vi.mocked(requestEarlyAccess).mockReturnValue(response.promise);
  const input: EarlyAccessInput = {
    email: "first@company.com",
    form: "waitlist",
    framework: "Claude Code",
    honeypot: "",
    incident: "",
  };
  const { user } = renderComponent(
    <WaitlistForm isAvailable privacyContactEmail="" />,
  );
  const email = screen.getByRole("textbox", { name: EMAIL_FIELD_LABEL });
  const framework = screen.getByRole("combobox", {
    name: FRAMEWORK_FIELD_OPTIONAL_LABEL,
  });
  await user.type(email, input.email);
  await user.type(framework, input.framework);
  await user.click(screen.getByRole("button", { name: WAITLIST_SUBMIT_LABEL }));

  await user.type(email, "changed");
  await user.type(framework, "changed");
  expect(email).toHaveValue(input.email);
  expect(framework).toHaveValue(input.framework);
  expect(email).toHaveAttribute("readonly");
  expect(framework).toHaveAttribute("readonly");
  expect(email).not.toBeDisabled();
  expect(framework).not.toBeDisabled();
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
  expect(email).toHaveAttribute("readonly");
  expect(framework).toHaveAttribute("readonly");
});

test.each([
  {
    field: EMAIL_FIELD_LABEL,
    value: `a@${"b".repeat(EMAIL_MAX_LENGTH - "a@.com".length + ONE_EXTRA_CHARACTER)}.com`,
    error: `Use an email address with ${EMAIL_MAX_LENGTH} characters or fewer.`,
  },
  {
    field: FRAMEWORK_FIELD_OPTIONAL_LABEL,
    value: "x".repeat(FRAMEWORK_MAX_LENGTH + ONE_EXTRA_CHARACTER),
    error: `Use a framework name with ${FRAMEWORK_MAX_LENGTH} characters or fewer.`,
  },
])(
  "an oversized waitlist $field shows a field correction",
  async ({ field, value, error }) => {
    vi.mocked(requestEarlyAccess).mockResolvedValue({ stored: true });
    const { user } = renderComponent(
      <WaitlistForm isAvailable privacyContactEmail="" />,
    );
    await user.type(
      screen.getByRole("textbox", { name: EMAIL_FIELD_LABEL }),
      "name@company.com",
    );
    const input = screen.getByLabelText(field);
    // eslint-disable-next-line testing-library/prefer-user-event -- A programmatic value can exceed maxLength, unlike keyboard input.
    fireEvent.change(input, { target: { value } });
    await user.click(
      screen.getByRole("button", { name: WAITLIST_SUBMIT_LABEL }),
    );

    expect(screen.getByText(error)).toBeVisible();
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAccessibleDescription(expect.stringContaining(error));
    expect(input).toHaveFocus();
    expect(requestEarlyAccess).not.toHaveBeenCalled();
  },
);

test("a stored waitlist submit counts as a conversion once", async () => {
  vi.mocked(requestEarlyAccess).mockResolvedValue({ stored: true });
  const sink = listenLandingEvents();
  const { user } = renderComponent(
    <WaitlistForm isAvailable privacyContactEmail="" />,
  );

  await user.type(
    screen.getByRole("textbox", { name: EMAIL_FIELD_LABEL }),
    "name@company.com",
  );
  await user.click(screen.getByRole("button", { name: WAITLIST_SUBMIT_LABEL }));

  expect(screen.getByRole("status")).toHaveTextContent(
    EARLY_ACCESS_STORED_STATUS,
  );
  expect(requestEarlyAccess).toHaveBeenCalledExactlyOnceWith({
    email: "name@company.com",
    form: "waitlist",
    framework: "",
    honeypot: "",
    incident: "",
  });
  expect(sink.capture).toHaveBeenCalledWith("form_started", {
    form: "waitlist",
  });
  expect(sink.capture).toHaveBeenCalledWith("form_submitted", {
    form: "waitlist",
    framework: "none",
  });
  expect(
    screen.getByRole("button", { name: WAITLIST_SUBMIT_LABEL }),
  ).toHaveAttribute("aria-disabled", "true");
  await waitFor(() => {
    expect(screen.getByRole("status")).toHaveFocus();
  });
  expect(JSON.stringify(sink.capture.mock.calls)).not.toContain(
    "name@company.com",
  );
  expect(requestEarlyAccess).toHaveBeenCalledOnce();
  const eventNameIndex = 0;
  const formSubmittedOnce = 1;
  expect(
    sink.capture.mock.calls.filter(
      (call) => call[eventNameIndex] === "form_submitted",
    ),
  ).toHaveLength(formSubmittedOnce);
});

test("a rejected waitlist save fires form_error", async () => {
  vi.mocked(requestEarlyAccess).mockResolvedValue({
    reason: "server",
    stored: false,
  });
  const sink = listenLandingEvents();
  const { user } = renderComponent(
    <WaitlistForm isAvailable privacyContactEmail="" />,
  );

  await user.type(
    screen.getByRole("textbox", { name: EMAIL_FIELD_LABEL }),
    "name@company.com",
  );
  await user.click(screen.getByRole("button", { name: WAITLIST_SUBMIT_LABEL }));

  expect(screen.getByRole("status")).toHaveTextContent(
    EARLY_ACCESS_SAVE_FAILED_STATUS,
  );
  expect(sink.capture).toHaveBeenCalledWith("form_error", {
    error_type: "server",
    form: "waitlist",
  });
  expect(sink.capture).not.toHaveBeenCalledWith(
    "form_submitted",
    expect.anything(),
  );
});

test("an unavailable waitlist form does not pretend to accept", async () => {
  const sink = listenLandingEvents();
  const { user } = renderComponent(
    <WaitlistForm isAvailable={false} privacyContactEmail="" />,
  );

  expect(screen.getByText(EARLY_ACCESS_UNAVAILABLE_STATUS)).toBeVisible();
  expect(
    screen.queryByRole("button", { name: WAITLIST_SUBMIT_LABEL }),
  ).not.toBeInTheDocument();
  expect(sink.capture).not.toHaveBeenCalled();
  await user.click(screen.getByRole("link", { name: FOUNDER_X_LABEL }));
  expect(sink.capture).toHaveBeenCalledExactlyOnceWith("form_unavailable", {
    form: "waitlist",
  });
  expect(requestEarlyAccess).not.toHaveBeenCalled();
});

test("the waitlist honeypot stays out of the accessibility tree and tab order", () => {
  renderComponent(<WaitlistForm isAvailable privacyContactEmail="" />);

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

test("waitlist fields accept the limits and prevent further typing", async () => {
  vi.mocked(requestEarlyAccess).mockResolvedValue({ stored: true });
  const input: EarlyAccessInput = {
    email: `a@${"b".repeat(EMAIL_MAX_LENGTH - "a@.com".length)}.com`,
    form: "waitlist",
    framework: "x".repeat(FRAMEWORK_MAX_LENGTH),
    honeypot: "",
    incident: "",
  };
  const { user } = renderComponent(
    <WaitlistForm isAvailable privacyContactEmail="" />,
  );
  const email = screen.getByRole("textbox", { name: EMAIL_FIELD_LABEL });
  const framework = screen.getByRole("combobox", {
    name: FRAMEWORK_FIELD_OPTIONAL_LABEL,
  });
  await user.click(email);
  await user.paste(input.email);
  await user.type(email, "x");
  await user.click(framework);
  await user.paste(input.framework);
  await user.type(framework, "x");
  expect(email).toHaveValue(input.email);
  expect(framework).toHaveValue(input.framework);
  await user.click(screen.getByRole("button", { name: WAITLIST_SUBMIT_LABEL }));

  expect(requestEarlyAccess).toHaveBeenCalledExactlyOnceWith(input);
  expect(screen.getByRole("status")).toHaveTextContent(
    EARLY_ACCESS_STORED_STATUS,
  );
});
