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
    <WaitlistForm privacyContactEmail="owner@actalog.test" />,
  );

  await user.click(
    screen.getByRole("button", { name: "Tell me when it is ready" }),
  );

  expect(screen.getByText("Enter an email address.")).toBeVisible();
  expect(
    screen.getByRole("textbox", { name: "Email (required)" }),
  ).toHaveAttribute("aria-invalid", "true");
  expect(
    screen.getByRole("textbox", { name: "Email (required)" }),
  ).toHaveFocus();
  expect(
    screen.queryByText(
      "Early access is not open yet. Reach us on X or LinkedIn.",
    ),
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
      <WaitlistForm privacyContactEmail="owner@actalog.test" />,
    );

    await user.type(
      screen.getByRole("textbox", { name: "Email (required)" }),
      email,
    );
    await user.click(
      screen.getByRole("button", { name: "Tell me when it is ready" }),
    );

    expect(
      screen.getByText(
        "That email looks off. Check it and try again. Example: name@company.com",
      ),
    ).toBeVisible();
    expect(requestEarlyAccess).not.toHaveBeenCalled();
  },
);

test("waitlist submission trims its framework and blocks synchronous duplicate submits", async () => {
  const response = Promise.withResolvers<EarlyAccessResult>();
  vi.mocked(requestEarlyAccess).mockReturnValue(response.promise);
  const input: EarlyAccessInput = {
    email: "name@company.com",
    form: "waitlist",
    framework: "Cursor",
    companyWebsite: "bot",
  };
  const { user } = renderComponent(
    <WaitlistForm privacyContactEmail="owner@actalog.test" />,
  );
  await user.type(
    screen.getByRole("textbox", { name: "Email (required)" }),
    input.email,
  );
  await user.type(
    screen.getByRole("combobox", {
      name: "Which agent or framework do you use? (optional)",
    }),
    ` ${input.framework} `,
  );
  await user.type(
    screen.getByLabelText("Leave this field empty"),
    input.companyWebsite,
  );
  const form = screen.getByRole("form", {
    name: "Get notified when it works with your stack",
  });
  expect.assert(form instanceof HTMLFormElement);
  act(() => {
    form.requestSubmit();
    form.requestSubmit();
  });
  await waitFor(() => {
    expect(requestEarlyAccess).toHaveBeenCalledExactlyOnceWith(input);
  });
  await act(async () => {
    response.resolve({ stored: true });
    await response.promise;
  });
});

test("pending waitlist edits cannot change the saved values", async () => {
  const sink = listenLandingEvents();
  const response = Promise.withResolvers<EarlyAccessResult>();
  vi.mocked(requestEarlyAccess).mockReturnValue(response.promise);
  const input: EarlyAccessInput = {
    email: "first@company.com",
    form: "waitlist",
    framework: "Claude Code",
    companyWebsite: "",
  };
  const { user } = renderComponent(
    <WaitlistForm privacyContactEmail="owner@actalog.test" />,
  );
  const email = screen.getByRole("textbox", { name: "Email (required)" });
  const framework = screen.getByRole("combobox", {
    name: "Which agent or framework do you use? (optional)",
  });
  await user.type(email, input.email);
  await user.type(framework, input.framework);
  await user.click(
    screen.getByRole("button", { name: "Tell me when it is ready" }),
  );

  await user.click(screen.getByRole("button", { name: "Sending…" }));
  expect(sink.capture).not.toHaveBeenCalledWith(
    "form_submitted",
    expect.anything(),
  );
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
    "Thanks. We stored this on the early access list.",
  );
  expect(email).toHaveValue(input.email);
  expect(framework).toHaveValue(input.framework);
  expect(email).toHaveAttribute("readonly");
  expect(framework).toHaveAttribute("readonly");
  await user.click(
    screen.getByRole("button", { name: "Tell me when it is ready" }),
  );
  expect(requestEarlyAccess).toHaveBeenCalledExactlyOnceWith(input);
  const eventNameIndex = 0;
  const formStartedOnce = 1;
  expect(
    sink.capture.mock.calls.filter(
      (call) => call[eventNameIndex] === "form_started",
    ),
  ).toHaveLength(formStartedOnce);
});

test.each([
  {
    field: "Email (required)",
    value: `a@${"b".repeat(EMAIL_MAX_LENGTH - "a@.com".length + ONE_EXTRA_CHARACTER)}.com`,
    error: `Use an email address with ${EMAIL_MAX_LENGTH} characters or fewer.`,
  },
  {
    field: "Which agent or framework do you use? (optional)",
    value: "x".repeat(FRAMEWORK_MAX_LENGTH + ONE_EXTRA_CHARACTER),
    error: `Use a framework name with ${FRAMEWORK_MAX_LENGTH} characters or fewer.`,
  },
])(
  "an oversized waitlist $field shows a field correction",
  async ({ field, value, error }) => {
    vi.mocked(requestEarlyAccess).mockResolvedValue({ stored: true });
    const { user } = renderComponent(
      <WaitlistForm privacyContactEmail="owner@actalog.test" />,
    );
    await user.type(
      screen.getByRole("textbox", { name: "Email (required)" }),
      "name@company.com",
    );
    const input = screen.getByLabelText(field);
    // eslint-disable-next-line testing-library/prefer-user-event -- A programmatic value can exceed maxLength, unlike keyboard input.
    fireEvent.change(input, { target: { value } });
    await user.click(
      screen.getByRole("button", { name: "Tell me when it is ready" }),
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
    <WaitlistForm privacyContactEmail="owner@actalog.test" />,
  );

  await user.type(
    screen.getByRole("textbox", { name: "Email (required)" }),
    "name@company.com",
  );
  await user.click(
    screen.getByRole("button", { name: "Tell me when it is ready" }),
  );

  expect(screen.getByRole("status")).toHaveTextContent(
    "Thanks. We stored this on the early access list.",
  );
  expect(requestEarlyAccess).toHaveBeenCalledExactlyOnceWith({
    email: "name@company.com",
    form: "waitlist",
    framework: "",
    companyWebsite: "",
  });
  expect(sink.capture).toHaveBeenCalledWith("form_started", {
    form: "waitlist",
  });
  expect(sink.capture).toHaveBeenCalledWith("form_submitted", {
    form: "waitlist",
    framework: "none",
  });
  expect(
    screen.getByRole("button", { name: "Tell me when it is ready" }),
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
    <WaitlistForm privacyContactEmail="owner@actalog.test" />,
  );

  await user.type(
    screen.getByRole("textbox", { name: "Email (required)" }),
    "name@company.com",
  );
  await user.click(
    screen.getByRole("button", { name: "Tell me when it is ready" }),
  );

  expect(screen.getByRole("status")).toHaveTextContent(
    "We could not save that. Try again, or reach us on X or LinkedIn.",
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

test("the waitlist honeypot stays out of the accessibility tree and tab order", () => {
  renderComponent(<WaitlistForm privacyContactEmail="owner@actalog.test" />);

  expect(
    screen.queryByRole("textbox", { name: "Leave this field empty" }),
  ).not.toBeInTheDocument();
  expect(screen.getByLabelText("Leave this field empty")).toHaveAttribute(
    "tabindex",
    "-1",
  );
  expect(screen.getByLabelText("Leave this field empty")).toHaveAttribute(
    "name",
    "companyWebsite",
  );
});

test("waitlist fields accept the limits and prevent further typing", async () => {
  vi.mocked(requestEarlyAccess).mockResolvedValue({ stored: true });
  const input: EarlyAccessInput = {
    email: `a@${"b".repeat(EMAIL_MAX_LENGTH - "a@.com".length)}.com`,
    form: "waitlist",
    framework: "x".repeat(FRAMEWORK_MAX_LENGTH),
    companyWebsite: "",
  };
  const { user } = renderComponent(
    <WaitlistForm privacyContactEmail="owner@actalog.test" />,
  );
  const email = screen.getByRole("textbox", { name: "Email (required)" });
  const framework = screen.getByRole("combobox", {
    name: "Which agent or framework do you use? (optional)",
  });
  await user.click(email);
  await user.paste(input.email);
  await user.type(email, "x");
  await user.click(framework);
  await user.paste(input.framework);
  await user.type(framework, "x");
  expect(email).toHaveValue(input.email);
  expect(framework).toHaveValue(input.framework);
  await user.click(
    screen.getByRole("button", { name: "Tell me when it is ready" }),
  );

  expect(requestEarlyAccess).toHaveBeenCalledExactlyOnceWith(input);
  expect(screen.getByRole("status")).toHaveTextContent(
    "Thanks. We stored this on the early access list.",
  );
});

test.each([
  { reason: "invalid", errorType: "validation" },
  { reason: "server", errorType: "server" },
  { reason: "network", errorType: "network" },
] as const)(
  "a $reason waitlist failure remains visible during retry",
  async ({ reason, errorType }) => {
    const response = Promise.withResolvers<EarlyAccessResult>();
    vi.mocked(requestEarlyAccess)
      .mockResolvedValueOnce({ reason, stored: false })
      .mockReturnValueOnce(response.promise);
    const sink = listenLandingEvents();
    const input: EarlyAccessInput = {
      email: "name@company.com",
      form: "waitlist",
      framework: "",
      companyWebsite: "",
    };
    const { user } = renderComponent(
      <WaitlistForm privacyContactEmail="owner@actalog.test" />,
    );
    const email = screen.getByRole("textbox", { name: "Email (required)" });
    await user.type(email, input.email);
    const submit = screen.getByRole("button", {
      name: "Tell me when it is ready",
    });
    await user.click(submit);
    expect(email).not.toHaveAttribute("readonly");
    expect(submit).toHaveAttribute("aria-disabled", "false");
    expect(sink.capture).toHaveBeenCalledWith("form_error", {
      error_type: errorType,
      form: "waitlist",
    });
    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveFocus();
    });
    await user.click(submit);
    expect(submit).toHaveTextContent("Sending…");
    expect(submit).toHaveAttribute("aria-disabled", "true");
    expect(email).toHaveAttribute("readonly");
    expect(screen.getByRole("status")).toHaveTextContent(
      "We could not save that. Try again, or reach us on X or LinkedIn.",
    );
    expect(sink.capture).not.toHaveBeenCalledWith(
      "form_submitted",
      expect.anything(),
    );
    await act(async () => {
      response.resolve({ stored: true });
      await response.promise;
    });
    expect(screen.getByRole("status")).toHaveTextContent(
      "Thanks. We stored this on the early access list.",
    );
    expect(sink.capture).toHaveBeenCalledWith("form_submitted", {
      form: "waitlist",
      framework: "none",
    });
    const saveAttempts = 2;
    expect(requestEarlyAccess).toHaveBeenCalledTimes(saveAttempts);
    expect(requestEarlyAccess).toHaveBeenLastCalledWith(input);
  },
);
