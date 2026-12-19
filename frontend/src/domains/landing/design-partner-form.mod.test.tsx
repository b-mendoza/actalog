import { act, screen, waitFor } from "@testing-library/react";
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

vi.mock(import("#/domains/landing/early-access.mod"), () => ({
  requestEarlyAccess: vi.fn(),
}));

afterEach(() => {
  vi.mocked(requestEarlyAccess).mockReset();
});

const FRAMEWORK_FIELD_NAME = "Which agent or framework do you use? (required)";

test("design-partner validation focuses the first error and reports one category per submit", async () => {
  const capture = vi
    .spyOn(posthog, "capture")
    .mockImplementation(vi.fn<typeof posthog.capture>());
  const { user } = renderComponent(
    <>
      <h3 id="design-partner-heading">Help shape it</h3>
      <DesignPartnerForm privacyContactEmail="owner@actalog.test" />
    </>,
  );
  const email = screen.getByRole("textbox", { name: "Email (required)" });
  const framework = screen.getByRole("combobox", {
    name: FRAMEWORK_FIELD_NAME,
  });
  const incident = screen.getByRole("textbox", {
    name: "What was the last agent mistake that cost you time? (required)",
  });
  const submit = screen.getByRole("button", {
    name: "Send my application",
  });
  expect(email).toHaveAttribute("maxlength", String(EMAIL_MAX_LENGTH));
  expect(email).toBeRequired();
  expect(email).not.toHaveAttribute("aria-describedby");
  expect(
    screen.queryByText("We use this only to run the design-partner program."),
  ).not.toBeInTheDocument();
  expect(framework).toHaveAttribute("maxlength", String(FRAMEWORK_MAX_LENGTH));
  expect(framework).toHaveAttribute("list", "partner-frameworks");
  expect(framework).toBeRequired();
  expect(incident).toHaveAttribute("maxlength", String(INCIDENT_MAX_LENGTH));
  expect(incident).toBeRequired();

  await user.click(submit);
  expect(email).toHaveFocus();
  expect(email).toHaveAccessibleDescription("Enter an email address.");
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
  expect(email).toHaveAccessibleDescription(
    "That email looks off. Try again. Example: name@company.com",
  );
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
    <>
      <h3 id="design-partner-heading">Help shape it</h3>
      <DesignPartnerForm privacyContactEmail="owner@actalog.test" />
    </>,
  );
  const email = screen.getByRole("textbox", { name: "Email (required)" });
  const framework = screen.getByRole("combobox", {
    name: FRAMEWORK_FIELD_NAME,
  });
  const incident = screen.getByRole("textbox", {
    name: "What was the last agent mistake that cost you time? (required)",
  });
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
    screen.getByRole("button", { name: "Send my application" }),
  ).toHaveAttribute("aria-disabled", "true");
  await waitFor(() => {
    expect(screen.getByRole("status")).toHaveFocus();
  });
  for (const event of capture.mock.calls) {
    expect(JSON.stringify(event)).not.toContain(input.email);
    expect(JSON.stringify(event)).not.toContain(input.framework);
    expect(JSON.stringify(event)).not.toContain(input.incident);
  }
  await user.click(screen.getByRole("button", { name: "Send my application" }));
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
  const saveError = "We could not save that. Try again.";
  const { user } = renderComponent(
    <>
      <h3 id="design-partner-heading">Help shape it</h3>
      <DesignPartnerForm privacyContactEmail="owner@actalog.test" />
    </>,
  );
  expect(
    screen.queryByRole("textbox", { name: "Leave this field empty" }),
  ).not.toBeInTheDocument();
  const companyWebsite = screen.getByLabelText("Leave this field empty");
  expect(companyWebsite).toHaveAttribute("tabindex", "-1");

  const email = screen.getByRole("textbox", { name: "Email (required)" });
  const submit = screen.getByRole("button", {
    name: "Send my application",
  });
  await user.type(email, bot.email);
  await user.type(
    screen.getByRole("combobox", { name: FRAMEWORK_FIELD_NAME }),
    bot.framework,
  );
  await user.type(
    screen.getByRole("textbox", {
      name: "What was the last agent mistake that cost you time? (required)",
    }),
    bot.incident,
  );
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

test("the design-partner form renders one privacy link, the secondary submit, and the no-script notice", () => {
  renderComponent(
    <>
      <h3 id="design-partner-heading">Help shape it</h3>
      <DesignPartnerForm privacyContactEmail="owner@actalog.test" />
    </>,
  );

  const heading = screen.getByRole("heading", { name: "Help shape it" });
  const form = screen.getByRole("form", { name: "Help shape it" });
  expect(form).not.toContainElement(heading);
  expect(form).toHaveAttribute("id", "design-partner");
  expect(form).toHaveAttribute("data-layout", "signup-form");
  expect(
    screen.queryByText(
      "Tell us about an agent mistake that cost you time. We’ll use your experience to decide which checks to build.",
    ),
  ).not.toBeInTheDocument();
  expect(form).toHaveTextContent(
    "We store your email, tool name and incident description only to run the design-partner program. We do not sell this data. We keep it until you request deletion. For removal, email owner@actalog.test.",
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
  const submit = screen.getByRole("button", { name: "Send my application" });
  expect(submit).toHaveClass("landing-secondary", "noscript:hidden");
  expect(submit).not.toHaveClass("aria-disabled:border-actalog-divider");
  expect(form.getHTML()).toContain(
    '<div class="noscript:hidden"><div data-layout="signup-fields">',
  );
});

test("design-partner status focuses after non-empty error text commits on honeypot rejection and retry", async () => {
  const firstResponse = Promise.withResolvers<EarlyAccessResult>();
  const secondResponse = Promise.withResolvers<EarlyAccessResult>();
  vi.mocked(requestEarlyAccess)
    .mockReturnValueOnce(firstResponse.promise)
    .mockReturnValueOnce(secondResponse.promise);
  const { user } = renderComponent(
    <>
      <h3 id="design-partner-heading">Help shape it</h3>
      <DesignPartnerForm privacyContactEmail="owner@actalog.test" />
    </>,
  );
  await user.type(
    screen.getByRole("textbox", { name: "Email (required)" }),
    "name@company.com",
  );
  await user.type(
    screen.getByRole("combobox", { name: FRAMEWORK_FIELD_NAME }),
    "Claude Code",
  );
  await user.type(
    screen.getByRole("textbox", {
      name: "What was the last agent mistake that cost you time? (required)",
    }),
    "The agent dropped a staging table.",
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

  const submit = screen.getByRole("button", { name: "Send my application" });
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
