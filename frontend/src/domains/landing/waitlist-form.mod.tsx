import { effectTsResolver } from "@hookform/resolvers/effect-ts";
import type { SyntheticEvent } from "react";
import { useRef, useState } from "react";
import type { FieldErrors } from "react-hook-form";
import { useForm } from "react-hook-form";

import {
  requestEarlyAccess,
  saveErrorMessage,
} from "#/domains/landing/early-access.mod";
import type { EarlyAccessInput } from "#/domains/landing/early-access-form.mod";
import {
  EMAIL_MAX_LENGTH,
  FRAMEWORK_MAX_LENGTH,
  toFrameworkProperty,
  waitlistFormSchema,
} from "#/domains/landing/early-access-form.mod";
import { trackLandingEvent } from "#/domains/landing/landing-analytics.mod";

const FORM_STARTED_PROPERTIES = { form: "waitlist" } as const;

type WaitlistFormValues = typeof waitlistFormSchema.Encoded;

export function WaitlistForm(props: Readonly<{ privacyContactEmail: string }>) {
  const {
    register,
    handleSubmit,
    getValues,
    setError,
    formState: { errors, isSubmitting, isSubmitSuccessful },
    // eslint-disable-next-line actalog/no-function-scope-static-literal -- TypeScript infers the form types only from inline options. A module constant needs explicit type arguments.
  } = useForm({
    resolver: effectTsResolver(waitlistFormSchema),
    defaultValues: {
      form: "waitlist",
    },
    reValidateMode: "onSubmit",
  });
  const { email: emailError, framework: frameworkError } = errors;
  const isReadOnly = isSubmitting || isSubmitSuccessful;
  const statusRef = useRef<HTMLOutputElement>(null);
  const hasStartedRef = useRef(false);
  // Resolver validation yields before saving, so state alone cannot lock two synchronous submits.
  const submitLockRef = useRef(false);
  const [status, setStatus] = useState("");
  const emailDescribedBy =
    emailError == null
      ? "waitlist-email-hint"
      : "waitlist-email-hint waitlist-email-error";
  const submitLabel = isSubmitting ? "Sending…" : "Tell me when it is ready";

  const save = async (input: EarlyAccessInput): Promise<void> => {
    setStatus("");
    const result = await requestEarlyAccess(input);
    if (result.stored) {
      setStatus("Thanks. We stored this on the early access list.");
      trackLandingEvent("form_submitted", {
        form: "waitlist",
        framework: toFrameworkProperty(input.framework),
      });
    } else {
      // A resolved storage failure must not mark the form as successfully submitted.
      setError("root.server", { type: result.reason });
      submitLockRef.current = false;
      setStatus(saveErrorMessage(result.reference));
      trackLandingEvent("form_error", {
        error_type: result.reason === "invalid" ? "validation" : result.reason,
        form: "waitlist",
      });
    }
    const statusFocusDelayMs = 0;
    setTimeout(() => {
      statusRef.current?.focus();
    }, statusFocusDelayMs);
  };

  const onSubmit = (event: SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (submitLockRef.current) {
      return;
    }
    submitLockRef.current = true;
    void handleSubmit(save, (fieldErrors) => {
      submitLockRef.current = false;
      setStatus("");
      trackLandingEvent("form_error", {
        error_type: classifyWaitlistValidationError(fieldErrors, getValues()),
        form: "waitlist",
      });
    })(event);
  };

  return (
    <form
      noValidate
      aria-labelledby="waitlist-heading"
      className="flex max-w-[680px] flex-col gap-4"
      id="waitlist"
      onFocusCapture={() => {
        if (hasStartedRef.current) {
          return;
        }
        hasStartedRef.current = true;
        trackLandingEvent("form_started", FORM_STARTED_PROPERTIES);
      }}
      onSubmit={onSubmit}
    >
      <h2
        className="text-[length:1.75rem] leading-[1.22] font-semibold tracking-[-0.01em] wrap-anywhere md:text-[length:2.25rem]"
        id="waitlist-heading"
      >
        Get notified when it works with your stack
      </h2>
      <p className="text-actalog-text-secondary max-w-[68ch] text-base leading-[1.625]">
        Early access list. We store your email and stack name only to tell you
        when Actalog is ready for that stack. We do not sell this. We keep it
        until you ask us to delete it. Write to {props.privacyContactEmail} to
        be removed.
      </p>
      <p className="text-actalog-text-secondary max-w-[68ch] text-[length:0.875rem] leading-[1.43]">
        <a
          className="landing-focusable landing-inline-link"
          href={`mailto:${props.privacyContactEmail}`}
        >
          {props.privacyContactEmail}
        </a>
      </p>
      <div className="flex flex-col gap-2">
        <label
          className="text-[length:0.875rem] leading-[1.43] font-medium"
          htmlFor="waitlist-email"
        >
          Email (required)
        </label>
        <input
          {...register("email")}
          aria-describedby={emailDescribedBy}
          aria-invalid={emailError != null}
          autoComplete="email"
          className="landing-focusable landing-placeholder border-actalog-input-border bg-actalog-surface text-actalog-text aria-invalid:border-actalog-error min-h-11 w-full rounded-[6px] border px-3"
          id="waitlist-email"
          maxLength={EMAIL_MAX_LENGTH}
          readOnly={isReadOnly}
          placeholder="name@company.com"
          type="email"
        />
        <p
          className="text-actalog-text-secondary text-[length:0.875rem] leading-[1.43]"
          id="waitlist-email-hint"
        >
          Work email is fine.
        </p>
        {emailError == null ? null : (
          <p
            className="text-actalog-error text-[length:0.875rem] leading-[1.43]"
            id="waitlist-email-error"
          >
            {emailError.message}
          </p>
        )}
      </div>
      <div
        aria-hidden="true"
        className="absolute -left-[10000px] h-px w-px overflow-hidden"
      >
        <label htmlFor="waitlist-company-website">Leave this field empty</label>
        <input
          {...register("companyWebsite")}
          autoComplete="off"
          id="waitlist-company-website"
          tabIndex={-1}
          type="text"
        />
      </div>
      <div className="flex flex-col gap-2">
        <label
          className="text-[length:0.875rem] leading-[1.43] font-medium"
          htmlFor="waitlist-framework"
        >
          Which agent or framework do you use? (optional)
        </label>
        <input
          {...register("framework")}
          aria-invalid={frameworkError != null}
          aria-describedby={
            frameworkError == null ? undefined : "waitlist-framework-error"
          }
          className="landing-focusable landing-placeholder border-actalog-input-border bg-actalog-surface text-actalog-text aria-invalid:border-actalog-error min-h-11 w-full rounded-[6px] border px-3"
          id="waitlist-framework"
          maxLength={FRAMEWORK_MAX_LENGTH}
          readOnly={isReadOnly}
          list="waitlist-frameworks"
          placeholder="Claude Code, Cursor, Codex"
          type="text"
        />
        {frameworkError != null && (
          <p
            className="text-actalog-error text-[length:0.875rem] leading-[1.43]"
            id="waitlist-framework-error"
          >
            {frameworkError.message}
          </p>
        )}
        <datalist id="waitlist-frameworks">
          <option value="Claude Code">Claude Code</option>
          <option value="Cursor">Cursor</option>
          <option value="Codex">Codex</option>
          <option value="LangGraph">LangGraph</option>
        </datalist>
      </div>
      <button
        aria-disabled={isReadOnly}
        className="landing-focusable border-actalog-input-border text-actalog-text inline-flex min-h-11 min-w-11 items-center justify-center rounded-[6px] border px-5 text-[length:0.875rem] leading-[1.43] font-medium"
        type="submit"
      >
        {submitLabel}
      </button>
      <output
        ref={statusRef}
        aria-live="polite"
        className="text-[length:0.875rem] leading-[1.43]"
        id="waitlist-status"
        tabIndex={-1}
      >
        {status}
      </output>
    </form>
  );
}

function classifyWaitlistValidationError(
  fieldErrors: FieldErrors<WaitlistFormValues>,
  values: Partial<WaitlistFormValues>,
): "empty_email" | "invalid_email" | "validation" {
  if (fieldErrors.email != null) {
    return (values.email ?? "") === "" ? "empty_email" : "invalid_email";
  }
  return "validation";
}
