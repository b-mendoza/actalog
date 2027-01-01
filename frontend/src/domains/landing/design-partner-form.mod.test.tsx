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

vi.mock(
  import("#/domains/landing/early-access.mod"),
  async (importOriginal) => {
    const original = await importOriginal();
    return {
      ...original,
      requestEarlyAccess: vi.fn(),
    };
  },
);

afterEach(() => {
  vi.mocked(requestEarlyAccess).mockReset();
  vi.restoreAllMocks();
});

const FRAMEWORK_FIELD_NAME = "Which agent or framework do you use? (required)";
const INCIDENT_FIELD_NAME =
  "What was the last agent mistake that cost you time? (required)";
const EMPTY_EMAIL_DESCRIPTION = /Enter an email address\./v;
const INVALID_EMAIL_DESCRIPTION =
  "We use this only to run the design-partner program. That email looks off. Check it and try again. Example: name@company.com";
const SAVE_ERROR =
  "We could not save that. Try again, or reach us on X or LinkedIn.";
const REFERENCE_A = "40e67ac7ecdc8cd4";

test("design-partner validation focuses the first error and reports one category per submit", async () => {
  const capture = vi
    .spyOn(posthog, "capture")
    .mockImplementation(vi.fn<typeof posthog.capture>());
  const { user } = renderComponent(
    <DesignPartnerForm privacyContactEmail="owner@actalog.test" />,
  );
  const email = screen.getByRole("textbox", { name: "Email (required)" });
  const framework = screen.getByRole("textbox", { name: FRAMEWORK_FIELD_NAME });
  const incident = screen.getByRole("textbox", { name: INCIDENT_FIELD_NAME });
  const submit = screen.getByRole("button", {
    name: "Talk about your last incident",
  });
  expect(email).toHaveAttribute("maxlength", String(EMAIL_MAX_LENGTH));
  expect(framework).toHaveAttribute("maxlength", String(FRAMEWORK_MAX_LENGTH));
  expect(incident).toHaveAttribute("maxlength", String(INCIDENT_MAX_LENGTH));

  await user.click(submit);
  expect(email).toHaveFocus();
  expect(email).toHaveAccessibleDescription(EMPTY_EMAIL_DESCRIPTION);
  expect(framework).toHaveAccessibleDescription(
    "Say which agent or framework you use.",
  );
  expect(incident).toHaveAccessibleDescription(
    "Describe the last agent mistake that cost you time.",
  );
  expect(email).toHaveAttribute("aria-invalid", "true");
  expect(framework).toHaveAttribute("aria-invalid", "true");
  expect(incident).toHaveAttribute("aria-invalid", "true");
  expect(
    capture.mock.calls.filter(([name]) => name === "form_error"),
  ).toStrictEqual([
    ["form_error", { error_type: "empty_email", form: "design_partner" }],
  ]);

  await user.type(email, "name@@company.com");
  await user.click(submit);
  expect(email).toHaveFocus();
  expect(email).toHaveAccessibleDescription(INVALID_EMAIL_DESCRIPTION);
  expect(capture).toHaveBeenLastCalledWith("form_error", {
    error_type: "invalid_email",
    form: "design_partner",
  });

  await user.clear(email);
  await user.type(email, "name@company.com");
  await user.type(framework, " ");
  await user.click(submit);
  expect(framework).toHaveFocus();
  expect(capture).toHaveBeenLastCalledWith("form_error", {
    error_type: "empty_framework",
    form: "design_partner",
  });

  await user.type(framework, "Claude Code");
  await user.click(submit);
  expect(incident).toHaveFocus();
  expect(capture).toHaveBeenLastCalledWith("form_error", {
    error_type: "empty_incident",
    form: "design_partner",
  });
  expect(
    capture.mock.calls.filter(([name]) => name === "form_error"),
  ).toStrictEqual([
    ["form_error", { error_type: "empty_email", form: "design_partner" }],
    ["form_error", { error_type: "invalid_email", form: "design_partner" }],
    ["form_error", { error_type: "empty_framework", form: "design_partner" }],
    ["form_error", { error_type: "empty_incident", form: "design_partner" }],
  ]);
  expect(requestEarlyAccess).not.toHaveBeenCalled();
});

test("pending design-partner edits cannot change the saved values", async () => {
  const capture = vi
    .spyOn(posthog, "capture")
    .mockImplementation(vi.fn<typeof posthog.capture>());
  const response = Promise.withResolvers<EarlyAccessResult>();
  vi.mocked(requestEarlyAccess).mockReturnValue(response.promise);
  const input: EarlyAccessInput = {
    email: "private-partner@company.test",
    form: "design_partner",
    framework: "PrivatePartnerFramework",
    companyWebsite: "",
    incident: "Private partner incident: deleted the payroll table.",
  };
  const { user } = renderComponent(
    <DesignPartnerForm privacyContactEmail="owner@actalog.test" />,
  );
  const email = screen.getByRole("textbox", { name: "Email (required)" });
  const framework = screen.getByRole("textbox", { name: FRAMEWORK_FIELD_NAME });
  const incident = screen.getByRole("textbox", { name: INCIDENT_FIELD_NAME });
  await user.type(email, input.email);
  await user.type(framework, ` ${input.framework} `);
  await user.type(incident, ` ${input.incident} `);
  const form = screen.getByRole("form", { name: "Help shape it" });
  expect.assert(form instanceof HTMLFormElement);
  act(() => {
    form.requestSubmit();
    form.requestSubmit();
  });
  await waitFor(() => {
    expect(requestEarlyAccess).toHaveBeenCalledExactlyOnceWith(input);
  });

  await user.click(screen.getByRole("button", { name: "Sending…" }));
  expect(capture).not.toHaveBeenCalledWith("form_submitted", expect.anything());
  await user.type(email, "changed");
  await user.type(framework, "changed");
  await user.type(incident, "changed");
  expect(email).toHaveValue(input.email);
  expect(framework).toHaveValue(` ${input.framework} `);
  expect(incident).toHaveValue(` ${input.incident} `);
  expect(requestEarlyAccess).toHaveBeenCalledExactlyOnceWith(input);

  await act(async () => {
    response.resolve({ stored: true });
    await response.promise;
  });

  expect(screen.getByRole("status")).toHaveTextContent(
    "Thanks. We stored this on the early access list.",
  );
  expect(email).toHaveValue(input.email);
  expect(framework).toHaveValue(` ${input.framework} `);
  expect(incident).toHaveValue(` ${input.incident} `);
  expect(email).toHaveAttribute("readonly");
  expect(framework).toHaveAttribute("readonly");
  expect(incident).toHaveAttribute("readonly");
  expect(capture).toHaveBeenCalledWith("form_started", {
    form: "design_partner",
  });
  expect(capture).toHaveBeenCalledWith("form_submitted", {
    form: "design_partner",
    framework: "other",
  });
  expect(
    screen.getByRole("button", { name: "Talk about your last incident" }),
  ).toHaveAttribute("aria-disabled", "true");
  await waitFor(() => {
    expect(screen.getByRole("status")).toHaveFocus();
  });
  for (const event of capture.mock.calls) {
    expect(JSON.stringify(event)).not.toContain(input.email);
    expect(JSON.stringify(event)).not.toContain(input.framework);
    expect(JSON.stringify(event)).not.toContain(input.incident);
  }
  await user.click(
    screen.getByRole("button", { name: "Talk about your last incident" }),
  );
  expect(requestEarlyAccess).toHaveBeenCalledExactlyOnceWith(input);
  expect(
    capture.mock.calls.filter(([name]) => name === "form_started"),
  ).toHaveLength(1);
  expect(
    capture.mock.calls.filter(([name]) => name === "form_submitted"),
  ).toHaveLength(1);
});

test("design-partner failures report each category and allow a successful retry", async () => {
  const serverResponse = Promise.withResolvers<EarlyAccessResult>();
  const request = vi
    .mocked(requestEarlyAccess)
    .mockResolvedValueOnce({ reason: "invalid", stored: false })
    .mockReturnValueOnce(serverResponse.promise)
    .mockResolvedValueOnce({ reason: "network", stored: false })
    .mockResolvedValueOnce({ stored: true });
  const capture = vi
    .spyOn(posthog, "capture")
    .mockImplementation(vi.fn<typeof posthog.capture>());
  const bot: EarlyAccessInput = {
    email: "name@company.com",
    form: "design_partner",
    framework: "Claude Code",
    companyWebsite: "bot",
    incident: "The agent dropped a staging table.",
  };
  const clean: EarlyAccessInput = { ...bot, companyWebsite: "" };
  const { user } = renderComponent(
    <DesignPartnerForm privacyContactEmail="owner@actalog.test" />,
  );
  expect(
    screen.queryByRole("textbox", { name: "Leave this field empty" }),
  ).not.toBeInTheDocument();
  const companyWebsite = screen.getByLabelText("Leave this field empty");
  expect(companyWebsite).toHaveAttribute("tabindex", "-1");

  const email = screen.getByRole("textbox", { name: "Email (required)" });
  const submit = screen.getByRole("button", {
    name: "Talk about your last incident",
  });
  await user.type(email, bot.email);
  await user.type(
    screen.getByRole("textbox", { name: FRAMEWORK_FIELD_NAME }),
    bot.framework,
  );
  await user.type(
    screen.getByRole("textbox", { name: INCIDENT_FIELD_NAME }),
    bot.incident,
  );
  await user.type(companyWebsite, bot.companyWebsite);

  async function expectRecoverableFailure(errorTypes: readonly string[]) {
    expect(screen.getByRole("status")).toHaveTextContent(SAVE_ERROR);
    expect(email).not.toHaveAttribute("readonly");
    expect(submit).toHaveAttribute("aria-disabled", "false");
    expect(
      capture.mock.calls.filter(([name]) => name === "form_error"),
    ).toStrictEqual(
      errorTypes.map((errorType) => [
        "form_error",
        { error_type: errorType, form: "design_partner" },
      ]),
    );
    expect(capture).not.toHaveBeenCalledWith(
      "form_submitted",
      expect.anything(),
    );
    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveFocus();
    });
  }

  await user.click(submit);
  expect(request).toHaveBeenCalledExactlyOnceWith(bot);
  await expectRecoverableFailure(["validation"]);

  await user.clear(companyWebsite);
  await user.click(submit);
  expect(request.mock.calls).toStrictEqual([[bot], [clean]]);
  expect(submit).toHaveTextContent("Sending…");
  expect(submit).toHaveAttribute("aria-disabled", "true");
  expect(email).toHaveAttribute("readonly");
  expect(screen.getByRole("status")).toHaveTextContent("");
  expect(capture).not.toHaveBeenCalledWith("form_submitted", expect.anything());

  await act(async () => {
    serverResponse.resolve({ reason: "server", stored: false });
    await serverResponse.promise;
  });
  await expectRecoverableFailure(["validation", "server"]);

  await user.click(submit);
  expect(request.mock.calls).toStrictEqual([[bot], [clean], [clean]]);
  await expectRecoverableFailure(["validation", "server", "network"]);

  await user.click(submit);
  expect(request.mock.calls).toStrictEqual([[bot], [clean], [clean], [clean]]);
  expect(screen.getByRole("status")).toHaveTextContent(
    "Thanks. We stored this on the early access list.",
  );
  expect(
    capture.mock.calls.filter(([name]) => name === "form_error"),
  ).toStrictEqual([
    ["form_error", { error_type: "validation", form: "design_partner" }],
    ["form_error", { error_type: "server", form: "design_partner" }],
    ["form_error", { error_type: "network", form: "design_partner" }],
  ]);
  expect(
    capture.mock.calls.filter(([name]) => name === "form_submitted"),
  ).toStrictEqual([
    ["form_submitted", { form: "design_partner", framework: "claude_code" }],
  ]);
  await waitFor(() => {
    expect(screen.getByRole("status")).toHaveFocus();
  });
});

test("design-partner displays server reference, clears it on retry, omits it offline, and never sends it to analytics", async () => {
  const offlineRetry = Promise.withResolvers<EarlyAccessResult>();
  vi.mocked(requestEarlyAccess)
    .mockResolvedValueOnce({
      reason: "server",
      reference: REFERENCE_A,
      stored: false,
    })
    .mockReturnValueOnce(offlineRetry.promise)
    .mockResolvedValueOnce({ stored: true });
  const capture = vi
    .spyOn(posthog, "capture")
    .mockImplementation(vi.fn<typeof posthog.capture>());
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
    screen.getByRole("textbox", { name: INCIDENT_FIELD_NAME }),
    "Agent dropped staging table.",
  );
  const submit = screen.getByRole("button", {
    name: "Talk about your last incident",
  });

  await user.click(submit);
  const status = screen.getByRole("status");
  expect(status).toHaveAttribute("aria-live", "polite");
  expect(status).toHaveAttribute("tabindex", "-1");
  expect(status).toHaveTextContent(`${SAVE_ERROR} Reference: ${REFERENCE_A}.`);
  await waitFor(() => {
    expect(status).toHaveFocus();
  });

  await user.click(submit);
  expect(status).toHaveTextContent("");

  await act(async () => {
    offlineRetry.resolve({ reason: "network", stored: false });
    await offlineRetry.promise;
  });
  expect(status).toHaveTextContent(SAVE_ERROR);
  expect(status).not.toHaveTextContent(REFERENCE_A);
  expect(status).not.toHaveTextContent("Reference:");

  await user.click(submit);
  expect(status).toHaveTextContent(
    "Thanks. We stored this on the early access list.",
  );
  expect(status).not.toHaveTextContent(REFERENCE_A);
  for (const event of capture.mock.calls) {
    expect(JSON.stringify(event)).not.toContain(REFERENCE_A);
  }
  expect(
    capture.mock.calls.filter(([name]) => name === "form_error"),
  ).toStrictEqual([
    ["form_error", { error_type: "server", form: "design_partner" }],
    ["form_error", { error_type: "network", form: "design_partner" }],
  ]);
});

test("design-partner validation enforces precedence for whitespace and oversized fields without showing a reference", async () => {
  const capture = vi
    .spyOn(posthog, "capture")
    .mockImplementation(vi.fn<typeof posthog.capture>());
  const { user } = renderComponent(
    <DesignPartnerForm privacyContactEmail="owner@actalog.test" />,
  );
  const email = screen.getByRole("textbox", { name: "Email (required)" });
  const framework = screen.getByRole("textbox", { name: FRAMEWORK_FIELD_NAME });
  const incident = screen.getByRole("textbox", { name: INCIDENT_FIELD_NAME });
  const submit = screen.getByRole("button", {
    name: "Talk about your last incident",
  });

  const overlongEmail = `a@${"b".repeat(EMAIL_MAX_LENGTH - "a@.com".length + 1)}.com`;
  // eslint-disable-next-line testing-library/prefer-user-event -- A programmatic value can exceed maxLength, unlike keyboard input.
  fireEvent.change(email, { target: { value: overlongEmail } });
  await user.click(submit);
  expect(email).toHaveAccessibleDescription(
    `We use this only to run the design-partner program. Use an email address with ${EMAIL_MAX_LENGTH} characters or fewer.`,
  );
  expect(capture).toHaveBeenLastCalledWith("form_error", {
    error_type: "invalid_email",
    form: "design_partner",
  });

  await user.clear(email);
  await user.type(email, "name@company.com");
  // eslint-disable-next-line testing-library/prefer-user-event -- A programmatic value can exceed maxLength, unlike keyboard input.
  fireEvent.change(framework, {
    target: { value: "x".repeat(FRAMEWORK_MAX_LENGTH + 1) },
  });
  await user.click(submit);
  expect(framework).toHaveAccessibleDescription(
    `Use a framework name with ${FRAMEWORK_MAX_LENGTH} characters or fewer.`,
  );
  expect(capture).toHaveBeenLastCalledWith("form_error", {
    error_type: "validation",
    form: "design_partner",
  });

  await user.clear(framework);
  await user.type(framework, "Claude Code");
  await user.type(incident, " \t\n ");
  await user.click(submit);
  expect(incident).toHaveAccessibleDescription(
    "Describe the last agent mistake that cost you time.",
  );
  expect(capture).toHaveBeenLastCalledWith("form_error", {
    error_type: "empty_incident",
    form: "design_partner",
  });

  // eslint-disable-next-line testing-library/prefer-user-event -- A programmatic value can exceed maxLength, unlike keyboard input.
  fireEvent.change(incident, {
    target: { value: "x".repeat(INCIDENT_MAX_LENGTH + 1) },
  });
  await user.click(submit);
  expect(incident).toHaveAccessibleDescription(
    `Use an incident description with ${INCIDENT_MAX_LENGTH} characters or fewer.`,
  );
  expect(capture).toHaveBeenLastCalledWith("form_error", {
    error_type: "validation",
    form: "design_partner",
  });
  expect(screen.getByRole("status")).toHaveTextContent("");
  expect(requestEarlyAccess).not.toHaveBeenCalled();
});
