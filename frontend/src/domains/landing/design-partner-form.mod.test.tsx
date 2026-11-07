import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import posthog from "posthog-js";
import { afterEach, expect, test, vi } from "vitest";

import { DesignPartnerForm } from "#/domains/landing/design-partner-form.mod";
import type { EarlyAccessResult } from "#/domains/landing/early-access.mod";
import { requestEarlyAccess } from "#/domains/landing/early-access.mod";
import type { EarlyAccessInput } from "#/domains/landing/early-access-form.mod";
import {
  EMAIL_MAX_LENGTH,
  FRAMEWORK_MAX_LENGTH,
  INCIDENT_MAX_LENGTH,
} from "#/domains/landing/early-access-form.mod";
import { renderComponent } from "#/tests/utils/renderers/renderers.mod";

const ONE_EXTRA_CHARACTER = 1;

vi.mock(import("#/domains/landing/early-access.mod"), () => ({
  requestEarlyAccess: vi.fn(),
}));

afterEach(() => {
  vi.mocked(requestEarlyAccess).mockReset();
});

const FRAMEWORK_FIELD_NAME = "Which agent or framework do you use? (required)";

test("an empty design-partner submit shows field errors and moves focus", async () => {
  const capture = vi
    .spyOn(posthog, "capture")
    .mockImplementation(vi.fn<typeof posthog.capture>());
  const { user } = renderComponent(
    <DesignPartnerForm privacyContactEmail="owner@actalog.test" />,
  );

  expect(
    screen.getByRole("textbox", { name: FRAMEWORK_FIELD_NAME }),
  ).not.toHaveAttribute("aria-describedby");
  expect(
    screen.getByRole("textbox", {
      name: "What was the last agent mistake that cost you time? (required)",
    }),
  ).not.toHaveAttribute("aria-describedby");

  await user.click(
    screen.getByRole("button", { name: "Talk about your last incident" }),
  );

  expect(
    screen.getByRole("textbox", { name: FRAMEWORK_FIELD_NAME }),
  ).toHaveAttribute("aria-describedby", "partner-framework-error");
  expect(
    screen.getByRole("textbox", {
      name: "What was the last agent mistake that cost you time? (required)",
    }),
  ).toHaveAttribute("aria-describedby", "partner-incident-error");
  expect(screen.getByText("Enter an email address.")).toBeVisible();
  expect(
    screen.getByText("Say which agent or framework you use."),
  ).toBeVisible();
  expect(
    screen.getByText("Describe the last agent mistake that cost you time."),
  ).toBeVisible();
  expect(
    screen.getByRole("textbox", { name: "Email (required)" }),
  ).toHaveFocus();
  expect(requestEarlyAccess).not.toHaveBeenCalled();
  const eventNameIndex = 0;
  const propertiesIndex = 1;
  const formErrorOnce = 1;
  const formErrorCalls = capture.mock.calls.filter(
    (call) => call[eventNameIndex] === "form_error",
  );
  expect(formErrorCalls).toHaveLength(formErrorOnce);
  expect(formErrorCalls[eventNameIndex]?.[propertiesIndex]).toStrictEqual({
    error_type: "empty_email",
    form: "design_partner",
  });
  await user.type(
    screen.getByRole("textbox", { name: "Email (required)" }),
    "name@company.com",
  );
  await user.click(
    screen.getByRole("button", { name: "Talk about your last incident" }),
  );
  expect(
    screen.getByRole("textbox", { name: FRAMEWORK_FIELD_NAME }),
  ).toHaveFocus();
  expect(capture).toHaveBeenLastCalledWith("form_error", {
    error_type: "empty_framework",
    form: "design_partner",
  });
  await user.type(
    screen.getByRole("textbox", { name: FRAMEWORK_FIELD_NAME }),
    "Claude Code",
  );
  await user.click(
    screen.getByRole("button", { name: "Talk about your last incident" }),
  );
  expect(
    screen.getByRole("textbox", {
      name: "What was the last agent mistake that cost you time? (required)",
    }),
  ).toHaveFocus();
  expect(capture).toHaveBeenLastCalledWith("form_error", {
    error_type: "empty_incident",
    form: "design_partner",
  });
  expect(requestEarlyAccess).not.toHaveBeenCalled();
});

test("design-partner submission trims fields and blocks synchronous duplicate submits", async () => {
  const response = Promise.withResolvers<EarlyAccessResult>();
  vi.mocked(requestEarlyAccess).mockReturnValue(response.promise);
  const input: EarlyAccessInput = {
    email: "name@company.com",
    form: "design_partner",
    framework: "Claude Code",
    companyWebsite: "bot",
    incident: "A table was dropped.",
  };
  const { user } = renderComponent(
    <DesignPartnerForm privacyContactEmail="owner@actalog.test" />,
  );
  await user.type(
    screen.getByRole("textbox", { name: "Email (required)" }),
    input.email,
  );
  await user.type(
    screen.getByRole("textbox", { name: FRAMEWORK_FIELD_NAME }),
    ` ${input.framework} `,
  );
  await user.type(
    screen.getByRole("textbox", {
      name: "What was the last agent mistake that cost you time? (required)",
    }),
    ` ${input.incident} `,
  );
  await user.type(
    screen.getByLabelText("Leave this field empty"),
    input.companyWebsite,
  );
  const form = screen.getByRole("form", { name: "Help shape it" });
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

test("pending design-partner edits cannot change the saved values", async () => {
  const capture = vi
    .spyOn(posthog, "capture")
    .mockImplementation(vi.fn<typeof posthog.capture>());
  const response = Promise.withResolvers<EarlyAccessResult>();
  vi.mocked(requestEarlyAccess).mockReturnValue(response.promise);
  const input: EarlyAccessInput = {
    email: "first@company.com",
    form: "design_partner",
    framework: "Claude Code",
    companyWebsite: "",
    incident: "The agent dropped a staging table.",
  };
  const { user } = renderComponent(
    <DesignPartnerForm privacyContactEmail="owner@actalog.test" />,
  );
  const email = screen.getByRole("textbox", { name: "Email (required)" });
  const framework = screen.getByRole("textbox", { name: FRAMEWORK_FIELD_NAME });
  const incident = screen.getByRole("textbox", {
    name: "What was the last agent mistake that cost you time? (required)",
  });
  await user.type(email, input.email);
  await user.type(framework, input.framework);
  await user.type(incident, input.incident);
  await user.click(
    screen.getByRole("button", { name: "Talk about your last incident" }),
  );

  await user.click(screen.getByRole("button", { name: "Sending…" }));
  expect(capture).not.toHaveBeenCalledWith("form_submitted", expect.anything());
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
    "Thanks. We stored this on the early access list.",
  );
  expect(email).toHaveValue(input.email);
  expect(framework).toHaveValue(input.framework);
  expect(incident).toHaveValue(input.incident);
  expect(email).toHaveAttribute("readonly");
  expect(framework).toHaveAttribute("readonly");
  expect(incident).toHaveAttribute("readonly");
  expect(capture).toHaveBeenCalledWith("form_started", {
    form: "design_partner",
  });
  expect(capture).toHaveBeenCalledWith("form_submitted", {
    form: "design_partner",
    framework: "claude_code",
  });
  expect(
    screen.getByRole("button", { name: "Talk about your last incident" }),
  ).toHaveAttribute("aria-disabled", "true");
  await waitFor(() => {
    expect(screen.getByRole("status")).toHaveFocus();
  });
  expect(JSON.stringify(capture.mock.calls)).not.toContain(input.email);
  expect(JSON.stringify(capture.mock.calls)).not.toContain(input.framework);
  await user.click(
    screen.getByRole("button", { name: "Talk about your last incident" }),
  );
  expect(requestEarlyAccess).toHaveBeenCalledExactlyOnceWith(input);
  const eventNameIndex = 0;
  const formStartedOnce = 1;
  expect(
    capture.mock.calls.filter(
      (call) => call[eventNameIndex] === "form_started",
    ),
  ).toHaveLength(formStartedOnce);
  const formSubmittedOnce = 1;
  expect(
    capture.mock.calls.filter(
      (call) => call[eventNameIndex] === "form_submitted",
    ),
  ).toHaveLength(formSubmittedOnce);
});

test.each([
  {
    field: "Email (required)",
    value: `a@${"b".repeat(EMAIL_MAX_LENGTH - "a@.com".length + ONE_EXTRA_CHARACTER)}.com`,
    error: `Use an email address with ${EMAIL_MAX_LENGTH} characters or fewer.`,
  },
  {
    field: "Email (required)",
    value: "name@@company.com",
    error:
      "That email looks off. Check it and try again. Example: name@company.com",
  },
  {
    field: FRAMEWORK_FIELD_NAME,
    value: "x".repeat(FRAMEWORK_MAX_LENGTH + ONE_EXTRA_CHARACTER),
    error: `Use a framework name with ${FRAMEWORK_MAX_LENGTH} characters or fewer.`,
  },
  {
    field: "What was the last agent mistake that cost you time? (required)",
    value: "x".repeat(INCIDENT_MAX_LENGTH + ONE_EXTRA_CHARACTER),
    error: `Use an incident description with ${INCIDENT_MAX_LENGTH} characters or fewer.`,
  },
  {
    field: FRAMEWORK_FIELD_NAME,
    value: " ".repeat(ONE_EXTRA_CHARACTER),
    error: "Say which agent or framework you use.",
  },
])(
  "invalid design-partner $field value $value shows a field correction",
  async ({ field, value, error }) => {
    vi.mocked(requestEarlyAccess).mockResolvedValue({ stored: true });
    const { user } = renderComponent(
      <DesignPartnerForm privacyContactEmail="owner@actalog.test" />,
    );
    await user.type(
      screen.getByRole("textbox", { name: "Email (required)" }),
      "name@company.com",
    );
    await user.type(
      screen.getByRole("textbox", { name: FRAMEWORK_FIELD_NAME }),
      "Claude Code",
    );
    await user.type(
      screen.getByRole("textbox", {
        name: "What was the last agent mistake that cost you time? (required)",
      }),
      "The agent dropped a staging table.",
    );
    const input = screen.getByRole("textbox", { name: field });
    // eslint-disable-next-line testing-library/prefer-user-event -- A programmatic value can exceed maxLength, unlike keyboard input.
    fireEvent.change(input, { target: { value } });
    await user.click(
      screen.getByRole("button", { name: "Talk about your last incident" }),
    );

    expect(screen.getByText(error)).toBeVisible();
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAccessibleDescription(expect.stringContaining(error));
    expect(input).toHaveFocus();
    expect(requestEarlyAccess).not.toHaveBeenCalled();
  },
);

test("the design-partner honeypot stays out of the accessibility tree and tab order", () => {
  renderComponent(
    <DesignPartnerForm privacyContactEmail="owner@actalog.test" />,
  );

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

test("design-partner fields accept the limits and prevent further typing", async () => {
  vi.mocked(requestEarlyAccess).mockResolvedValue({ stored: true });
  const input: EarlyAccessInput = {
    email: `a@${"b".repeat(EMAIL_MAX_LENGTH - "a@.com".length)}.com`,
    form: "design_partner",
    framework: "x".repeat(FRAMEWORK_MAX_LENGTH),
    companyWebsite: "",
    incident: "x".repeat(INCIDENT_MAX_LENGTH),
  };
  const { user } = renderComponent(
    <DesignPartnerForm privacyContactEmail="owner@actalog.test" />,
  );
  const email = screen.getByRole("textbox", { name: "Email (required)" });
  const framework = screen.getByRole("textbox", { name: FRAMEWORK_FIELD_NAME });
  const incident = screen.getByRole("textbox", {
    name: "What was the last agent mistake that cost you time? (required)",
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
  await user.click(
    screen.getByRole("button", { name: "Talk about your last incident" }),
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
  "a $reason design-partner failure remains visible during retry",
  async ({ reason, errorType }) => {
    const response = Promise.withResolvers<EarlyAccessResult>();
    vi.mocked(requestEarlyAccess)
      .mockResolvedValueOnce({ reason, stored: false })
      .mockReturnValueOnce(response.promise);
    const capture = vi
      .spyOn(posthog, "capture")
      .mockImplementation(vi.fn<typeof posthog.capture>());
    const input: EarlyAccessInput = {
      email: "name@company.com",
      form: "design_partner",
      framework: "Claude Code",
      companyWebsite: "",
      incident: "The agent dropped a staging table.",
    };
    const { user } = renderComponent(
      <DesignPartnerForm privacyContactEmail="owner@actalog.test" />,
    );
    const email = screen.getByRole("textbox", { name: "Email (required)" });
    await user.type(email, input.email);
    await user.type(
      screen.getByRole("textbox", { name: FRAMEWORK_FIELD_NAME }),
      input.framework,
    );
    await user.type(
      screen.getByRole("textbox", {
        name: "What was the last agent mistake that cost you time? (required)",
      }),
      input.incident,
    );
    const submit = screen.getByRole("button", {
      name: "Talk about your last incident",
    });
    await user.click(submit);
    expect(email).not.toHaveAttribute("readonly");
    expect(submit).toHaveAttribute("aria-disabled", "false");
    expect(capture).toHaveBeenCalledWith("form_error", {
      error_type: errorType,
      form: "design_partner",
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
    expect(capture).not.toHaveBeenCalledWith(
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
    expect(capture).toHaveBeenCalledWith("form_submitted", {
      form: "design_partner",
      framework: "claude_code",
    });
    const saveAttempts = 2;
    expect(requestEarlyAccess).toHaveBeenCalledTimes(saveAttempts);
    expect(requestEarlyAccess).toHaveBeenLastCalledWith(input);
  },
);
