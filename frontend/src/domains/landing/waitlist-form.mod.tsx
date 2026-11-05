import type { SyntheticEvent } from "react";
import { useRef, useState } from "react";

import type { EarlyAccessInput } from "#/domains/landing/early-access.mod";
import { requestEarlyAccess } from "#/domains/landing/early-access.mod";
import {
  EMAIL_MAX_LENGTH,
  FRAMEWORK_MAX_LENGTH,
  readEarlyAccessEmailError,
  readEarlyAccessEmailErrorType,
  readEarlyAccessField,
  readEarlyAccessFrameworkError,
  readEarlyAccessFrameworkProperty,
  readEarlyAccessSaveErrorType,
} from "#/domains/landing/early-access-form.mod";
import { trackLandingEvent } from "#/domains/landing/landing-analytics.mod";
import {
  EARLY_ACCESS_SAVE_FAILED_STATUS,
  EARLY_ACCESS_STORED_STATUS,
  EARLY_ACCESS_SUBMITTING_STATUS,
  EARLY_ACCESS_UNAVAILABLE_STATUS,
  EMAIL_FIELD_LABEL,
  FOUNDER_LINKEDIN_HREF,
  FOUNDER_LINKEDIN_LABEL,
  FOUNDER_X_HREF,
  FOUNDER_X_LABEL,
  FRAMEWORK_FIELD_OPTIONAL_LABEL,
  HONEYPOT_FIELD_LABEL,
  HONEYPOT_FIELD_NAME,
  readPrivacyMailtoHref,
  readPrivacyRemovalLine,
  WAITLIST_EMAIL_HINT,
  WAITLIST_HEADING,
  WAITLIST_PRIVACY_NOTICE,
  WAITLIST_SUBMIT_LABEL,
} from "#/domains/landing/landing-labels.mod";

export function WaitlistForm(
  props: Readonly<{
    isAvailable: boolean;
    privacyContactEmail: string;
  }>,
) {
  if (!props.isAvailable) {
    return (
      <WaitlistUnavailable privacyContactEmail={props.privacyContactEmail} />
    );
  }
  return (
    <WaitlistAvailableForm privacyContactEmail={props.privacyContactEmail} />
  );
}

function WaitlistUnavailable(props: Readonly<{ privacyContactEmail: string }>) {
  const hasFiredRef = useRef(false);

  const onContact = (): void => {
    if (hasFiredRef.current) {
      return;
    }
    hasFiredRef.current = true;
    trackLandingEvent({
      name: "form_unavailable",
      properties: { form: "waitlist" },
    });
  };

  const privacyMailto = readPrivacyMailtoHref(props.privacyContactEmail);
  return (
    <section
      aria-labelledby="waitlist-heading"
      className="flex max-w-[680px] flex-col gap-4"
      id="waitlist"
    >
      <h2
        className="text-[length:1.75rem] leading-[1.22] font-semibold tracking-[-0.01em] wrap-anywhere md:text-[length:2.25rem]"
        id="waitlist-heading"
      >
        {WAITLIST_HEADING}
      </h2>
      <p className="text-actalog-text-secondary max-w-[68ch] text-base leading-[1.625]">
        {EARLY_ACCESS_UNAVAILABLE_STATUS}
      </p>
      <ul className="flex flex-wrap items-center gap-4">
        <li>
          <a
            className="landing-focusable landing-inline-link inline-flex min-h-6 items-center text-[length:0.875rem] leading-[1.43]"
            data-landing-outbound="founder_x"
            data-landing-outbound-location="waitlist"
            href={FOUNDER_X_HREF}
            rel="noreferrer"
            onClick={onContact}
          >
            {FOUNDER_X_LABEL}
          </a>
        </li>
        <li>
          <a
            className="landing-focusable landing-inline-link inline-flex min-h-6 items-center text-[length:0.875rem] leading-[1.43]"
            data-landing-outbound="founder_linkedin"
            data-landing-outbound-location="waitlist"
            href={FOUNDER_LINKEDIN_HREF}
            rel="noreferrer"
            onClick={onContact}
          >
            {FOUNDER_LINKEDIN_LABEL}
          </a>
        </li>
      </ul>
      {privacyMailto == null ? null : (
        <p className="text-actalog-text-secondary max-w-[68ch] text-base leading-[1.625]">
          <a
            className="landing-focusable landing-inline-link"
            href={privacyMailto}
          >
            {props.privacyContactEmail}
          </a>
        </p>
      )}
    </section>
  );
}

function WaitlistAvailableForm(
  props: Readonly<{ privacyContactEmail: string }>,
) {
  const [emailError, setEmailError] = useState<string | null>(null);
  const [frameworkError, setFrameworkError] = useState<string | null>(null);
  const frameworkRef = useRef<HTMLInputElement>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isStored, setIsStored] = useState(false);
  const isReadOnly = isSubmitting || isStored;
  const emailRef = useRef<HTMLInputElement>(null);
  const statusRef = useRef<HTMLOutputElement>(null);
  const hasStartedRef = useRef(false);
  const submitLockRef = useRef(false);
  const [status, setStatus] = useState("");
  const privacyRemoval = readPrivacyRemovalLine(props.privacyContactEmail);
  const privacyMailto = readPrivacyMailtoHref(props.privacyContactEmail);

  const onStarted = (): void => {
    if (hasStartedRef.current) {
      return;
    }
    hasStartedRef.current = true;
    trackLandingEvent({
      name: "form_started",
      properties: { form: "waitlist" },
    });
  };

  const save = async (input: EarlyAccessInput): Promise<void> => {
    const result = await requestEarlyAccess(input);
    setIsSubmitting(false);
    if (result.stored) {
      setIsStored(true);
      setStatus(EARLY_ACCESS_STORED_STATUS);
      trackLandingEvent({
        name: "form_submitted",
        properties: {
          form: "waitlist",
          framework: readEarlyAccessFrameworkProperty(input.framework, "none"),
        },
      });
    } else {
      submitLockRef.current = false;
      setStatus(EARLY_ACCESS_SAVE_FAILED_STATUS);
      trackLandingEvent({
        name: "form_error",
        properties: {
          error_type: readEarlyAccessSaveErrorType(result.reason),
          form: "waitlist",
        },
      });
    }
    const statusFocusDelayMs = 0;
    setTimeout(() => {
      statusRef.current?.focus();
    }, statusFocusDelayMs);
  };

  const onSubmit = (event: SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (isStored || submitLockRef.current) {
      return;
    }
    const formData = new FormData(event.currentTarget);
    const email = readEarlyAccessField(formData, "email");
    const framework = readEarlyAccessField(formData, "framework");
    const honeypot = readEarlyAccessField(formData, HONEYPOT_FIELD_NAME);
    const nextError = readEarlyAccessEmailError(email);
    const nextFrameworkError = readEarlyAccessFrameworkError(
      framework,
      "waitlist",
    );
    setEmailError(nextError);
    setFrameworkError(nextFrameworkError);
    if (nextError != null || nextFrameworkError != null) {
      setStatus("");
      trackLandingEvent({
        name: "form_error",
        properties: {
          error_type:
            nextError == null
              ? "validation"
              : readEarlyAccessEmailErrorType(nextError),
          form: "waitlist",
        },
      });
      const field = nextError == null ? frameworkRef.current : emailRef.current;
      field?.focus();
      return;
    }
    submitLockRef.current = true;
    setIsSubmitting(true);
    void save({
      email,
      form: "waitlist",
      framework,
      honeypot,
      incident: "",
    });
  };

  const emailDescribedBy =
    emailError == null
      ? "waitlist-email-hint"
      : "waitlist-email-hint waitlist-email-error";
  const submitLabel = isSubmitting
    ? EARLY_ACCESS_SUBMITTING_STATUS
    : WAITLIST_SUBMIT_LABEL;

  return (
    <form
      noValidate
      aria-labelledby="waitlist-heading"
      className="flex max-w-[680px] flex-col gap-4"
      id="waitlist"
      onFocusCapture={onStarted}
      onSubmit={onSubmit}
    >
      <h2
        className="text-[length:1.75rem] leading-[1.22] font-semibold tracking-[-0.01em] wrap-anywhere md:text-[length:2.25rem]"
        id="waitlist-heading"
      >
        {WAITLIST_HEADING}
      </h2>
      <p className="text-actalog-text-secondary max-w-[68ch] text-base leading-[1.625]">
        {WAITLIST_PRIVACY_NOTICE} {privacyRemoval}
      </p>
      {privacyMailto == null ? null : (
        <p className="text-actalog-text-secondary max-w-[68ch] text-[length:0.875rem] leading-[1.43]">
          <a
            className="landing-focusable landing-inline-link"
            href={privacyMailto}
          >
            {props.privacyContactEmail}
          </a>
        </p>
      )}
      <div className="flex flex-col gap-2">
        <label
          className="text-[length:0.875rem] leading-[1.43] font-medium"
          htmlFor="waitlist-email"
        >
          {EMAIL_FIELD_LABEL}
        </label>
        <input
          ref={emailRef}
          required
          aria-describedby={emailDescribedBy}
          aria-invalid={emailError != null}
          autoComplete="email"
          className="landing-focusable landing-placeholder border-actalog-input-border bg-actalog-surface text-actalog-text aria-invalid:border-actalog-error min-h-11 w-full rounded-[6px] border px-3"
          id="waitlist-email"
          maxLength={EMAIL_MAX_LENGTH}
          readOnly={isReadOnly}
          name="email"
          placeholder="name@company.com"
          type="email"
        />
        <p
          className="text-actalog-text-secondary text-[length:0.875rem] leading-[1.43]"
          id="waitlist-email-hint"
        >
          {WAITLIST_EMAIL_HINT}
        </p>
        {emailError == null ? null : (
          <p
            className="text-actalog-error text-[length:0.875rem] leading-[1.43]"
            id="waitlist-email-error"
          >
            {emailError}
          </p>
        )}
      </div>
      <div
        aria-hidden="true"
        className="absolute -left-[10000px] h-px w-px overflow-hidden"
      >
        <label htmlFor="waitlist-company-website">{HONEYPOT_FIELD_LABEL}</label>
        <input
          autoComplete="off"
          id="waitlist-company-website"
          name={HONEYPOT_FIELD_NAME}
          tabIndex={-1}
          type="text"
        />
      </div>
      <div className="flex flex-col gap-2">
        <label
          className="text-[length:0.875rem] leading-[1.43] font-medium"
          htmlFor="waitlist-framework"
        >
          {FRAMEWORK_FIELD_OPTIONAL_LABEL}
        </label>
        <input
          ref={frameworkRef}
          aria-invalid={frameworkError != null}
          {...(frameworkError == null
            ? {}
            : { "aria-describedby": "waitlist-framework-error" })}
          className="landing-focusable landing-placeholder border-actalog-input-border bg-actalog-surface text-actalog-text aria-invalid:border-actalog-error min-h-11 w-full rounded-[6px] border px-3"
          id="waitlist-framework"
          maxLength={FRAMEWORK_MAX_LENGTH}
          readOnly={isReadOnly}
          list="waitlist-frameworks"
          name="framework"
          placeholder="Claude Code, Cursor, Codex"
          type="text"
        />
        {frameworkError != null && (
          <p
            className="text-actalog-error text-[length:0.875rem] leading-[1.43]"
            id="waitlist-framework-error"
          >
            {frameworkError}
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
