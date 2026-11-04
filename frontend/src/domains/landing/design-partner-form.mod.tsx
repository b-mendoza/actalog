import type { SyntheticEvent } from "react";
import { useRef, useState } from "react";

import { DesignPartnerUnavailable } from "#/domains/landing/design-partner-unavailable.mod";
import { requestEarlyAccess } from "#/domains/landing/early-access.mod";
import {
  focusEarlyAccessStatus,
  readEarlyAccessEmailError,
  readEarlyAccessEmailErrorType,
  readEarlyAccessField,
  readEarlyAccessFrameworkProperty,
  readEarlyAccessSaveErrorType,
} from "#/domains/landing/early-access-form.mod";
import { trackLandingEvent } from "#/domains/landing/landing-analytics.mod";
import {
  DESIGN_PARTNER_EMAIL_HINT,
  DESIGN_PARTNER_HEADING,
  DESIGN_PARTNER_OFFER,
  DESIGN_PARTNER_PRIVACY_NOTICE,
  EARLY_ACCESS_SAVE_FAILED_STATUS,
  EARLY_ACCESS_STORED_STATUS,
  EARLY_ACCESS_SUBMITTING_STATUS,
  EMAIL_FIELD_LABEL,
  FRAMEWORK_EMPTY_ERROR,
  FRAMEWORK_FIELD_LABEL,
  HONEYPOT_FIELD_LABEL,
  HONEYPOT_FIELD_NAME,
  LAST_INCIDENT_EMPTY_ERROR,
  LAST_INCIDENT_FIELD_LABEL,
  PRIMARY_CTA_LABEL,
  readPrivacyMailtoHref,
  readPrivacyRemovalLine,
} from "#/domains/landing/landing-labels.mod";

export function DesignPartnerForm(
  props: Readonly<{
    contactUrl: string;
    isAvailable: boolean;
    privacyContactEmail: string;
  }>,
) {
  if (!props.isAvailable) {
    return (
      <DesignPartnerUnavailable
        contactUrl={props.contactUrl}
        privacyContactEmail={props.privacyContactEmail}
      />
    );
  }
  return (
    <DesignPartnerAvailableForm
      privacyContactEmail={props.privacyContactEmail}
    />
  );
}

function DesignPartnerAvailableForm(
  props: Readonly<{ privacyContactEmail: string }>,
) {
  const [emailError, setEmailError] = useState<string | null>(null);
  const [frameworkError, setFrameworkError] = useState<string | null>(null);
  const [incidentError, setIncidentError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isStored, setIsStored] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);
  const frameworkRef = useRef<HTMLInputElement>(null);
  const incidentRef = useRef<HTMLTextAreaElement>(null);
  const statusRef = useRef<HTMLOutputElement>(null);
  const hasStartedRef = useRef(false);
  const submitLockRef = useRef(false);
  const [status, setStatus] = useState("");
  const emailDescribedBy = readPartnerEmailDescribedBy(emailError);
  const submitLabel = readPartnerSubmitLabel(isSubmitting);

  const onSubmit = (event: SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (isStored || submitLockRef.current) {
      return;
    }
    const formData = new FormData(event.currentTarget);
    const email = readEarlyAccessField(formData, "email");
    const framework = readEarlyAccessField(formData, "framework");
    const incident = readEarlyAccessField(formData, "incident");
    const honeypot = readEarlyAccessField(formData, HONEYPOT_FIELD_NAME);
    const nextEmailError = readEarlyAccessEmailError(email);
    const nextFrameworkError = readPartnerFrameworkError(framework);
    const nextIncidentError = readPartnerIncidentError(incident);
    setEmailError(nextEmailError);
    setFrameworkError(nextFrameworkError);
    setIncidentError(nextIncidentError);
    if (
      nextEmailError != null ||
      nextFrameworkError != null ||
      nextIncidentError != null
    ) {
      setStatus("");
      trackPartnerFormError(
        nextEmailError,
        nextFrameworkError,
        nextIncidentError,
      );
      focusFirstPartnerError({
        emailError: nextEmailError,
        emailRef,
        frameworkError: nextFrameworkError,
        frameworkRef,
        incidentRef,
      });
      return;
    }
    submitLockRef.current = true;
    setIsSubmitting(true);
    void submitPartnerRow({
      email,
      framework,
      honeypot,
      incident,
      setIsStored,
      setIsSubmitting,
      setStatus,
      statusRef,
      submitLockRef,
    });
  };

  return (
    <form
      noValidate
      aria-labelledby="design-partner-heading"
      className="flex max-w-[680px] flex-col gap-4"
      id="design-partner"
      onFocusCapture={() => {
        if (hasStartedRef.current) {
          return;
        }
        Object.assign(hasStartedRef, { current: true });
        trackLandingEvent({
          name: "form_started",
          properties: { form: "design_partner" },
        });
      }}
      onSubmit={onSubmit}
    >
      <h2
        className="text-[length:1.75rem] leading-[1.22] font-semibold tracking-[-0.01em] wrap-anywhere md:text-[length:2.25rem]"
        id="design-partner-heading"
      >
        {DESIGN_PARTNER_HEADING}
      </h2>
      <p className="max-w-[68ch] text-base leading-[1.625]">
        {DESIGN_PARTNER_OFFER}
      </p>
      <PartnerPrivacyNote privacyContactEmail={props.privacyContactEmail} />
      <div className="flex flex-col gap-2">
        <label
          className="text-[length:0.875rem] leading-[1.43] font-medium"
          htmlFor="partner-email"
        >
          {EMAIL_FIELD_LABEL}
        </label>
        <input
          ref={emailRef}
          required
          aria-describedby={emailDescribedBy}
          aria-invalid={emailError != null}
          autoComplete="email"
          className={readPartnerFieldClass(emailError)}
          id="partner-email"
          name="email"
          placeholder="name@company.com"
          readOnly={isStored}
          type="email"
        />
        <p
          className="text-actalog-text-secondary text-[length:0.875rem] leading-[1.43]"
          id="partner-email-hint"
        >
          {DESIGN_PARTNER_EMAIL_HINT}
        </p>
        {emailError == null ? null : (
          <p
            className="text-actalog-error text-[length:0.875rem] leading-[1.43]"
            id="partner-email-error"
          >
            {emailError}
          </p>
        )}
      </div>
      <PartnerHoneypotField />
      <div className="flex flex-col gap-2">
        <label
          className="text-[length:0.875rem] leading-[1.43] font-medium"
          htmlFor="partner-framework"
        >
          {FRAMEWORK_FIELD_LABEL} (required)
        </label>
        <input
          ref={frameworkRef}
          required
          aria-invalid={frameworkError != null}
          className={readPartnerFieldClass(frameworkError)}
          id="partner-framework"
          name="framework"
          placeholder="Claude Code, Cursor, Codex"
          readOnly={isStored}
          type="text"
          {...(frameworkError == null
            ? {}
            : { "aria-describedby": "partner-framework-error" })}
        />
        {frameworkError == null ? null : (
          <p
            className="text-actalog-error text-[length:0.875rem] leading-[1.43]"
            id="partner-framework-error"
          >
            {frameworkError}
          </p>
        )}
      </div>
      <div className="flex flex-col gap-2">
        <label
          className="text-[length:0.875rem] leading-[1.43] font-medium"
          htmlFor="partner-incident"
        >
          {LAST_INCIDENT_FIELD_LABEL}
        </label>
        <textarea
          ref={incidentRef}
          required
          aria-invalid={incidentError != null}
          className={readPartnerIncidentClass(incidentError)}
          id="partner-incident"
          name="incident"
          readOnly={isStored}
          {...(incidentError == null
            ? {}
            : { "aria-describedby": "partner-incident-error" })}
        />
        {incidentError == null ? null : (
          <p
            className="text-actalog-error text-[length:0.875rem] leading-[1.43]"
            id="partner-incident-error"
          >
            {incidentError}
          </p>
        )}
      </div>
      <button
        aria-disabled={isSubmitting || isStored}
        className="landing-focusable bg-actalog-accent text-actalog-primary-fg inline-flex min-h-11 min-w-11 items-center justify-center rounded-[6px] px-5 text-[length:0.875rem] leading-[1.43] font-medium"
        type="submit"
      >
        {submitLabel}
      </button>
      <output
        ref={statusRef}
        aria-live="polite"
        className="text-[length:0.875rem] leading-[1.43]"
        id="partner-status"
        tabIndex={-1}
      >
        {status}
      </output>
    </form>
  );
}

function readPartnerEmailDescribedBy(emailError: string | null): string {
  if (emailError == null) {
    return "partner-email-hint";
  }
  return "partner-email-hint partner-email-error";
}

function readPartnerSubmitLabel(isSubmitting: boolean): string {
  if (isSubmitting) {
    return EARLY_ACCESS_SUBMITTING_STATUS;
  }
  return PRIMARY_CTA_LABEL;
}

function PartnerHoneypotField() {
  return (
    <div
      aria-hidden="true"
      className="absolute -left-[10000px] h-px w-px overflow-hidden"
    >
      <label htmlFor="partner-company-website">{HONEYPOT_FIELD_LABEL}</label>
      <input
        autoComplete="off"
        id="partner-company-website"
        name={HONEYPOT_FIELD_NAME}
        tabIndex={-1}
        type="text"
      />
    </div>
  );
}

function PartnerPrivacyNote(props: Readonly<{ privacyContactEmail: string }>) {
  const privacyRemoval = readPrivacyRemovalLine(props.privacyContactEmail);
  const privacyMailto = readPrivacyMailtoHref(props.privacyContactEmail);
  return (
    <>
      <p className="text-actalog-text-secondary max-w-[68ch] text-base leading-[1.625]">
        {DESIGN_PARTNER_PRIVACY_NOTICE} {privacyRemoval}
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
    </>
  );
}

function readPartnerFieldClass(error: string | null): string {
  if (error == null) {
    return "landing-focusable landing-placeholder border-actalog-input-border bg-actalog-surface text-actalog-text min-h-11 w-full rounded-[6px] border px-3";
  }
  return "landing-focusable landing-placeholder border-actalog-error bg-actalog-surface text-actalog-text min-h-11 w-full rounded-[6px] border px-3";
}

function readPartnerIncidentClass(error: string | null): string {
  if (error == null) {
    return "landing-focusable landing-placeholder border-actalog-input-border bg-actalog-surface text-actalog-text min-h-24 w-full rounded-[6px] border px-3 py-2";
  }
  return "landing-focusable landing-placeholder border-actalog-error bg-actalog-surface text-actalog-text min-h-24 w-full rounded-[6px] border px-3 py-2";
}

async function submitPartnerRow(input: {
  email: string;
  framework: string;
  honeypot: string;
  incident: string;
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
    form: "design_partner",
    framework: input.framework,
    honeypot: input.honeypot,
    incident: input.incident,
  });
  setIsSubmitting(false);
  if (!result.stored) {
    submitLockRef.current = false;
    setStatus(EARLY_ACCESS_SAVE_FAILED_STATUS);
    trackLandingEvent({
      name: "form_error",
      properties: {
        error_type: readEarlyAccessSaveErrorType(result.reason),
        form: "design_partner",
      },
    });
    focusEarlyAccessStatus(statusRef);
    return;
  }
  setIsStored(true);
  setStatus(EARLY_ACCESS_STORED_STATUS);
  trackLandingEvent({
    name: "form_submitted",
    properties: {
      form: "design_partner",
      framework: readEarlyAccessFrameworkProperty(input.framework, "other"),
    },
  });
  focusEarlyAccessStatus(statusRef);
}

function focusFirstPartnerError(input: {
  emailError: string | null;
  emailRef: { current: HTMLInputElement | null };
  frameworkError: string | null;
  frameworkRef: { current: HTMLInputElement | null };
  incidentRef: { current: HTMLTextAreaElement | null };
}): void {
  if (input.emailError != null) {
    input.emailRef.current?.focus();
    return;
  }
  if (input.frameworkError != null) {
    input.frameworkRef.current?.focus();
    return;
  }
  input.incidentRef.current?.focus();
}

function trackPartnerFormError(
  emailError: string | null,
  frameworkError: string | null,
  incidentError: string | null,
): void {
  if (emailError != null) {
    trackLandingEvent({
      name: "form_error",
      properties: {
        error_type: readEarlyAccessEmailErrorType(emailError),
        form: "design_partner",
      },
    });
    return;
  }
  if (frameworkError != null) {
    trackLandingEvent({
      name: "form_error",
      properties: {
        error_type: "empty_framework",
        form: "design_partner",
      },
    });
    return;
  }
  if (incidentError == null) {
    return;
  }
  trackLandingEvent({
    name: "form_error",
    properties: {
      error_type: "empty_incident",
      form: "design_partner",
    },
  });
}

function readPartnerFrameworkError(framework: string): string | null {
  if (framework === "") {
    return FRAMEWORK_EMPTY_ERROR;
  }
  return null;
}

function readPartnerIncidentError(incident: string): string | null {
  if (incident.trim() === "") {
    return LAST_INCIDENT_EMPTY_ERROR;
  }
  return null;
}
