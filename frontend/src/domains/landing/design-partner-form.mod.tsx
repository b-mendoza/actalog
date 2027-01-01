import { createSignal, onCleanup, Show } from "solid-js";
import type * as z from "zod";

import { requestEarlyAccess } from "#/domains/landing/early-access.mod";
import type { EarlyAccessInput } from "#/domains/landing/early-access-form.mod";
import {
  designPartnerFormSchema,
  EMAIL_MAX_LENGTH,
  FRAMEWORK_MAX_LENGTH,
  INCIDENT_MAX_LENGTH,
  toFrameworkProperty,
} from "#/domains/landing/early-access-form.mod";
import { trackLandingEvent } from "#/domains/landing/landing-analytics.mod";

const FORM_STARTED_PROPERTIES = { form: "design_partner" } as const;
const STATUS_FOCUS_DELAY_MS = 0;

export function DesignPartnerForm(
  props: Readonly<{ privacyContactEmail: string }>,
) {
  let statusRef: HTMLOutputElement | undefined = undefined;
  let focusTimer: ReturnType<typeof setTimeout> | undefined = undefined;
  let isLocked = false;
  const focusController = new AbortController();
  onCleanup(() => {
    focusController.abort();
    clearTimeout(focusTimer);
    statusRef = undefined;
  });

  const [status, setStatus] = createSignal("");
  const [phase, setPhase] = createSignal<"idle" | "saving" | "saved">("idle");
  const [issues, setIssues] = createSignal<readonly z.core.$ZodIssue[]>([]);

  const emailError = () =>
    issues().find((item) => item.path[0] === "email")?.message;
  const frameworkError = () =>
    issues().find((item) => item.path[0] === "framework")?.message;
  const incidentError = () =>
    issues().find((item) => item.path[0] === "incident")?.message;
  const isReadOnly = () => phase() !== "idle";
  const emailDescribedBy = () =>
    readPartnerEmailDescribedBy(emailError() != null);
  const submitLabel = () =>
    phase() === "saving" ? "Sending…" : "Talk about your last incident";

  const save = async (input: EarlyAccessInput): Promise<void> => {
    const result = await requestEarlyAccess(input);
    setPhase(result.stored ? "saved" : "idle");
    if (result.stored) {
      setStatus("Thanks. We stored this on the early access list.");
      trackLandingEvent("form_submitted", {
        form: "design_partner",
        framework: toFrameworkProperty(input.framework),
      });
    } else {
      // A resolved storage failure must not mark the form as successfully submitted.
      isLocked = false;
      setStatus(
        "We could not save that. Try again, or reach us on X or LinkedIn.",
      );
      trackLandingEvent("form_error", {
        error_type: result.reason === "invalid" ? "validation" : result.reason,
        form: "design_partner",
      });
    }
    clearTimeout(focusTimer);
    focusTimer = setTimeout(() => {
      statusRef?.focus();
    }, STATUS_FOCUS_DELAY_MS);
  };

  const onSubmit = (
    event: SubmitEvent & { currentTarget: HTMLFormElement },
  ): void => {
    event.preventDefault();
    if (isLocked) {
      return;
    }
    isLocked = true;
    const data = new FormData(event.currentTarget);
    const parsed = designPartnerFormSchema.safeParse({
      ...Object.fromEntries(data),
      form: "design_partner",
    });
    if (!parsed.success) {
      isLocked = false;
      setStatus("");
      setIssues(parsed.error.issues);
      const issue = parsed.error.issues[0];
      const first = issue?.path[0];
      trackLandingEvent("form_error", {
        error_type: validationCategory(first, issue?.code),
        form: "design_partner",
      });
      if (typeof first === "string") {
        const element = event.currentTarget.elements.namedItem(first);
        if (element instanceof HTMLElement) {
          element.focus();
        }
      }
      return;
    }
    setIssues([]);
    setPhase("saving");
    void save(parsed.data);
  };

  return (
    <form
      novalidate
      aria-labelledby="design-partner-heading"
      class="flex max-w-[680px] flex-col gap-4"
      id="design-partner"
      ref={(element) => {
        element.addEventListener("focus", startDesignPartnerForm, {
          capture: true,
          once: true,
          signal: focusController.signal,
        });
      }}
      onSubmit={onSubmit}
    >
      <h2
        class="text-[length:1.75rem] leading-[1.22] font-semibold tracking-[-0.01em] wrap-anywhere md:text-[length:2.25rem]"
        id="design-partner-heading"
      >
        Help shape it
      </h2>
      <p class="max-w-[68ch] text-base leading-[1.625]">
        A 30-minute conversation about your last agent incident. No cost. Early
        access when a build exists.
      </p>
      <p class="text-actalog-text-secondary max-w-[68ch] text-base leading-[1.625]">
        We store your email, stack, and the incident you describe only to run
        the design-partner program. We do not sell this. We keep it until you
        ask us to delete it. Write to {props.privacyContactEmail} to be removed.
      </p>
      <p class="text-actalog-text-secondary max-w-[68ch] text-[length:0.875rem] leading-[1.43]">
        <a
          class="landing-focusable landing-inline-link"
          href={`mailto:${props.privacyContactEmail}`}
        >
          {props.privacyContactEmail}
        </a>
      </p>
      <div class="flex flex-col gap-2">
        <label
          class="text-[length:0.875rem] leading-[1.43] font-medium"
          for="partner-email"
        >
          Email (required)
        </label>
        <input
          aria-describedby={emailDescribedBy()}
          aria-invalid={emailError() == null ? "false" : "true"}
          autocomplete="email"
          class="landing-focusable landing-placeholder border-actalog-input-border bg-actalog-surface text-actalog-text aria-invalid:border-actalog-error min-h-11 w-full rounded-[6px] border px-3"
          id="partner-email"
          maxlength={EMAIL_MAX_LENGTH}
          name="email"
          placeholder="name@company.com"
          readonly={isReadOnly()}
          type="email"
        />
        <p
          class="text-actalog-text-secondary text-[length:0.875rem] leading-[1.43]"
          id="partner-email-hint"
        >
          We use this only to run the design-partner program.
        </p>
        <Show when={emailError()}>
          <p
            class="text-actalog-error text-[length:0.875rem] leading-[1.43]"
            id="partner-email-error"
          >
            {emailError()}
          </p>
        </Show>
      </div>
      <div
        aria-hidden="true"
        class="absolute -left-[10000px] h-px w-px overflow-hidden"
      >
        <label for="partner-company-website">Leave this field empty</label>
        <input
          autocomplete="off"
          id="partner-company-website"
          name="companyWebsite"
          tabindex={-1}
          type="text"
        />
      </div>
      <div class="flex flex-col gap-2">
        <label
          class="text-[length:0.875rem] leading-[1.43] font-medium"
          for="partner-framework"
        >
          Which agent or framework do you use? (required)
        </label>
        <input
          aria-describedby={
            frameworkError() == null ? undefined : "partner-framework-error"
          }
          aria-invalid={frameworkError() == null ? "false" : "true"}
          class="landing-focusable landing-placeholder border-actalog-input-border bg-actalog-surface text-actalog-text aria-invalid:border-actalog-error min-h-11 w-full rounded-[6px] border px-3"
          id="partner-framework"
          maxlength={FRAMEWORK_MAX_LENGTH}
          name="framework"
          placeholder="Claude Code, Cursor, Codex"
          readonly={isReadOnly()}
          type="text"
        />
        <Show when={frameworkError()}>
          <p
            class="text-actalog-error text-[length:0.875rem] leading-[1.43]"
            id="partner-framework-error"
          >
            {frameworkError()}
          </p>
        </Show>
      </div>
      <div class="flex flex-col gap-2">
        <label
          class="text-[length:0.875rem] leading-[1.43] font-medium"
          for="partner-incident"
        >
          What was the last agent mistake that cost you time? (required)
        </label>
        <textarea
          aria-describedby={
            incidentError() == null ? undefined : "partner-incident-error"
          }
          aria-invalid={incidentError() == null ? "false" : "true"}
          class="landing-focusable landing-placeholder border-actalog-input-border bg-actalog-surface text-actalog-text aria-invalid:border-actalog-error min-h-24 w-full rounded-[6px] border px-3 py-2"
          id="partner-incident"
          maxlength={INCIDENT_MAX_LENGTH}
          name="incident"
          readonly={isReadOnly()}
        />
        <Show when={incidentError()}>
          <p
            class="text-actalog-error text-[length:0.875rem] leading-[1.43]"
            id="partner-incident-error"
          >
            {incidentError()}
          </p>
        </Show>
      </div>
      <button
        aria-disabled={isReadOnly() ? "true" : "false"}
        class="landing-focusable bg-actalog-accent text-actalog-primary-fg inline-flex min-h-11 min-w-11 items-center justify-center rounded-[6px] px-5 text-[length:0.875rem] leading-[1.43] font-medium"
        type="submit"
      >
        {submitLabel()}
      </button>
      <output
        ref={(element) => {
          statusRef = element;
        }}
        aria-live="polite"
        class="text-[length:0.875rem] leading-[1.43]"
        id="partner-status"
        tabindex={-1}
      >
        {status()}
      </output>
    </form>
  );
}

function readPartnerEmailDescribedBy(hasError: boolean): string {
  return hasError
    ? "partner-email-hint partner-email-error"
    : "partner-email-hint";
}

function validationCategory(
  field: PropertyKey | undefined,
  code: string | undefined,
) {
  if (field === "email") {
    return code === "too_small" ? "empty_email" : "invalid_email";
  }
  if (code === "too_small" && field === "framework") {
    return "empty_framework";
  }
  if (code === "too_small" && field === "incident") {
    return "empty_incident";
  }
  return "validation";
}

function startDesignPartnerForm(): void {
  trackLandingEvent("form_started", FORM_STARTED_PROPERTIES);
}
