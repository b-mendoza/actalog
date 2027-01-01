import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import posthog from "posthog-js";
import { afterEach, expect, test, vi } from "vitest";

import type { EarlyAccessResult } from "#/domains/landing/early-access.mod";
import { requestEarlyAccess } from "#/domains/landing/early-access.mod";
import type { EarlyAccessInput } from "#/domains/landing/early-access-form.mod";
import {
  EMAIL_MAX_LENGTH,
  FRAMEWORK_MAX_LENGTH,
} from "#/domains/landing/early-access-form.mod";
import { WaitlistForm } from "#/domains/landing/waitlist-form.mod";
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

const EMPTY_EMAIL_DESCRIPTION = /Enter an email address\./v;
const INVALID_EMAIL_DESCRIPTION =
  "Work email is fine. That email looks off. Check it and try again. Example: name@company.com";
const SAVE_ERROR =
  "We could not save that. Try again, or reach us on X or LinkedIn.";
const REFERENCE_A = "40e67ac7ecdc8cd4";

test("waitlist validation corrects empty and malformed email and an oversized framework", async () => {
  const capture = vi
    .spyOn(posthog, "capture")
    .mockImplementation(vi.fn<typeof posthog.capture>());
  const { user } = renderComponent(
    <WaitlistForm privacyContactEmail="owner@actalog.test" />,
  );
  const email = screen.getByRole("textbox", { name: "Email (required)" });
  const framework = screen.getByRole("combobox", {
    name: "Which agent or framework do you use? (optional)",
  });
  const submit = screen.getByRole("button", {
    name: "Tell me when it is ready",
  });
  expect(email).toHaveAttribute("maxlength", String(EMAIL_MAX_LENGTH));
  expect(framework).toHaveAttribute("maxlength", String(FRAMEWORK_MAX_LENGTH));

  await user.click(submit);
  expect(email).toHaveFocus();
  expect(email).toHaveAttribute("aria-invalid", "true");
  expect(email).toHaveAccessibleDescription(EMPTY_EMAIL_DESCRIPTION);
  expect(capture).toHaveBeenLastCalledWith("form_error", {
    error_type: "empty_email",
    form: "waitlist",
  });

  await user.type(email, "not-an-email");
  await user.click(submit);
  expect(email).toHaveFocus();
  expect(email).toHaveAccessibleDescription(INVALID_EMAIL_DESCRIPTION);
  expect(capture).toHaveBeenLastCalledWith("form_error", {
    error_type: "invalid_email",
    form: "waitlist",
  });

  await user.clear(email);
  await user.type(email, "name@company.com");
  // eslint-disable-next-line testing-library/prefer-user-event -- A programmatic value can exceed maxLength, unlike keyboard input.
  fireEvent.change(framework, {
    target: { value: "x".repeat(FRAMEWORK_MAX_LENGTH + 1) },
  });
  await user.click(submit);
  expect(framework).toHaveFocus();
  expect(framework).toHaveAttribute("aria-invalid", "true");
  expect(framework).toHaveAccessibleDescription(
    `Use a framework name with ${FRAMEWORK_MAX_LENGTH} characters or fewer.`,
  );
  expect(capture).toHaveBeenLastCalledWith("form_error", {
    error_type: "validation",
    form: "waitlist",
  });
  expect(
    capture.mock.calls.filter(([name]) => name === "form_error"),
  ).toStrictEqual([
    ["form_error", { error_type: "empty_email", form: "waitlist" }],
    ["form_error", { error_type: "invalid_email", form: "waitlist" }],
    ["form_error", { error_type: "validation", form: "waitlist" }],
  ]);
  expect(requestEarlyAccess).not.toHaveBeenCalled();
});

test("pending waitlist edits cannot change the saved values", async () => {
  const capture = vi
    .spyOn(posthog, "capture")
    .mockImplementation(vi.fn<typeof posthog.capture>());
  const response = Promise.withResolvers<EarlyAccessResult>();
  vi.mocked(requestEarlyAccess).mockReturnValue(response.promise);
  const input: EarlyAccessInput = {
    email: "private-waitlist@company.test",
    form: "waitlist",
    framework: "PrivateWaitlistFramework",
    companyWebsite: "",
  };
  const { user } = renderComponent(
    <WaitlistForm privacyContactEmail="owner@actalog.test" />,
  );
  const email = screen.getByRole("textbox", { name: "Email (required)" });
  const framework = screen.getByRole("combobox", {
    name: "Which agent or framework do you use? (optional)",
  });
  expect(framework).not.toHaveAttribute("aria-describedby");
  await user.type(email, input.email);
  await user.type(framework, ` ${input.framework} `);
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

  await user.click(screen.getByRole("button", { name: "Sending…" }));
  expect(capture).not.toHaveBeenCalledWith("form_submitted", expect.anything());
  await user.type(email, "changed");
  await user.type(framework, "changed");
  expect(email).toHaveValue(input.email);
  expect(framework).toHaveValue(` ${input.framework} `);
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
  expect(email).toHaveAttribute("readonly");
  expect(framework).toHaveAttribute("readonly");
  await user.click(
    screen.getByRole("button", { name: "Tell me when it is ready" }),
  );
  expect(requestEarlyAccess).toHaveBeenCalledExactlyOnceWith(input);
  expect(capture).toHaveBeenCalledWith("form_submitted", {
    form: "waitlist",
    framework: "other",
  });
  expect(
    capture.mock.calls.filter(([name]) => name === "form_started"),
  ).toHaveLength(1);
  expect(
    capture.mock.calls.filter(([name]) => name === "form_submitted"),
  ).toHaveLength(1);
  for (const event of capture.mock.calls) {
    expect(JSON.stringify(event)).not.toContain(input.email);
    expect(JSON.stringify(event)).not.toContain(input.framework);
  }
});

test("waitlist failures report each category and allow a successful retry", async () => {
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
    form: "waitlist",
    framework: "",
    companyWebsite: "bot",
  };
  const clean: EarlyAccessInput = { ...bot, companyWebsite: "" };
  const { user } = renderComponent(
    <WaitlistForm privacyContactEmail="owner@actalog.test" />,
  );
  expect(
    screen.queryByRole("textbox", { name: "Leave this field empty" }),
  ).not.toBeInTheDocument();
  const companyWebsite = screen.getByLabelText("Leave this field empty");
  expect(companyWebsite).toHaveAttribute("tabindex", "-1");

  const email = screen.getByRole("textbox", { name: "Email (required)" });
  const submit = screen.getByRole("button", {
    name: "Tell me when it is ready",
  });
  await user.type(email, bot.email);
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
        { error_type: errorType, form: "waitlist" },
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
    ["form_error", { error_type: "validation", form: "waitlist" }],
    ["form_error", { error_type: "server", form: "waitlist" }],
    ["form_error", { error_type: "network", form: "waitlist" }],
  ]);
  expect(
    capture.mock.calls.filter(([name]) => name === "form_submitted"),
  ).toStrictEqual([
    ["form_submitted", { form: "waitlist", framework: "none" }],
  ]);
  await waitFor(() => {
    expect(screen.getByRole("status")).toHaveFocus();
  });
});

test("waitlist displays server reference, clears it on retry, omits it offline, and never sends it to analytics", async () => {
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
    <WaitlistForm privacyContactEmail="owner@actalog.test" />,
  );
  const email = screen.getByRole("textbox", { name: "Email (required)" });
  const submit = screen.getByRole("button", {
    name: "Tell me when it is ready",
  });
  await user.type(email, "name@company.com");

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
    ["form_error", { error_type: "server", form: "waitlist" }],
    ["form_error", { error_type: "network", form: "waitlist" }],
  ]);
});

test("waitlist prioritizes email over framework and reports invalid_email for overlong email without a reference", async () => {
  const capture = vi
    .spyOn(posthog, "capture")
    .mockImplementation(vi.fn<typeof posthog.capture>());
  const { user } = renderComponent(
    <WaitlistForm privacyContactEmail="owner@actalog.test" />,
  );
  const email = screen.getByRole("textbox", { name: "Email (required)" });
  const framework = screen.getByRole("combobox", {
    name: "Which agent or framework do you use? (optional)",
  });
  const submit = screen.getByRole("button", {
    name: "Tell me when it is ready",
  });

  // eslint-disable-next-line testing-library/prefer-user-event -- A programmatic value can exceed maxLength, unlike keyboard input.
  fireEvent.change(framework, {
    target: { value: "x".repeat(FRAMEWORK_MAX_LENGTH + 1) },
  });
  await user.click(submit);
  expect(capture).toHaveBeenLastCalledWith("form_error", {
    error_type: "empty_email",
    form: "waitlist",
  });
  expect(screen.getByRole("status")).toHaveTextContent("");

  const overlongEmail = `a@${"b".repeat(EMAIL_MAX_LENGTH - "a@.com".length + 1)}.com`;
  // eslint-disable-next-line testing-library/prefer-user-event -- A programmatic value can exceed maxLength, unlike keyboard input.
  fireEvent.change(email, { target: { value: overlongEmail } });
  await user.click(submit);
  expect(email).toHaveFocus();
  expect(email).toHaveAccessibleDescription(
    `Work email is fine. Use an email address with ${EMAIL_MAX_LENGTH} characters or fewer.`,
  );
  expect(capture).toHaveBeenLastCalledWith("form_error", {
    error_type: "invalid_email",
    form: "waitlist",
  });
  expect(screen.getByRole("status")).toHaveTextContent("");
  expect(requestEarlyAccess).not.toHaveBeenCalled();
});
