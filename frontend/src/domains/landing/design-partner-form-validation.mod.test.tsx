import { fireEvent, screen, waitFor } from "@testing-library/react";
import posthog from "posthog-js";
import { afterEach, expect, test, vi } from "vitest";

import { DesignPartnerForm } from "#/domains/landing/design-partner-form.mod";
import { requestEarlyAccess } from "#/domains/landing/early-access.mod";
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
const SAVE_ERROR =
  "We could not save that. Try again, or reach us on X or LinkedIn.";
const REFERENCE_A = "40e67ac7ecdc8cd4";

function clearRegisteredFieldValue(element: HTMLElement): void {
  Object.defineProperty(element, "value", {
    configurable: true,
    get: () => undefined,
    set: () => undefined,
  });
  try {
    // eslint-disable-next-line testing-library/prefer-user-event -- Simulates an absent/unmounted field value in React Hook Form state.
    fireEvent.change(element);
  } finally {
    Reflect.deleteProperty(element, "value");
  }
}

test("design-partner treats an absent framework field value as empty_framework without throwing", async () => {
  const capture = vi
    .spyOn(posthog, "capture")
    .mockImplementation(vi.fn<typeof posthog.capture>());
  const { user } = renderComponent(
    <DesignPartnerForm privacyContactEmail="owner@actalog.test" />,
  );
  const email = screen.getByRole("textbox", { name: "Email (required)" });
  const framework = screen.getByRole("textbox", { name: FRAMEWORK_FIELD_NAME });
  const submit = screen.getByRole("button", {
    name: "Talk about your last incident",
  });
  await user.type(email, "name@company.com");
  clearRegisteredFieldValue(framework);

  await user.click(submit);

  expect(framework).toHaveFocus();
  expect(framework).toHaveAttribute("aria-invalid", "true");
  expect(capture).toHaveBeenLastCalledWith("form_error", {
    error_type: "empty_framework",
    form: "design_partner",
  });
  expect(requestEarlyAccess).not.toHaveBeenCalled();
});

test("design-partner treats an absent incident field value as empty_incident without throwing", async () => {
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
  await user.type(email, "name@company.com");
  await user.type(framework, "Claude Code");
  clearRegisteredFieldValue(incident);

  await user.click(submit);

  expect(incident).toHaveFocus();
  expect(incident).toHaveAttribute("aria-invalid", "true");
  expect(capture).toHaveBeenLastCalledWith("form_error", {
    error_type: "empty_incident",
    form: "design_partner",
  });
  expect(requestEarlyAccess).not.toHaveBeenCalled();
});

test("design-partner validation error after a failed save clears the old message and reference", async () => {
  vi.mocked(requestEarlyAccess).mockResolvedValueOnce({
    reason: "server",
    reference: REFERENCE_A,
    stored: false,
  });
  const { user } = renderComponent(
    <DesignPartnerForm privacyContactEmail="owner@actalog.test" />,
  );
  const email = screen.getByRole("textbox", { name: "Email (required)" });
  const framework = screen.getByRole("textbox", { name: FRAMEWORK_FIELD_NAME });
  const incident = screen.getByRole("textbox", { name: INCIDENT_FIELD_NAME });
  const submit = screen.getByRole("button", {
    name: "Talk about your last incident",
  });
  await user.type(email, "name@company.com");
  await user.type(framework, "Claude Code");
  await user.type(incident, "Agent dropped staging table.");
  await user.click(submit);
  const status = screen.getByRole("status");
  expect(status).toHaveTextContent(`${SAVE_ERROR} Reference: ${REFERENCE_A}.`);

  await user.clear(email);
  await user.click(submit);

  expect(status).toHaveTextContent("");
  expect(status).not.toHaveTextContent(SAVE_ERROR);
  expect(status).not.toHaveTextContent(REFERENCE_A);
});

test("design-partner does not revalidate while typing after a failed submit", async () => {
  vi.mocked(requestEarlyAccess).mockResolvedValueOnce({ stored: true });
  const { user } = renderComponent(
    <DesignPartnerForm privacyContactEmail="owner@actalog.test" />,
  );
  const email = screen.getByRole("textbox", { name: "Email (required)" });
  const framework = screen.getByRole("textbox", { name: FRAMEWORK_FIELD_NAME });
  const incident = screen.getByRole("textbox", { name: INCIDENT_FIELD_NAME });
  const submit = screen.getByRole("button", {
    name: "Talk about your last incident",
  });

  await user.click(submit);
  expect(email).toHaveAttribute("aria-invalid", "true");

  await user.type(email, "name@company.com");
  await user.type(framework, "Claude Code");
  await user.type(incident, "Agent dropped staging table.");
  expect(email).toHaveAttribute("aria-invalid", "true");
  expect(email).toHaveAccessibleDescription(
    "We use this only to run the design-partner program. Enter an email address.",
  );

  await user.click(submit);
  await waitFor(() => {
    expect(email).toHaveAttribute("aria-invalid", "false");
  });
});
