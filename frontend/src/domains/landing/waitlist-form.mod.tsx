import type { SyntheticEvent } from "react";
import { useRef, useState } from "react";

import { requestEarlyAccess } from "#/domains/landing/early-access.mod";
import type { LandingFormFramework } from "#/domains/landing/landing-analytics.mod";
import { trackLandingEvent } from "#/domains/landing/landing-analytics.mod";
import {
  EARLY_ACCESS_SAVE_FAILED_STATUS,
  EARLY_ACCESS_STORED_STATUS,
  EARLY_ACCESS_SUBMITTING_STATUS,
  EARLY_ACCESS_UNAVAILABLE_STATUS,
  EMAIL_EMPTY_ERROR,
  EMAIL_FIELD_LABEL,
  EMAIL_INVALID_ERROR,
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
      <WaitlistUnavailableContacts />
      <WaitlistUnavailablePrivacy
        privacyContactEmail={props.privacyContactEmail}
      />
    </section>
  );
}

function WaitlistAvailableForm(
  props: Readonly<{ privacyContactEmail: string }>,
) {
  const [emailError, setEmailError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isStored, setIsStored] = useState(false);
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

  const onSubmit = (event: SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (isStored || submitLockRef.current) {
      return;
    }
    const formData = new FormData(event.currentTarget);
    const email = readWaitlistField(formData, "email");
    const framework = readWaitlistField(formData, "framework");
    const honeypot = readWaitlistField(formData, HONEYPOT_FIELD_NAME);
    const nextError = readWaitlistEmailError(email);
    setEmailError(nextError);
    if (nextError != null) {
      setStatus("");
      trackLandingEvent({
        name: "form_error",
        properties: {
          error_type: readWaitlistErrorType(nextError),
          form: "waitlist",
        },
      });
      emailRef.current?.focus();
      return;
    }
    submitLockRef.current = true;
    setIsSubmitting(true);
    void submitWaitlistRow({
      email,
      framework,
      honeypot,
      setIsStored,
      setIsSubmitting,
      setStatus,
      statusRef,
      submitLockRef,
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
          className={
            emailError == null
              ? "landing-focusable landing-placeholder border-actalog-input-border bg-actalog-surface text-actalog-text min-h-11 w-full rounded-[6px] border px-3"
              : "landing-focusable landing-placeholder border-actalog-error bg-actalog-surface text-actalog-text min-h-11 w-full rounded-[6px] border px-3"
          }
          id="waitlist-email"
          readOnly={isStored}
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
          className="landing-focusable landing-placeholder border-actalog-input-border bg-actalog-surface text-actalog-text min-h-11 w-full rounded-[6px] border px-3"
          id="waitlist-framework"
          readOnly={isStored}
          list="waitlist-frameworks"
          name="framework"
          placeholder="Claude Code, Cursor, Codex"
          type="text"
        />
        <datalist id="waitlist-frameworks">
          <option value="Claude Code">Claude Code</option>
          <option value="Cursor">Cursor</option>
          <option value="Codex">Codex</option>
          <option value="LangGraph">LangGraph</option>
        </datalist>
      </div>
      <button
        aria-disabled={isSubmitting || isStored}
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

function WaitlistUnavailableContacts() {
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

  return (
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
  );
}

function WaitlistUnavailablePrivacy(
  props: Readonly<{ privacyContactEmail: string }>,
) {
  const privacyMailto = readPrivacyMailtoHref(props.privacyContactEmail);
  if (privacyMailto == null) {
    return null;
  }
  return (
    <p className="text-actalog-text-secondary max-w-[68ch] text-base leading-[1.625]">
      <a className="landing-focusable landing-inline-link" href={privacyMailto}>
        {props.privacyContactEmail}
      </a>
    </p>
  );
}

async function submitWaitlistRow(input: {
  email: string;
  framework: string;
  honeypot: string;
  setIsStored: (isStored: boolean) => void;
  setIsSubmitting: (isSubmitting: boolean) => void;
  setStatus: (status: string) => void;
  statusRef: { current: HTMLElement | null };
  submitLockRef: { current: boolean };
}): Promise<void> {
  const { setIsStored, setIsSubmitting, setStatus, statusRef, submitLockRef } =
    input;
  const result = await requestEarlyAccess({
    email: input.email,
    form: "waitlist",
    framework: input.framework,
    honeypot: input.honeypot,
    incident: "",
  });
  setIsSubmitting(false);
  if (!result.stored) {
    submitLockRef.current = false;
    setStatus(EARLY_ACCESS_SAVE_FAILED_STATUS);
    trackLandingEvent({
      name: "form_error",
      properties: {
        error_type: readWaitlistSaveErrorType(result.reason),
        form: "waitlist",
      },
    });
    focusWaitlistStatus(statusRef);
    return;
  }
  setIsStored(true);
  setStatus(EARLY_ACCESS_STORED_STATUS);
  trackLandingEvent({
    name: "form_submitted",
    properties: {
      form: "waitlist",
      framework: readWaitlistFrameworkProperty(input.framework),
    },
  });
  focusWaitlistStatus(statusRef);
}

const WAITLIST_STATUS_FOCUS_DELAY_MS = 0;

function focusWaitlistStatus(statusRef: { current: HTMLElement | null }): void {
  setTimeout(() => {
    statusRef.current?.focus();
  }, WAITLIST_STATUS_FOCUS_DELAY_MS);
}

function readWaitlistFrameworkProperty(value: string): LandingFormFramework {
  const normalized = value.trim().toLowerCase();
  if (normalized === "") {
    return "none";
  }
  if (normalized === "claude code") {
    return "claude_code";
  }
  if (normalized === "cursor") {
    return "cursor";
  }
  if (normalized === "codex") {
    return "codex";
  }
  if (normalized === "langgraph") {
    return "langgraph";
  }
  return "other";
}

function readWaitlistSaveErrorType(
  reason: "invalid" | "network" | "server" | "unavailable",
): "network" | "server" | "validation" {
  if (reason === "invalid") {
    return "validation";
  }
  if (reason === "network") {
    return "network";
  }
  return "server";
}

function readWaitlistErrorType(error: string): "empty_email" | "invalid_email" {
  if (error === EMAIL_EMPTY_ERROR) {
    return "empty_email";
  }
  return "invalid_email";
}

function readWaitlistField(formData: FormData, name: string): string {
  const value = formData.get(name);
  if (typeof value === "string") {
    return value;
  }
  return "";
}

function readWaitlistEmailError(email: string): string | null {
  if (email === "") {
    return EMAIL_EMPTY_ERROR;
  }
  if (isWaitlistEmailShape(email)) {
    return null;
  }
  return EMAIL_INVALID_ERROR;
}

const EMAIL_AT_MIN_INDEX = 1;
const EMAIL_DOMAIN_LABEL_MIN_LENGTH = 1;

function isWaitlistEmailShape(email: string): boolean {
  const atIndex = email.indexOf("@");
  if (atIndex < EMAIL_AT_MIN_INDEX) {
    return false;
  }
  const domain = email.slice(atIndex + EMAIL_AT_MIN_INDEX);
  const dotIndex = domain.indexOf(".");
  return (
    dotIndex >= EMAIL_DOMAIN_LABEL_MIN_LENGTH &&
    dotIndex < domain.length - EMAIL_DOMAIN_LABEL_MIN_LENGTH
  );
}
