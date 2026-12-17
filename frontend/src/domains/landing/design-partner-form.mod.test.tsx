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
const EMPTY_EMAIL_DESCRIPTION = /Enter an email address\./v;
const INVALID_EMAIL_DESCRIPTION = /That email looks off\./v;

test("design-partner validation focuses the first error and reports one category per submit", async () => {
  const capture = vi
    .spyOn(posthog, "capture")
    .mockImplementation(vi.fn<typeof posthog.capture>());
  const { user } = renderComponent(
    <DesignPartnerForm privacyContactEmail="owner@actalog.test" />,
  );
  const email = screen.getByRole("textbox", { name: "Email (required)" });
  const framework = screen.getByRole("textbox", { name: FRAMEWORK_FIELD_NAME });
  const incident = screen.getByRole("textbox", {
    name: "What was the last agent mistake that cost you time? (required)",
  });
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
    companyWebsite: "bot",
    incident: "Private partner incident: deleted the payroll table.",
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
  await user.type(framework, ` ${input.framework} `);
  await user.type(incident, ` ${input.incident} `);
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
    expect(vi.mocked(requestEarlyAccess).mock.calls).toStrictEqual([
      [input],
      [input],
    ]);
  },
);
