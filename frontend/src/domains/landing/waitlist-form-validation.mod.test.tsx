import { fireEvent, screen, waitFor } from "@testing-library/react";
import posthog from "posthog-js";
import { afterEach, expect, test, vi } from "vitest";

import { requestEarlyAccess } from "#/domains/landing/early-access.mod";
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

test("waitlist treats an absent email field value as empty_email without throwing", async () => {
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
  clearRegisteredFieldValue(email);

  await user.click(submit);

  expect(email).toHaveFocus();
  expect(email).toHaveAttribute("aria-invalid", "true");
  expect(capture).toHaveBeenLastCalledWith("form_error", {
    error_type: "empty_email",
    form: "waitlist",
  });
  expect(requestEarlyAccess).not.toHaveBeenCalled();
});

test("waitlist validation error after a failed save clears the old message and reference", async () => {
  vi.mocked(requestEarlyAccess).mockResolvedValueOnce({
    reason: "server",
    reference: REFERENCE_A,
    stored: false,
  });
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
  expect(status).toHaveTextContent(`${SAVE_ERROR} Reference: ${REFERENCE_A}.`);

  await user.clear(email);
  await user.click(submit);

  expect(status).toHaveTextContent("");
  expect(status).not.toHaveTextContent(SAVE_ERROR);
  expect(status).not.toHaveTextContent(REFERENCE_A);
});

test("waitlist does not revalidate while typing after a failed submit", async () => {
  vi.mocked(requestEarlyAccess).mockResolvedValueOnce({ stored: true });
  const { user } = renderComponent(
    <WaitlistForm privacyContactEmail="owner@actalog.test" />,
  );
  const email = screen.getByRole("textbox", { name: "Email (required)" });
  const submit = screen.getByRole("button", {
    name: "Tell me when it is ready",
  });

  await user.click(submit);
  expect(email).toHaveAttribute("aria-invalid", "true");

  await user.type(email, "name@company.com");
  expect(email).toHaveAttribute("aria-invalid", "true");
  expect(email).toHaveAccessibleDescription(
    "Work email is fine. Enter an email address.",
  );

  await user.click(submit);
  await waitFor(() => {
    expect(email).toHaveAttribute("aria-invalid", "false");
  });
});

test.each([
  ["", "none"],
  ["Claude Code", "claude_code"],
  ["Cursor", "cursor"],
  ["Codex", "codex"],
  ["LangGraph", "langgraph"],
  ["CustomAgent", "other"],
] as const)(
  "waitlist maps framework %j to form_submitted framework %s",
  async (frameworkValue, expectedProperty) => {
    vi.mocked(requestEarlyAccess).mockResolvedValueOnce({ stored: true });
    const capture = vi
      .spyOn(posthog, "capture")
      .mockImplementation(vi.fn<typeof posthog.capture>());
    const { user } = renderComponent(
      <WaitlistForm privacyContactEmail="owner@actalog.test" />,
    );
    await user.type(
      screen.getByRole("textbox", { name: "Email (required)" }),
      "name@company.com",
    );
    if (frameworkValue !== "") {
      await user.type(
        screen.getByRole("combobox", {
          name: "Which agent or framework do you use? (optional)",
        }),
        frameworkValue,
      );
    }
    await user.click(
      screen.getByRole("button", { name: "Tell me when it is ready" }),
    );

    expect(capture).toHaveBeenCalledWith("form_submitted", {
      form: "waitlist",
      framework: expectedProperty,
    });
  },
);
