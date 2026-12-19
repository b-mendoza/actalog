import { zodResolver } from "@hookform/resolvers/zod";
import type { SyntheticEvent } from "react";
import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useForm } from "react-hook-form";

import { requestEarlyAccess } from "#/domains/landing/early-access.mod";
import type { EarlyAccessInput } from "#/domains/landing/early-access-form.mod";
import {
  EMAIL_MAX_LENGTH,
  FRAMEWORK_MAX_LENGTH,
  toFrameworkProperty,
  waitlistFormSchema,
} from "#/domains/landing/early-access-form.mod";
import { trackLandingEvent } from "#/domains/landing/landing-analytics.mod";

const FORM_STARTED_PROPERTIES = { form: "waitlist" } as const;
const STATUS_MESSAGES = {
  error: "We could not save that. Try again.",
  idle: "",
  success: "Thanks. We stored this on the early access list.",
} as const;

export function WaitlistForm(props: Readonly<{ privacyContactEmail: string }>) {
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting, isSubmitSuccessful },
    // eslint-disable-next-line actalog/no-function-scope-static-literal -- TypeScript infers the form types only from inline options. A module constant needs explicit type arguments.
  } = useForm({
    resolver: zodResolver(waitlistFormSchema),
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
  const [statusTone, setStatusTone] = useState<"idle" | "error" | "success">(
    "idle",
  );
  const emailDescribedBy =
    emailError == null ? undefined : "waitlist-email-error";
  const submitLabel = isSubmitting ? "Sending…" : "Join the waitlist";

  const save = async (input: EarlyAccessInput): Promise<void> => {
    const result = await requestEarlyAccess(input);
    if (result.stored) {
      trackLandingEvent("form_submitted", {
        form: "waitlist",
        framework: toFrameworkProperty(input.framework),
      });
    } else {
      // A resolved storage failure must not mark the form as successfully submitted.
      setError("root.server", { type: result.reason });
      submitLockRef.current = false;
      trackLandingEvent("form_error", {
        error_type: result.reason === "invalid" ? "validation" : result.reason,
        form: "waitlist",
      });
    }
    // eslint-disable-next-line @eslint-react/dom-no-flush-sync -- Empty <output> has display:none in CSS, so React must commit the status text before focus().
    flushSync(() => {
      setStatusTone(result.stored ? "success" : "error");
    });
    statusRef.current?.focus();
  };

  const onSubmit = (event: SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (submitLockRef.current) {
      return;
    }
    submitLockRef.current = true;
    void handleSubmit(save, (fieldErrors) => {
      submitLockRef.current = false;
      setStatusTone("idle");
      let errorType: "validation" | "empty_email" | "invalid_email" =
        "validation";
      if (fieldErrors.email != null) {
        errorType =
          fieldErrors.email.type === "too_small"
            ? "empty_email"
            : "invalid_email";
      }
      trackLandingEvent("form_error", {
        error_type: errorType,
        form: "waitlist",
      });
    })(event);
  };

  return (
    <form
      noValidate
      aria-labelledby="waitlist-heading"
      data-layout="signup-form"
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
      <p className="text-actalog-text-secondary text-landing-small hidden noscript:block">
        Enable JavaScript to send this form.
      </p>
      <div className="noscript:hidden">
        <div data-layout="signup-fields">
          <div>
            <label htmlFor="waitlist-email">Email (required)</label>
            <input
              {...register("email")}
              required
              aria-describedby={emailDescribedBy}
              aria-invalid={emailError != null}
              autoComplete="email"
              className="landing-field landing-focusable"
              id="waitlist-email"
              maxLength={EMAIL_MAX_LENGTH}
              placeholder="name@company.com"
              readOnly={isReadOnly}
              type="email"
            />
            {emailError == null ? null : (
              <p
                className="text-actalog-error text-landing-small"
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
            <label htmlFor="waitlist-company-website">
              Leave this field empty
            </label>
            <input
              {...register("companyWebsite")}
              autoComplete="off"
              id="waitlist-company-website"
              tabIndex={-1}
              type="text"
            />
          </div>
          <div>
            <label htmlFor="waitlist-framework">
              Which agent or framework do you use? (optional)
            </label>
            <input
              {...register("framework")}
              aria-describedby={
                frameworkError == null ? undefined : "waitlist-framework-error"
              }
              aria-invalid={frameworkError != null}
              className="landing-field landing-focusable"
              id="waitlist-framework"
              list="waitlist-frameworks"
              maxLength={FRAMEWORK_MAX_LENGTH}
              placeholder="Claude Code, Cursor, Codex"
              readOnly={isReadOnly}
              type="text"
            />
            {frameworkError != null && (
              <p
                className="text-actalog-error text-landing-small"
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
            className="landing-pill landing-focusable noscript:hidden"
            type="submit"
          >
            {submitLabel}
            <svg aria-hidden="true" viewBox="0 0 20 20">
              <use href="#landing-right" />
            </svg>
          </button>
        </div>
      </div>
      <output
        ref={statusRef}
        aria-live="polite"
        className={readWaitlistStatusClassName(statusTone)}
        id="waitlist-status"
        tabIndex={-1}
      >
        {STATUS_MESSAGES[statusTone]}
      </output>
      <p className="text-actalog-text-secondary text-landing-small">
        We store your email and optional tool name only for this notice. We do
        not sell this data. We keep it until you request deletion. For removal,
        email{" "}
        <a
          className="landing-focusable landing-inline-link"
          href={`mailto:${props.privacyContactEmail}`}
        >
          {props.privacyContactEmail}
        </a>
        .
      </p>
    </form>
  );
}

function readWaitlistStatusClassName(
  tone: "idle" | "error" | "success",
): string {
  if (tone === "error") {
    return "landing-focusable text-actalog-error text-landing-small";
  }
  if (tone === "success") {
    return "landing-focusable text-actalog-pass text-landing-small";
  }
  return "landing-focusable text-landing-small";
}
