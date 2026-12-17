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

vi.mock(import("#/domains/landing/early-access.mod"), () => ({
  requestEarlyAccess: vi.fn(),
}));

afterEach(() => {
  vi.mocked(requestEarlyAccess).mockReset();
});

const EMPTY_EMAIL_DESCRIPTION = /Enter an email address\./v;
const INVALID_EMAIL_DESCRIPTION = /That email looks off\./v;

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
    companyWebsite: "bot",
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
    const capture = vi
      .spyOn(posthog, "capture")
      .mockImplementation(vi.fn<typeof posthog.capture>());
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
    expect(screen.getByRole("status")).toHaveTextContent(
      "We could not save that. Try again, or reach us on X or LinkedIn.",
    );
    expect(capture).not.toHaveBeenCalledWith(
      "form_submitted",
      expect.anything(),
    );
    expect(email).not.toHaveAttribute("readonly");
    expect(submit).toHaveAttribute("aria-disabled", "false");
    expect(capture).toHaveBeenCalledWith("form_error", {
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
    expect(vi.mocked(requestEarlyAccess).mock.calls).toStrictEqual([
      [input],
      [input],
    ]);
  },
);
