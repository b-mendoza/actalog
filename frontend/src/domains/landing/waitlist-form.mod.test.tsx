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

test("waitlist validation corrects empty and malformed email and an oversized framework", async () => {
  const capture = vi
    .spyOn(posthog, "capture")
    .mockImplementation(vi.fn<typeof posthog.capture>());
  const { user } = renderComponent(
    <>
      <h2 id="waitlist-heading">Get notified when it works with your stack</h2>
      <WaitlistForm privacyContactEmail="owner@actalog.test" />
    </>,
  );
  const email = screen.getByRole("textbox", { name: "Email (required)" });
  const framework = screen.getByRole("combobox", {
    name: "Which agent or framework do you use? (optional)",
  });
  const submit = screen.getByRole("button", {
    name: "Join the waitlist",
  });
  expect(email).toHaveAttribute("maxlength", String(EMAIL_MAX_LENGTH));
  expect(email).toBeRequired();
  expect(email).not.toHaveAttribute("aria-describedby");
  expect(screen.queryByText("Work email is fine.")).not.toBeInTheDocument();
  expect(framework).toHaveAttribute("maxlength", String(FRAMEWORK_MAX_LENGTH));
  expect(framework).not.toBeRequired();

  await user.click(submit);
  expect(email).toHaveFocus();
  expect(email).toHaveAttribute("aria-invalid", "true");
  expect(email).toHaveAccessibleDescription("Enter an email address.");
  expect(capture).toHaveBeenLastCalledWith("form_error", {
    error_type: "empty_email",
    form: "waitlist",
  });

  await user.type(email, "not-an-email");
  await user.click(submit);
  expect(email).toHaveFocus();
  expect(email).toHaveAccessibleDescription(
    "That email looks off. Try again. Example: name@company.com",
  );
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
    <>
      <h2 id="waitlist-heading">Get notified when it works with your stack</h2>
      <WaitlistForm privacyContactEmail="owner@actalog.test" />
    </>,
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
  await user.click(screen.getByRole("button", { name: "Join the waitlist" }));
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
  const saveError = "We could not save that. Try again.";
  const { user } = renderComponent(
    <>
      <h2 id="waitlist-heading">Get notified when it works with your stack</h2>
      <WaitlistForm privacyContactEmail="owner@actalog.test" />
    </>,
  );
  expect(
    screen.queryByRole("textbox", { name: "Leave this field empty" }),
  ).not.toBeInTheDocument();
  const companyWebsite = screen.getByLabelText("Leave this field empty");
  expect(companyWebsite).toHaveAttribute("tabindex", "-1");

  const email = screen.getByRole("textbox", { name: "Email (required)" });
  const submit = screen.getByRole("button", {
    name: "Join the waitlist",
  });
  await user.type(email, bot.email);
  await user.type(companyWebsite, bot.companyWebsite);

  async function expectRecoverableFailure(errorTypes: readonly string[]) {
    expect(screen.getByRole("status")).toHaveTextContent(saveError);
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
  expect(screen.getByRole("status")).toHaveTextContent(saveError);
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

test("the waitlist form renders one privacy link, the primary submit, and the no-script notice", () => {
  renderComponent(
    <>
      <h2 id="waitlist-heading">Get notified when it works with your stack</h2>
      <WaitlistForm privacyContactEmail="owner@actalog.test" />
    </>,
  );

  const heading = screen.getByRole("heading", {
    name: "Get notified when it works with your stack",
  });
  const form = screen.getByRole("form", {
    name: "Get notified when it works with your stack",
  });
  expect(form).not.toContainElement(heading);
  expect(form).toHaveAttribute("id", "waitlist-form");
  expect(form).toHaveAttribute("data-layout", "signup-form");
  expect(
    screen.queryByText(
      "Tell us which agent you use, or leave the second field blank.",
    ),
  ).not.toBeInTheDocument();
  expect(form).toHaveTextContent(
    "We store your email and optional tool name only for this notice. We do not sell this data. We keep it until you request deletion. For removal, email owner@actalog.test.",
  );
  const privacyLink = screen.getByRole("link", {
    name: "owner@actalog.test",
  });
  expect(privacyLink).toHaveAttribute("href", "mailto:owner@actalog.test");
  expect(form.textContent.match(/owner@actalog\.test/gv)).toHaveLength(1);
  const status = screen.getByRole("status");
  expect(
    status.compareDocumentPosition(privacyLink) &
      Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(screen.getByText("Enable JavaScript to send this form.")).toHaveClass(
    "hidden",
    "noscript:block",
  );
  const submit = screen.getByRole("button", { name: "Join the waitlist" });
  expect(submit).toHaveClass("landing-pill", "noscript:hidden");
  expect(submit).not.toHaveClass("aria-disabled:bg-actalog-divider");
  expect(form.getHTML()).toContain(
    '<div class="noscript:hidden"><div data-layout="signup-fields">',
  );
  expect(form.getHTML()).toContain('href="#landing-right"');
});

test("waitlist status focuses after non-empty error text commits on honeypot rejection and retry", async () => {
  const firstResponse = Promise.withResolvers<EarlyAccessResult>();
  const secondResponse = Promise.withResolvers<EarlyAccessResult>();
  vi.mocked(requestEarlyAccess)
    .mockReturnValueOnce(firstResponse.promise)
    .mockReturnValueOnce(secondResponse.promise);
  const { user } = renderComponent(
    <>
      <h2 id="waitlist-heading">Get notified when it works with your stack</h2>
      <WaitlistForm privacyContactEmail="owner@actalog.test" />
    </>,
  );
  await user.type(
    screen.getByRole("textbox", { name: "Email (required)" }),
    "name@company.com",
  );
  const honeypot = screen.getByLabelText("Leave this field empty");
  await user.type(honeypot, "https://spam.example");

  const status = screen.getByRole("status");
  const focusTexts: string[] = [];
  const originalFocus = status.focus.bind(status);
  vi.spyOn(status, "focus").mockImplementation((options) => {
    focusTexts.push(status.textContent);
    originalFocus(options);
  });

  const submit = screen.getByRole("button", { name: "Join the waitlist" });
  await user.click(submit);
  await act(async () => {
    firstResponse.resolve({ reason: "invalid", stored: false });
    await firstResponse.promise;
  });

  expect(status).toHaveTextContent("We could not save that. Try again.");
  expect(status).toHaveFocus();
  expect(focusTexts).toStrictEqual(["We could not save that. Try again."]);

  await user.clear(honeypot);
  expect(status).not.toHaveFocus();

  await user.click(submit);
  await act(async () => {
    secondResponse.resolve({ reason: "network", stored: false });
    await secondResponse.promise;
  });

  expect(status).toHaveFocus();
  expect(focusTexts).toStrictEqual([
    "We could not save that. Try again.",
    "We could not save that. Try again.",
  ]);
});
